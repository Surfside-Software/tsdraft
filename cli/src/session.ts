import { randomUUID } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { Builder, projectRoot, toState } from "./build.ts";
import { check, CHECK_TIMEOUT } from "./check.ts";
import { isBoolean, isString, TIMER_MAX } from "./guards.ts";
import type {
  BuildResult,
  CheckResult,
  RenderResult,
  RunError,
  RunOptions,
  Session,
} from "./node-types.ts";
import { buildResult, emptyOutputs, render, type RenderOptions } from "./render.ts";

const invalid = (message: string): RunError => ({ kind: "invalid-input", message });
const aborted = { kind: "aborted", message: "The operation was cancelled" } as const;

function drawingPath(cwd: string, file: string): string {
  const path = resolve(cwd, file);

  try {
    return realpathSync(path);
  } catch {
    // A missing file is reported by the build.
    return path;
  }
}

function directory(cwd: string): boolean {
  try {
    return isString(cwd) && isAbsolute(cwd) && statSync(cwd).isDirectory();
  } catch {
    return false;
  }
}

/** The command can supply its own configured builder, including the MCP server's warm one. */
export function openSession(cwd: string, command?: RenderOptions): Session {
  const stop = new AbortController();
  const active = new Set<Promise<RenderResult | CheckResult>>();

  async function run<T extends RenderResult | CheckResult>(
    options: RunOptions,
    work: (signal: AbortSignal) => Promise<T>,
  ): Promise<T | RunError> {
    if (stop.signal.aborted) return { kind: "closed", message: "The session is closed" };

    if (options.signal !== undefined && !(options.signal instanceof AbortSignal))
      return invalid("Give an AbortSignal to cancel a call");

    const signal = AbortSignal.any(options.signal ? [stop.signal, options.signal] : [stop.signal]);

    if (!directory(cwd)) return invalid("Give an absolute working directory that exists");
    const { timeout } = options;

    if (
      timeout !== undefined &&
      (!Number.isInteger(timeout) || timeout < 1 || timeout > TIMER_MAX)
    ) {
      return invalid(`timeout must be a whole number from 1 to ${TIMER_MAX} ms`);
    }

    const task = work(signal);
    active.add(task);

    try {
      return await task;
    } catch (error) {
      if (signal.aborted && error === signal.reason) return aborted;
      throw error;
    } finally {
      active.delete(task);
    }
  }

  function drawing<T extends RenderResult>(
    file: string,
    options: RunOptions,
    draw: (path: string, builder: Builder, signal: AbortSignal) => Promise<T>,
  ): Promise<T | RunError> {
    return run(options, async (signal) => {
      if (signal.aborted) return aborted;

      if (!isString(file) || !file || file.includes("\0")) return invalid("Give a drawing file");
      const path = drawingPath(cwd, file);

      const builder =
        command?.builder ?? new Builder({ cwd, warm: false, timeout: options.timeout ?? 10_000 });

      const cancel = () => (command ? builder.cancel() : builder.close());
      signal.addEventListener("abort", cancel, { once: true });

      try {
        return await draw(path, builder, signal);
      } finally {
        signal.removeEventListener("abort", cancel);

        if (!command || command.closeBuilder) builder.close();
      }
    });
  }

  return {
    build(file, options = {}) {
      return drawing(file, options, async (path, builder): Promise<BuildResult> => {
        const outcome = await builder.build(path, projectRoot(path));

        if (!outcome) return aborted;

        const state = toState(
          outcome,
          randomUUID().slice(0, 8),
          1,
          path,
          outcome.ok ? 1 : null,
          emptyOutputs(),
        );

        return buildResult(state, outcome);
      });
    },
    render(file, options = {}) {
      return drawing(file, options, async (path, builder, signal): Promise<RenderResult> => {
        const { width = 1600, pdf = false, out, pngs } = options;

        if (!isBoolean(pdf)) return invalid("pdf must be a boolean");

        if (!Number.isInteger(width) || width < 1)
          return invalid("width must be a positive whole number");

        if (pngs !== undefined && (!Number.isInteger(pngs) || pngs < 0))
          return invalid("pngs must be a nonnegative whole number");

        if (out !== undefined && (!isString(out) || (!command && !out) || out.includes("\0")))
          return invalid("Give an output directory");

        return render(path, {
          closeBuilder: true,
          ...command,
          builder,
          cwd,
          signal,
          width,
          pdf,
          ...(!command && { interrupt: signal }),
          skipRenderer: pngs === 0,
          ...(pngs !== undefined && { pngs }),
          ...(out !== undefined && { out: resolve(cwd, out) }),
        });
      });
    },
    check(options = {}) {
      return run(options, (signal) =>
        check(cwd, { timeout: options.timeout ?? CHECK_TIMEOUT, signal }),
      );
    },
    async close() {
      stop.abort();
      await Promise.allSettled(active);
    },
  };
}
