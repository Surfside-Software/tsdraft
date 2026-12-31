// Draws the preview SVG as a PNG with resvg, which needs no browser and no system program. The
// renderer runs in a process of its own, `png-child.ts`, because a fault in its native module
// ends the process it is in. A render can draw two pictures at once where the
// machine has the processors and the memory. Each picture has a deadline, and each process
// a cap on its heap: a picture that holds the renderer too long, or that is too large for the
// machine's memory, costs that picture alone.
import { fork, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { faces, pictureFaces, shippedCap, type Face } from "./fonts.ts";
import { fitted, MAX_PIXELS } from "./framed.ts";
import { roomFor } from "./render-resources.ts";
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
  /** May be drawn beside another sheet from a render. */
  readonly together: { readonly cancelled: AbortSignal | undefined } | undefined;
  /** Starts one deadline for the first attempt and any retry. */
  readonly start: () => void;
}

/** How long one picture may take, and the most heap the renderer's process may hold. */
export const renderLimits = { deadlineMs: 120_000, heapMb: 4096 };

/** Two pictures can each need several copies of 16 million pixels, besides the drawing. */
const ROOM_TO_START = 2 * 1024 ** 3;
const ROOM_TO_KEEP = 1024 ** 3;

/** One of the renderer's processes. */
interface Renderer {
  readonly child: ChildProcess;
  /** The picture it draws. */
  drawing: Waiting | undefined;
  /** A process drawing beside this one may have left too little memory. */
  shared: boolean;
  /** Set once it is being ended, and holds no more pictures. */
  ending: Promise<void> | undefined;
  /** What to call when it is found to be gone, or has passed its deadline. */
  readonly end: (how: string | RendererCrashed) => void;
}

const renderers = new Set<Renderer>();

/** The pictures asked for that no process draws yet, in order. */
const queue: Waiting[] = [];
let lastId = 0;

/** Set once a process died while others drew, so that the retry runs alone. */
let alone = false;

/** The renders that draw their pictures together. Without one, a single process draws them all. */
const together = new Map<AbortSignal, { readonly cancelled: AbortSignal | undefined }>();

/** Only renders that have asked to share the two processes may draw side by side. */
export function drawTogether(signal: AbortSignal, cancelled?: AbortSignal): () => Promise<void> {
  const group = { cancelled };
  together.set(signal, group);

  // A command can be waiting behind a different render. Drop its queued pictures at once.
  const cancel = () => {
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i]?.together === group) queue.splice(i, 1)[0]?.failed(cancelled?.reason);
    }

    next();
  };

  cancelled?.addEventListener("abort", cancel, { once: true });

  return async () => {
    cancelled?.removeEventListener("abort", cancel);
    together.delete(signal);
    next();

    // Keep the original idle process as usual and wait for the spare to go.
    await Promise.all([...renderers].map((renderer) => renderer.ending));
  };
}

/** Leave a processor for the command or plotter. Check again as each picture finishes. */
export function canDrawTogether(): boolean {
  return !alone && roomFor(3, renderers.size > 1 ? ROOM_TO_KEEP : ROOM_TO_START);
}

function rendererCount(): number {
  return together.size > 0 && canDrawTogether() ? 2 : 1;
}

/**
 * Starts the renderer's process, when it is not running. `toPNG` does it too. A command that
 * will want a PNG calls this first, so the process starts while the drawing is built. Gives the
 * error when the process could not be started, and the next call tries again.
 */
export function startRenderer(): Error | undefined {
  return renderers.size > 0 || pngUnavailable() !== null ? undefined : addRenderer();
}

/** Ends the processes that draw nothing now. The next picture starts one. */
export function endIdleRenderers(): void {
  for (const { drawing, end } of renderers) if (!drawing) end("not needed");
}

function addRenderer(): Error | undefined {
  let child: ChildProcess;

  try {
    child = fork(childPath, [], {
      serialization: "advanced",
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      execArgv: [`--max-old-space-size=${renderLimits.heapMb}`],
    });
  } catch (error) {
    // SAFETY: `fork` throws an Error, such as E2BIG for an environment too large to pass on.
    return error as Error;
  }

  let running = false;

  // Once only for a process, however many of its events say that it is gone.
  const end = (how: string | RendererCrashed): void => {
    if (renderer.ending) return;
    // The picture it was drawing is the one it died on, or ran out of time on. An idle process
    // takes none with it.
    const { drawing } = renderer;

    const failure =
      how instanceof RendererCrashed
        ? how
        : new RendererCrashed(how, running ? "drawing" : "starting");

    const finish = () => {
      child.unref();
      child.channel?.unref();
      renderers.delete(renderer);

      // A second renderer may have left too little memory. Try the picture once on its own.
      if (drawing && renderer.shared) {
        alone = true;
        queue.unshift(drawing);
      } else drawing?.failed(failure);

      next();
    };

    // The picture is answered once its renderer has exited. A failed fork has no exit.
    if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) {
      renderer.ending = Promise.resolve();
      finish();

      return;
    }

    renderer.ending = new Promise<void>((done) => {
      child.once("exit", () => {
        finish();
        done();
      });
    });
    // Held until it exits, so that the command waits for the pictures queued behind its end.
    child.ref();
    child.kill("SIGKILL");
  };

  const renderer: Renderer = {
    child,
    shared: false,
    drawing: undefined,
    ending: undefined,
    end,
  };

  renderers.add(renderer);
  // The process must not keep the command from ending. It ends itself when the command does.
  child.unref();
  child.channel?.unref();
  child.once("spawn", () => (running = true));

  child.on("message", (answer: PngAnswer) => {
    const { drawing } = renderer;

    if (renderer.ending || drawing?.request.id !== answer.id) return;
    renderer.drawing = undefined;

    if ("png" in answer) drawing.done(answer);
    else drawing.failed(new RendererCrashed(answer.error, "answered"));
    next();
  });

  child.once("exit", (code, signal) => end(signal ?? `exit code ${code}`));
  // Kept for the life of the process: an error with no listener would end the command.
  child.on("error", (error) => end(error.message));

  return undefined;
}

/** Sends the waiting pictures to the processes that are free, starting more while they may run. */
function next(): void {
  while (queue.length > 0) {
    // A picture in flight at cancellation can come back here for a retry.
    const cancelled = queue[0]?.together?.cancelled;

    if (cancelled?.aborted) {
      queue.shift()?.failed(cancelled.reason);
      continue;
    }

    const all = [...renderers];
    const free = all.find((renderer) => !renderer.ending && !renderer.drawing);

    const active = all.filter((renderer) => renderer.drawing);

    // Standalone calls keep their one process even while a render has a second.
    if (
      active.length > 0 &&
      (active.length >= rendererCount() ||
        !queue[0]?.together ||
        active.some(({ drawing }) => !drawing?.together))
    )
      break;

    if (free) {
      const waiting = queue.shift();

      if (waiting) draw(free, waiting);
      continue;
    }

    // The first process is always worth starting, and the memory is looked at only for another.
    if (all.length > 0 && all.length >= rendererCount()) break;
    const failed = addRenderer();

    if (!failed) continue;

    // One that cannot start fails the picture it was started for, unless another will draw it.
    if (all.length > 0) break;
    queue.shift()?.failed(new RendererCrashed(failed.message, "starting"));
  }

  // One waits for the next picture, and the command does not wait for it.
  const idle = [...renderers].filter((renderer) => !renderer.ending && !renderer.drawing);

  for (const { child } of idle) {
    child.unref();
    child.channel?.unref();
  }

  const busy = [...renderers].filter(({ drawing, ending }) => drawing && !ending).length;

  for (const { end } of idle.slice(Math.max(0, rendererCount() - busy))) end("not needed");

  if (together.size === 0 && queue.length === 0 && busy === 0) alone = false;
}

function draw(renderer: Renderer, waiting: Waiting): void {
  const { child, end } = renderer;
  renderer.drawing = waiting;
  renderer.shared = false;

  for (const other of renderers) {
    if (other === renderer || other.ending || !other.drawing) continue;
    other.shared = true;
    renderer.shared = true;
  }

  // While a picture is being drawn the command waits for the answer, or for the process to end.
  child.ref();
  child.channel?.ref();

  // A send can fail at once, so start the clock first.
  waiting.start();

  try {
    child.send(waiting.request, (error) => error && end(error.message));
  } catch (error) {
    // SAFETY: `send` throws an Error when the channel is closed or the message cannot be sent.
    end((error as Error).message);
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

  // A queued picture can simply be dropped. One being drawn ends its process with it.
  const stop = (how: string | RendererCrashed) => {
    const at = queue.findIndex((waiting) => waiting.request === request);

    if (at >= 0) {
      queue.splice(at, 1)[0]?.failed(how instanceof RendererCrashed ? how : new Error(how));
      // A standalone picture can hold up a pair. Let the other abort listeners run first.
      queueMicrotask(next);

      return;
    }

    const renderer = [...renderers].find(({ drawing }) => drawing?.request === request);

    if (renderer) {
      // No retry, even when the process was already ending.
      renderer.shared = false;
      renderer.end(how);
    }
  };

  let deadline: ReturnType<typeof setTimeout> | undefined;

  const start = () => {
    const { deadlineMs } = renderLimits;
    deadline ??= setTimeout(
      () => stop(new RendererCrashed(`${deadlineMs / 1000} s`, "late")),
      deadlineMs,
    );
  };

  const cancel = () => stop("cancelled");
  signal?.throwIfAborted();
  signal?.addEventListener("abort", cancel, { once: true });

  const { png, coverage } = await new Promise<Rendered>((done, failed) => {
    queue.push({
      request,
      done,
      failed,
      start,
      together: signal && together.get(signal),
    });
    next();
  }).finally(() => {
    clearTimeout(deadline);
    signal?.removeEventListener("abort", cancel);
  });

  return {
    png: Buffer.from(png.buffer, png.byteOffset, png.byteLength),
    width: drawn,
    ...(coverage && { coverage }),
  };
}
