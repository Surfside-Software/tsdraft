// The page header and start of the page area in the sectioned format (spec chapter 4).
export const DATA_PAGE_TYPE = 0x4163043b;
export const DATA_HEADER_MASK = 0x4164536b;
export const FIRST_PAGE_ADDRESS = 0x100;

/** The pseudo-random bytes that mask the header data and pad pages (spec 4.1). */
export function magicSequence(length: number): Uint8Array {
  const out = new Uint8Array(length);
  let seed = 1;

  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 0x343fd) + 0x269ec3) | 0;
    out[i] = (seed >>> 16) & 0xff;
  }

  return out;
}
