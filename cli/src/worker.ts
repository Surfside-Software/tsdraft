// Runs one drawing file in a child process of its own, so that a crash, a hang or a changed
// import cannot reach the command, and every build imports fresh code. The parent starts this
// process ahead of time and sends it a file to build; it answers once and exits.
//
// While it waits, the parent may ask it to warm up. It then loads the library ahead and runs
// it once on a drawing of its own, but only the library of the command's own package: the
// one in the folder this file's package is in, by real path. Another copy may print, count
// or loop when it is run, and a build must not differ for having waited. A build takes a
// module loaded ahead only when every file loaded ahead, every link on the way to one and
// every package.json above one is on disk as it was read. Otherwise the process answers
// `stale` and the parent builds in one that loaded nothing.
import { randomUUID } from "node:crypto";
import { Worker } from "node:worker_threads";
import { isFunction } from "./guards.ts";
import { formatSteps, stripSteps } from "./warmup.ts";
import {
  type BuildRequest,
  type PreviewRequest,
  type SheetsRequest,
  type DrawnSheet,
  type ChangesRequest,
  type WarmRequest,
  type WorkerMessage,
  type WorkerResult,
  now,
} from "./worker/protocol.ts";
import {
  trackImports,
  beginBuild,
  stale,
  isOwnEntry,
  loadAhead,
  warmed,
} from "./worker/imports.ts";
import { READ_FILE, readFailed, buildRead } from "./worker/reads.ts";
import { buildCode } from "./worker/drawing.ts";
import { changesOf, preview } from "./worker/preview.ts";
import { drawSheets } from "./worker/sheets.ts";

// The streams' own `write`, which a drawing file may replace on `process.stdout` and
// `process.stderr`: the process writes through these to know its output has left it.
const [writeOut, writeErr] = [process.stdout.write, process.stderr.write];

/** The streams themselves, which a drawing may replace, end or cork. */
const [stdout, stderr] = [process.stdout, process.stderr];

// The IPC send primitive, captured before the drawing file can replace it or `process.send`.
// SAFETY: a child forked with IPC has Node's private `_send`, which `process.send` itself calls,
// so this depends on Node internals. Once the channel has closed, `_send` throws Node's internal
// assertion rather than returning false as `process.send` does.
const sendProcess = (
  process as NodeJS.Process & {
    _send: (
      message: WorkerMessage,
      handle: undefined,
      options: { readonly swallowErrors: boolean },
      callback?: () => void,
    ) => boolean;
  }
)._send.bind(process);

/** The key of this process's protocol, which user code never sees sent. */
const key = randomUUID();

/** Sends the worker's own protocol message, whatever the drawing file does to `process`. */
function say(message: WorkerMessage, callback?: () => void): void {
  sendProcess(message, undefined, { swallowErrors: false }, callback);
}

// Deep enough that a drawing calling helpers several levels down still has its own frame.
Error.stackTraceLimit = 100;

// Every builder the drawing file makes records the call that draws each entity, for `call`.
Object.assign(globalThis, { TSDRAFT_RECORD_CALLS: true });

// This file's own package scope, which Node has just read.
trackImports(import.meta.url, (message) => say({ ...message, key }));

let request: BuildRequest | undefined;
let warming: Promise<void> | undefined;

/**
 * The previews asked for, one after another. A process asked for one keeps the reads and the
 * pictures for the next, and never builds a drawing file.
 */
let previews: Promise<void> | undefined;

process.on(
  "message",
  (message: BuildRequest | WarmRequest | PreviewRequest | ChangesRequest | SheetsRequest) => {
    if (message.type === "sheets") {
      if (request || warming) return;
      previews = (previews ?? Promise.resolve()).then(async () => {
        const sheets = await drawSheets(message).catch((cause: unknown): DrawnSheet[] =>
          message.files.map((file) => ({
            file,
            layout: null,
            problem: `The sheets could not be drawn: ${cause instanceof Error ? cause.message : String(cause)}`,
          })),
        );

        say({ type: "sheeted", id: message.id, sheets });
      });

      return;
    }

    if (message.type === "changes") {
      if (request || warming) return;
      previews = (previews ?? Promise.resolve()).then(() => {
        let changes: WorkerResult["changes"] | null = null;

        try {
          changes = changesOf(message.id);
        } catch {
          // Drawn as the edited pictures were, which did not throw: none is given.
        }

        say({ type: "changed", id: message.id, changes });
      });

      return;
    }

    if (message.type === "preview") {
      if (request || warming) return;
      previews = (previews ?? Promise.resolve()).then(async () => {
        const result = await preview(message).catch((cause: unknown) =>
          readFailed(
            message.plan.source,
            {},
            `The pictures of the edit could not be drawn: ${cause instanceof Error ? cause.message : String(cause)}`,
            "PictureError",
          ),
        );

        say({ type: "previewed", id: message.id, result });
      });

      return;
    }

    if (request || previews) return;

    if (message.type === "warm") {
      warming ??= warm(message.library, message.deadline);

      return;
    }

    request = message;
    void (warming ?? Promise.resolve()).then(() => {
      beginBuild();

      if (stale()) {
        say({ type: "stale", key }, leave);

        return;
      }

      void build(message).then((result) => {
        say({ type: "done", key, result }, leave);
      });
    });
  },
);

/** Ends this process and, where it leads one, its process group. */
function endSelf(): void {
  try {
    if (process.platform !== "win32") process.kill(-process.pid, "SIGKILL");
  } catch {
    // Not a process group of its own: it still ends itself below.
  }

  process.kill(process.pid, "SIGKILL");
}

process.once("disconnect", endSelf);

say({ type: "ready", at: now(), key });

/**
 * Ends this process once all it wrote has left it: a build's log is whole. It then ends at
 * once, with nothing left to save. A stream the drawing ended, destroyed or corked is not
 * waited for, and the process ends within a second whatever the drawing did to its streams.
 */
function leave(): void {
  const end = () => process.kill(process.pid, "SIGKILL");
  setTimeout(end, 1_000);

  const flush = (stream: NodeJS.WriteStream, write: typeof writeOut, then: () => void): void => {
    if (stream.writableEnded || stream.destroyed || stream.writableCorked > 0) return then();

    try {
      write.call(stream, "", "utf8", () => then());
    } catch {
      then();
    }
  };

  flush(stdout, writeOut, () => flush(stderr, writeErr, end));
}

/**
 * A thread that ends this process when a warm-up has not said it is done by the deadline,
 * or when the parent is gone, however long the build then runs. It runs apart from the
 * process's own thread, which a step that never returns would hold.
 */
const WATCHDOG = `const { workerData: { state, end, ppid } } = require("node:worker_threads");
for (;;) {
  if (process.ppid !== ppid) {
    try {
      if (process.platform !== "win32") process.kill(-process.pid, "SIGKILL");
    } catch {
      // Not a process group of its own: it still ends itself below.
    }
    process.kill(process.pid, "SIGKILL");
  }

  if (Atomics.load(state, 0) === 1 && performance.now() > Number(Atomics.load(end, 0)))
    process.kill(process.pid, "SIGKILL");
  // Often while a warm-up has a deadline, and rarely otherwise, as an idle worker may wait all day.
  const armed = Atomics.load(state, 0);
  Atomics.wait(state, 0, armed, armed === 1 ? 50 : 500);
}`;

const watchdogMemory = new SharedArrayBuffer(16);
const watchdogState = new Int32Array(watchdogMemory, 0, 1);
const watchdogEnd = new BigInt64Array(watchdogMemory, 8, 1);

new Worker(WATCHDOG, {
  eval: true,
  workerData: { state: watchdogState, end: watchdogEnd, ppid: process.ppid },
  stdout: true,
  stderr: true,
}).unref();

/** Arms the watchdog for a warm-up, and gives the function that tells it the warm-up is done. */
function watch(deadline: number): () => void {
  Atomics.store(watchdogEnd, 0, BigInt(Math.ceil(performance.now() + deadline)));
  Atomics.store(watchdogState, 0, 1);
  Atomics.notify(watchdogState, 0);

  return () => {
    Atomics.store(watchdogState, 0, 0);
    Atomics.notify(watchdogState, 0);
  };
}

/**
 * Warms this process for the build to come. It stops between two steps once a build is asked
 * for, and no failure of a step matters: the build then finds less of the code compiled.
 * Nothing a step writes is kept, since a build's log is what the drawing file wrote.
 */
async function warm(library: string | null, deadline: number): Promise<void> {
  const done = watch(deadline);

  const unwritten: typeof writeOut = (...given: unknown[]): boolean => {
    const written = given.at(-1);

    if (isFunction(written)) written();

    return true;
  };

  process.stdout.write = process.stderr.write = unwritten;
  const steps = [...stripSteps];

  if (isOwnEntry(library)) await loadAhead(library, steps);

  for (const step of [...steps, ...formatSteps]) {
    if (request) break;

    try {
      step();
    } catch {
      // A step that fails leaves the build less warm.
    }

    // Lets a request that has come be seen.
    await new Promise((resolve) => setImmediate(resolve));
  }

  [process.stdout.write, process.stderr.write] = [writeOut, writeErr];
  done();

  say(warmed());
}

async function build(request: BuildRequest): Promise<WorkerResult> {
  return READ_FILE.test(request.file) ? buildRead(request) : buildCode(request);
}
