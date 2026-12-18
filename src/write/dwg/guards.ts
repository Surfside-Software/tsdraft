// Runtime checks of values that come from outside the types: JSON, a file, or a caller in plain
// JavaScript. `typeof` stays in these guards, so the code that checks a value says what it decodes.
import type { Json } from "../../guards.ts";

/** An object JSON can hold. */
export type JsonObject = { readonly [key: string]: Json };

export function isString(value: unknown): value is string {
  return typeof value === "string";
}

export function isNumber(value: unknown): value is number {
  return typeof value === "number";
}

export function isBigint(value: unknown): value is bigint {
  return typeof value === "bigint";
}

export function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

/** An object or an array, not null. Read its keys after an `in` check, which types each one. */
export function isObjectOrArray(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

/** An object that is not an array, and not null. */
export function isRecord(value: unknown): value is object {
  return isObjectOrArray(value) && !Array.isArray(value);
}

/** A JSON object: not null, and not a list. */
export function isJsonObject(value: Json | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isFunction(value: unknown): value is (...args: never[]) => void {
  return typeof value === "function";
}

/** The message of an error that was thrown, or undefined for a value thrown that has none. */
export function messageOf(cause: unknown): string | undefined {
  return isObjectOrArray(cause) && "message" in cause && isString(cause.message)
    ? cause.message
    : undefined;
}
