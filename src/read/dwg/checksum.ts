// Checksums of an AC1018+ DWG, written from the ODA spec's description (2.14 and 4.2).
// The tables are generated from their polynomials.

/** The page checksum of spec 4.2: two running sums modulo 65521. */
export function pageChecksum(seed: number, data: Uint8Array, start = 0, end = data.length): number {
  let s1 = seed & 0xffff;
  let s2 = seed >>> 16;
  let i = start;

  while (i < end) {
    const stop = Math.min(end, i + 0x15b0);

    for (; i < stop; i++) {
      s1 += data[i]!;
      s2 += s1;
    }

    s1 %= 0xfff1;
    s2 %= 0xfff1;
  }

  return ((s2 << 16) | s1) >>> 0;
}

function table(poly: number): Uint32Array {
  const t = new Uint32Array(256);

  for (let n = 0; n < 256; n++) {
    let c = n;

    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ poly : c >>> 1;
    t[n] = c >>> 0;
  }

  return t;
}

const T16 = table(0xa001);
const T32 = table(0xedb88320);

/** The 16-bit CRC of spec 2.14.1, reflected polynomial 0xA001. */
export function crc16(seed: number, data: Uint8Array, start = 0, end = data.length): number {
  let c = seed & 0xffff;

  for (let i = start; i < end; i++) c = (c >>> 8) ^ T16[(c ^ data[i]!) & 0xff]!;

  return c & 0xffff;
}

/** The 32-bit CRC of spec 2.14.2, the common reflected CRC-32. */
export function crc32(seed: number, data: Uint8Array, start = 0, end = data.length): number {
  let c = ~seed >>> 0;

  for (let i = start; i < end; i++) c = (c >>> 8) ^ T32[(c ^ data[i]!) & 0xff]!;

  return ~c >>> 0;
}
