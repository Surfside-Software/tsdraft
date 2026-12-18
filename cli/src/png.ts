// Draws the preview SVG as a PNG with resvg, which needs no browser and no system program. The
// renderer runs in a process of its own, `png-child.ts`, because a fault in its native module
// ends the process it is in. Each picture has a deadline, and the process a cap on its heap: a
// picture that holds the renderer too long, or that is too large for the machine's memory, costs
// that picture alone.
import { fork, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { faces, pictureFaces, shippedCap, type Face } from "./fonts.ts";
import { fitted, MAX_PIXELS } from "./framed.ts";
import type { PngAnswer, PngRequest, Rendered } from "./png-child.ts";
import type { SheetCoverage } from "./state.ts";
import { PngTooLarge, PngUnavailable, RendererCrashed } from "./png-errors.ts";

const require = createRequire(import.meta.url);

const childPath = fileURLToPath(
  new URL(import.meta.url.endsWith(".ts") ? "./png-child.ts" : "./png-child.js", import.meta.url),
);

let unavailable: string | null | undefined;

/**
 * Why no PNG can be made, or `null` when one can. The renderer is an optional dependency, so it
 * is absent after an install that left optional packages out, and on a platform it has no build
 * for. Loads the renderer on the first call, to see that it loads. It draws nothing here.
 */
export function pngUnavailable(): string | null {
  if (unavailable !== undefined) return unavailable;

  try {
    require("@resvg/resvg-js");
    unavailable = null;
  } catch (error) {
    // SAFETY: `require` fails with an Error, with a code when it finds no module.
    const { code, message } = error as NodeJS.ErrnoException;
    const cause = String(message).split("\n")[0];
    // The package itself is missing, or it is there and its native part is not.
    unavailable =
      code === "MODULE_NOT_FOUND" && cause?.includes("'@resvg/resvg-js'")
        ? `No PNG: the renderer @resvg/resvg-js, an optional dependency of tsdraft, is not ` +
          `installed. Install it with "npm i -D @resvg/resvg-js", or use the SVG`
        : `No PNG: the renderer @resvg/resvg-js has no build that loads on this platform, ` +
          `${process.platform} ${process.arch} (${cause}). Use the SVG`;
  }

  return unavailable;
}

interface Waiting {
  readonly request: PngRequest;
  readonly done: (picture: Rendered) => void;
  readonly failed: (error: Error) => void;
}

/** How long one picture may take, and the most heap the renderer's process may hold. */
export const renderLimits = { deadlineMs: 120_000, heapMb: 4096 };

let child: ChildProcess | undefined;

/** Ends the process at the deadline of the picture it is drawing. */
let deadline: ReturnType<typeof setTimeout> | undefined;

/** The pictures asked for, in order. The first is the one the process is drawing. */
const queue: Waiting[] = [];
let lastId = 0;

/**
 * Starts the renderer's process, when it is not running. `toPNG` does it too. A command that
 * will want a PNG calls this first, so the process starts while the drawing is built. Gives the
 * error when the process could not be started, and the next call tries again.
 */
export function startRenderer(): Error | undefined {
  if (child || pngUnavailable() !== null) return undefined;

  let started: ChildProcess;

  try {
    started = fork(childPath, [], {
      serialization: "advanced",
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      execArgv: [`--max-old-space-size=${renderLimits.heapMb}`],
    });
  } catch (error) {
    // SAFETY: `fork` throws an Error, such as E2BIG for an environment too large to pass on.
    return error as Error;
  }

  child = started;
  // The process must not keep the command from ending. It ends itself when the command does.
  started.unref();
  started.channel?.unref();
  let running = false;
  let stopping = false;
  started.once("spawn", () => (running = true));
  started.on("message", (answer: PngAnswer) => {
    const waiting = queue[0];

    if (child !== started || stopping || !waiting || waiting.request.id !== answer.id) return;
    queue.shift();

    if ("png" in answer) waiting.done(answer);
    else waiting.failed(new RendererCrashed(answer.error, "answered"));
    next();
  });

  // Once only for a process, however many of its events say that it is gone.
  const ended = (how: string | RendererCrashed): void => {
    if (child !== started || stopping) return;
    stopping = true;
    // The picture it was drawing, one with a deadline, is the one it died on, or ran out of time
    // on. The rest, and any asked for while it ends, go to a new process. An idle process takes
    // none with it.
    const drawn = deadline === undefined ? undefined : queue[0];
    clearTimeout(deadline);
    deadline = undefined;
    // Gone from `ends`, so that nothing is sent to it while it ends.
    ends.delete(started);

    const failure =
      how instanceof RendererCrashed
        ? how
        : new RendererCrashed(how, running ? "drawing" : "starting");

    const finish = () => {
      started.unref();
      started.channel?.unref();
      child = undefined;

      // Unless it was cancelled, and so dropped, while the process ended.
      if (drawn && queue[0] === drawn) queue.shift()?.failed(failure);
      next();
    };

    // Keep the request at the front until its renderer has exited. A failed fork has no exit.
    if (started.pid === undefined || started.exitCode !== null || started.signalCode !== null) {
      finish();

      return;
    }

    started.once("exit", finish);
    // Held until it exits, so that the command waits for the pictures queued behind its end.
    started.ref();
    started.kill("SIGKILL");
  };

  ends.set(started, ended);
  started.once("exit", (code, signal) => ended(signal ?? `exit code ${code}`));
  // Kept for the life of the process: an error with no listener would end the command.
  started.on("error", (error) => ended(error.message));

  return undefined;
}

/** What to call when a process is found to be gone, or has passed its deadline. */
const ends = new WeakMap<ChildProcess, (how: string | RendererCrashed) => void>();

/** Sends the first waiting picture to the process, starting one when there is none. */
function next(): void {
  clearTimeout(deadline);
  deadline = undefined;
  // A process that cannot start fails the picture it was started for, and the next one tries
  // again. A loop, so that a long queue of failures cannot overflow the stack.
  let failed = queue.length > 0 ? startRenderer() : undefined;

  while (failed) {
    queue.shift()?.failed(new RendererCrashed(failed.message, "starting"));
    failed = queue.length > 0 ? startRenderer() : undefined;
  }

  const waiting = queue[0];

  if (!waiting) {
    child?.unref();
    child?.channel?.unref();

    return;
  }

  const to = child;

  // A process that is ending sends nothing more: its end moves the queue on.
  if (!to || !ends.has(to)) return;
  const gone = (error: Error): void => ends.get(to)?.(error.message);
  // While a picture is being drawn the command waits for the answer, or for the process to end.
  to.ref();
  to.channel?.ref();
  // Set before the send, so that a send that fails at once and moves the queue on clears it.
  deadline = setTimeout(
    () => ends.get(to)?.(new RendererCrashed(`${renderLimits.deadlineMs / 1000} s`, "late")),
    renderLimits.deadlineMs,
  );

  try {
    to.send(waiting.request, (error) => error && gone(error));
  } catch (error) {
    // SAFETY: `send` throws an Error when the channel is closed or the message cannot be sent.
    gone(error as Error);
  }
}

/**
 * Renders the SVG `width` pixels wide, its height following the drawing's proportions, in the
 * renderer's process, with each TrueType font in the face `pictureFaces` of `fonts.ts` has
 * for it, and each text sized so that the capitals of the face it is drawn in are as tall as
 * the text. A width that would make more than `MAX_PIXELS` is narrowed to fit; the
 * result gives the width used. Rejects with a `PngTooLarge` for a picture that fits at no width,
 * a `PngUnavailable` with the reason `pngUnavailable()` gives, and a `RendererCrashed` when the
 * renderer's process died on this picture.
 *
 * @param known - The faces to choose from. The machine's unless given.
 * @param measure - Include an estimate of sheet coverage, for whole layouts only.
 * @param signal - Cancel just this request, even when other pictures are waiting.
 */
export async function toPNG(
  svg: string,
  width: number,
  known: ReadonlyMap<string, Face> = faces(),
  measure = false,
  signal?: AbortSignal,
): Promise<{ png: Buffer; width: number; coverage?: SheetCoverage }> {
  const reason = pngUnavailable();

  if (reason !== null) throw new PngUnavailable(reason);
  const { width: drawn } = fitted(svg, width);

  // Too tall even one pixel wide, or a box that is not numbers.
  if (Number.isNaN(drawn)) {
    throw new PngTooLarge(`The picture cannot be drawn within ${MAX_PIXELS} pixels at any width`);
  }

  // The font files this picture's text is set in, beside the renderer's own.
  const used = pictureFaces(svg, known);

  const request = {
    id: ++lastId,
    svg,
    width: drawn,
    faces: used,
    capHeight: shippedCap(),
    measure,
  };

  // A queued picture can simply be dropped. Only the first one owns the renderer, and only while
  // the process is not ending already.
  const cancel = () => {
    const at = queue.findIndex((waiting) => waiting.request === request);
    const end = at === 0 && child ? ends.get(child) : undefined;

    if (end) end("cancelled");
    else if (at >= 0) queue.splice(at, 1)[0]?.failed(new Error("cancelled"));
  };

  signal?.throwIfAborted();
  signal?.addEventListener("abort", cancel, { once: true });

  const { png, coverage } = await new Promise<Rendered>((done, failed) => {
    queue.push({ request, done, failed });

    if (queue.length === 1) next();
  }).finally(() => signal?.removeEventListener("abort", cancel));

  return {
    png: Buffer.from(png.buffer, png.byteOffset, png.byteLength),
    width: drawn,
    ...(coverage && { coverage }),
  };
}
