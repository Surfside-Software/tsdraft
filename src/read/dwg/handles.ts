// A DWG handle can occupy eight bytes. A drawing with ids can use every safe integer up to 2^53 −
// 1 and have a `HANDSEED` of 2^53. More objects can then be added on save. Keep each handle below
// 2^53 as its own key and map the next range to -(h - 2^53) - 1. Each key then identifies one
// handle exactly. Refuse handles at or above 2^54.
import { Malformed } from "./bits.ts";

const SAFE = 2n ** 53n;

/** The first handle the reader refuses. */
export const LIMIT = 2n ** 54n;

/** The most hexadecimal digits of a handle the reader takes: 14. */
export const HANDLE_DIGITS = (LIMIT - 1n).toString(16).length;

/** The key of a handle. */
export function keyOf(handle: bigint): number {
  if (handle < 0n || handle >= LIMIT) throw new Malformed(`a handle of ${handle}, past 2^54`);

  return handle < SAFE ? Number(handle) : -Number(handle - SAFE) - 1;
}

/** The handle of a key. */
export function handleOf(key: number): bigint {
  return key >= 0 ? BigInt(key) : SAFE + BigInt(-key - 1);
}

/** A handle in upper-case hexadecimal digits, as the read model keeps it. */
export function hexOf(key: number): string {
  return handleOf(key).toString(16).toUpperCase();
}

/** The key of the handle `delta` away from a key's, or undefined outside 0 to 2^54. */
export function shifted(key: number, delta: number | bigint): number | undefined {
  const handle = handleOf(key) + BigInt(delta);

  return handle < 0n || handle >= LIMIT ? undefined : keyOf(handle);
}
