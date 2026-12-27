// The plot of a drawing's sheets as a PDF, made from the pictures of its layouts with the
// command's own copy of tsdraft, so a drawing whose copy is older still plots. It embeds the font
// files `pdfFiles` finds, as `pdfFonts` reports them. Plots run in
// a separate process, `pdf-child.ts`, one at a time, with a deadline and a cap on its heap: a
// plot too large for its time or for the machine's memory costs that plot alone.
import { fork, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { pdfFiles, type Face } from "./fonts.ts";
import type { PdfAnswer, PdfRequest } from "./pdf-child.ts";
import { roomFor } from "./render-resources.ts";

const childPath = fileURLToPath(
  new URL(import.meta.url.endsWith(".ts") ? "./pdf-child.ts" : "./pdf-child.js", import.meta.url),
);

/** How long one plot may take. */
const DEADLINE_MS = 120_000;

/** The most heap one plot's process may hold, in megabytes. */
const HEAP_MB = 4096;

/**
 * A PDF of the pictures, one page each, with the characters each page lacks in the order of the
 * pictures, or why there is none.
 */
export type Plotted =
  | {
      readonly pdf: Uint8Array;
      readonly missing: readonly string[];
      readonly error: null;
    }
  | { readonly pdf: null; readonly missing: null; readonly error: string };

/** The plot running, which the next waits for: plots run one at a time. */
let running: Promise<unknown> = Promise.resolve();

/** A child is available only between answers, never while a plot owns it. */
let idle: ChildProcess | undefined;
let batches = 0;

/** Keep the plotter between sheets. Concurrent renders share the queue and plot one job at a time. */
export async function withPlotter<T>(work: () => Promise<T>): Promise<T> {
  batches++;

  try {
    return await work();
  } finally {
    if (--batches === 0 && idle) await end(idle);
  }
}

function start(): ChildProcess {
  const child = fork(childPath, [], {
    serialization: "advanced",
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    execArgv: [`--max-old-space-size=${HEAP_MB}`],
  });

  // A process may die between requests. Keep an error listener even while it is ending.
  child.on("error", () => {
    if (idle === child) void end(child);
  });
  child.once("exit", () => {
    if (idle === child) idle = undefined;
  });

  return child;
}

/** Wait for the process to leave before releasing its place. A failed fork has no exit. */
async function end(child: ChildProcess): Promise<void> {
  if (idle === child) idle = undefined;

  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;

  await new Promise<void>((resolve) => {
    child.once("exit", () => resolve());
    child.kill("SIGKILL");
  });
}

export function plot(
  pictures: readonly string[],
  known?: ReadonlyMap<string, Face>,
  signal?: AbortSignal,
): Promise<Plotted> {
  if (signal?.aborted) return Promise.reject(signal.reason);

  return new Promise((resolve, reject) => {
    // Only a waiting plot can be cancelled immediately. Once it starts, the child must exit first.
    const cancel = () => reject(signal?.reason);
    signal?.addEventListener("abort", cancel, { once: true });

    const next = running.then(async () => {
      signal?.removeEventListener("abort", cancel);
      signal?.throwIfAborted();

      const deadline = performance.now() + DEADLINE_MS;
      const reused = idle !== undefined;
      const first = await plotNow(pictures, known, signal, deadline);

      if (!("gone" in first)) return first;

      if (!reused) return failed(first.gone);

      // A used child can die between the last answer and this request, or have less room
      // left than a fresh one. Give this plot one fresh child within its original deadline.
      signal?.throwIfAborted();

      if (performance.now() >= deadline) return late();
      const last = await plotNow(pictures, known, signal, deadline);

      return "gone" in last ? failed(last.gone) : last;
    });

    running = next.then(resolve, reject);
  });
}

function failed(why: string): Plotted {
  return { pdf: null, missing: null, error: `The sheets could not be plotted: ${why}` };
}

const late = () => failed(`it took longer than ${DEADLINE_MS / 1000} seconds`);

/** Only the loss of the process can merit another try. A refused picture never does. */
type Attempt = Plotted | { readonly gone: string };

function plotNow(
  pictures: readonly string[],
  known: ReadonlyMap<string, Face> | undefined,
  signal: AbortSignal | undefined,
  deadline: number,
): Promise<Attempt> {
  return new Promise((resolve, reject) => {
    let child: ChildProcess;

    try {
      child = idle ?? start();
      idle = undefined;
    } catch (error) {
      // SAFETY: `fork` fails with an Error of the system.
      resolve(failed((error as Error).message));

      return;
    }

    let settled = false;

    const settle = (result: Attempt | undefined, answered = false): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      child.off("message", answer).off("error", broke).off("exit", left);

      const finish = () => {
        if (result) resolve(result);
        else reject(signal?.reason);
      };

      if (answered && batches > 0) {
        idle = child;
        finish();
      } else void end(child).then(finish);
    };

    const cancel = () => settle(undefined);

    const answer = (message: PdfAnswer) =>
      settle(
        "pdf" in message
          ? { pdf: message.pdf, missing: message.missing, error: null }
          : failed(message.error),
        true,
      );

    const broke = (error: Error) => settle({ gone: error.message });

    const left = (code: number | null, by: NodeJS.Signals | null) =>
      settle({ gone: `its process ended with ${by ?? `exit code ${code}`}` });

    // Starting a fresh process can use up the last of the original plot's time.
    const remaining = deadline - performance.now();
    const timer = remaining > 0 ? setTimeout(() => settle(late()), remaining) : undefined;

    if (signal?.aborted || timer === undefined) {
      settle(signal?.aborted ? undefined : late());

      return;
    }

    signal?.addEventListener("abort", cancel, { once: true });
    child.once("message", answer).once("error", broke).once("exit", left);

    try {
      child.send({ pictures, fonts: pdfFiles(known) } satisfies PdfRequest, (error) => {
        if (error) broke(error);
      });
    } catch (error) {
      // SAFETY: `send` throws an Error when the message cannot be sent, as do the fonts' reads.
      settle(failed((error as Error).message));
    }
  });
}

/** Require free memory on both the host and the container before starting an early plot. */
const roomForBoth = () => roomFor(2, 2 * 1024 ** 3);

/** For a larger set, plot only when the writer is ready for the PDF. */
const MOST_SVG_CHARS = 32 * 1024 ** 2;

/** Stop starting plots once this much PDF data is waiting to be written. */
const WAITING_BYTES = 16 * 1024 ** 2;

/**
 * Plot in sheet order while the renderer draws PNGs. The writer takes the answers in order,
 * then plots the rest itself once it catches up. Only the writer touches the output folder.
 */
export function plotAhead(
  sheets: readonly { readonly svg: string }[],
  known: ReadonlyMap<string, Face>,
  cancelled?: AbortSignal,
  interrupt?: AbortSignal,
) {
  if (
    sheets.length === 0 ||
    cancelled?.aborted ||
    interrupt?.aborted ||
    !roomForBoth() ||
    sheets.reduce((sum, sheet) => sum + sheet.svg.length, 0) > MOST_SVG_CHARS
  )
    return undefined;

  const stop = new AbortController();
  const signal = interrupt ? AbortSignal.any([interrupt, stop.signal]) : stop.signal;
  const ready = new Map<number, Promise<Plotted>>();
  let writing = false;

  const preparing = withPlotter(async () => {
    let bytes = 0;
    let complete = true;

    // The set follows the last sheet, unless a sheet failed or is itself the whole set.
    for (let i = 0; i <= sheets.length; i++) {
      if (writing || signal.aborted || cancelled?.aborted || bytes >= WAITING_BYTES) return;

      if (i > 0 && !roomForBoth()) return;
      const sheet = sheets[i];

      if (!sheet && (!complete || sheets.length === 1)) return;
      const job = plot(sheet ? [sheet.svg] : sheets.map((s) => s.svg), known, signal);
      ready.set(i, job);
      const { pdf } = await job;

      if (pdf) bytes += pdf.byteLength;
      else complete = false;
    }
  });

  // An interrupted request can reject before its write, or have no writer after an output failure.
  const finished = Promise.allSettled([preparing]);

  return {
    take(i: number) {
      writing = true;
      const job = ready.get(i);
      ready.delete(i);

      return job;
    },
    async close() {
      stop.abort();
      ready.clear();
      await finished;
    },
  };
}
