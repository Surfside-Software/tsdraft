// Runtime checks of values that come from outside the types: JSON, a file, or a caller in plain
// JavaScript. `typeof` stays in these guards, so the code that checks a value says what it decodes.
import { isObjectOrArray, type Json } from "../../guards.ts";

export {
  isBigint,
  isBoolean,
  isFunction,
  isNumber,
  isObjectOrArray,
  isString,
  messageOf,
} from "../../guards.ts";

/** An object JSON can hold. */
export type JsonObject = { readonly [key: string]: Json };

/** An object that is not an array, and not null. */
export function isRecord(value: unknown): value is object {
  return isObjectOrArray(value) && !Array.isArray(value);
}

/** A JSON object: not null, and not a list. */
export function isJsonObject(value: Json | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
