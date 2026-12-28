// Runtime checks of values that come from outside the types: a drawing file's exports, a copy of
// tsdraft the drawing loaded, a reader's answer or a file. `typeof` stays in these guards, as in
// the library's own.
import type { Json } from "tsdraft";

export type { Json };

export function isString(value: unknown): value is string {
  return typeof value === "string";
}

export function isBigint(value: unknown): value is bigint {
  return typeof value === "bigint";
}

export function isNumber(value: unknown): value is number {
  return typeof value === "number";
}

export function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

/** An object or an array, not null. Read its keys after an `in` check, which types each one. */
export function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

export function isFunction(value: unknown): value is (...args: never[]) => void {
  return typeof value === "function";
}

/** What a child process tells the command of what was thrown in it. */
export const childMessage = (cause: unknown): string =>
  (cause instanceof Error ? cause.message : String(cause)).slice(0, 2_000);

/** Whether a write failed because the reader closed its end of the pipe. */
export function readerGone(error: Error): boolean {
  return "code" in error && error.code === "EPIPE";
}

/**
 * Ends a command that serves until it is stopped, `dev` or `mcp`, when a write to stdout fails:
 * with `end(0)` when its reader has gone, and with the error on stderr and `end(1)` on any other
 * failure, such as a full disk. A failed write to stderr, which carries only words beside the
 * output, is let pass.
 */
export function endOnFailedStdout(
  end: (code: 0 | 1) => void,
  output: NodeJS.WritableStream = process.stdout,
): void {
  let ending = false;

  output.on("error", (error) => {
    if (ending) return;
    ending = true;

    if (readerGone(error)) return end(0);
    process.stderr.write(`tsdraft: stdout could not be written: ${error.message}\n`, () => end(1));
  });
  process.stderr.on("error", () => {});
}

/** An object JSON can hold. */
export type JsonObject = { readonly [key: string]: Json };

/** A JSON object: not null, and not a list. */
export function isJsonObject(value: Json | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The longest delay Node's timers keep: a longer one fires at once. */
export const TIMER_MAX = 2 ** 31 - 1;
