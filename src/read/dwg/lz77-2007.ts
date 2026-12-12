// Decompressor for the compressed pages of an AC1021 DWG, whose LZ77 differs from the one of the
// other formats (ODA spec 5.10). It never reads past its input, writes past its output or copies
// from before the output's start, and each step reads a byte, so it always ends.
import { Malformed } from "./bits.ts";

/**
 * Split each literal run from the start into parts of the lengths below (spec 5.10). Read the
 * parts in reverse order, keeping each part's bytes in order. Process runs longer than 32 bytes in
 * 32-byte chunks.
 */
const LITERAL_PARTS: readonly (readonly number[])[] = [
  "",
  "1",
  "11",
  "111",
  "4",
  "41",
  "141",
  "1411",
  "8",
  "81",
  "181",
  "1811",
  "84",
  "841",
  "1841",
  "18411",
  "88",
  "818",
  "1881",
  "88111",
  "884",
  "8841",
  "88411",
  "884111",
  "888",
  "8818",
  "88181",
  "881811",
  "8884",
  "88841",
  "888411",
  "1188841",
  "8888",
].map((s) => [...s].map(Number));

/** Decompresses `src` into exactly `size` bytes. Throws `Malformed` for a stream that does not. */
export function decompress2007(src: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let i = 0;
  let o = 0;

  const byte = (): number => {
    if (i >= src.length) throw new Malformed("lz77 2007: the stream ends inside an instruction");

    return src[i++]!;
  };

  const literalLength = (op: number): number => {
    let n = op + 8;

    if (n === 0x17) {
      let x = byte();
      n += x;

      if (x === 0xff)
        do {
          x = byte() | (byte() << 8);
          n += x;
        } while (x === 0xffff);
    }

    return n;
  };

  const literal = (n: number): void => {
    if (i + n > src.length) throw new Malformed("lz77 2007: a literal runs past the stream");

    if (o + n > size) throw new Malformed(`lz77 2007: the stream makes more than ${size} bytes`);

    for (; n > 0;) {
      const run = Math.min(n, 32);
      const parts = LITERAL_PARTS[run]!;
      let from = i + run;

      for (let k = parts.length - 1; k >= 0; k--) {
        from -= parts[k]!;
        out.set(src.subarray(from, from + parts[k]!), o);
        o += parts[k]!;
      }

      i += run;
      n -= run;
    }
  };

  const copy = (distance: number, length: number): void => {
    if (distance > o || distance === 0)
      throw new Malformed("lz77 2007: a match copies from before the output or from itself");

    if (o + length > size)
      throw new Malformed(`lz77 2007: the stream makes more than ${size} bytes`);

    for (let k = 0; k < length; k++, o++) out[o] = out[o - distance]!;
  };

  let op = byte();
  // A first opcode of 0x2X leaves two bytes out and takes the literal's length from the third.
  let run = op >> 4 === 2 ? ((i += 2), byte() & 7) : literalLength(op);

  for (;;) {
    literal(run);

    if (i >= src.length) break;
    op = byte();
    run = 0;

    while (run === 0) {
      let distance: number;
      let length: number;

      switch (op >> 4) {
        case 0:
          length = (op & 0xf) + 0x13;
          distance = byte();
          op = byte();
          length += (op >> 3) & 0x10;
          distance += ((op & 0x78) << 5) + 1;
          break;
        case 1:
          length = (op & 0xf) + 3;
          distance = byte();
          op = byte();
          distance += ((op & 0xf8) << 5) + 1;
          break;
        case 2:
          distance = byte() | (byte() << 8);
          length = op & 7;

          if ((op & 8) === 0) {
            op = byte();
            length += op & 0xf8;
          } else {
            distance++;
            length += byte() << 3;
            op = byte();
            length += ((op & 0xf8) << 8) + 0x100;
          }

          break;
        default:
          length = op >> 4;
          distance = op & 15;
          op = byte();
          distance += ((op & 0xf8) << 1) + 1;
      }

      copy(distance, length);
      run = op & 7;

      if (run !== 0 || i >= src.length) break;
      op = byte();

      if (op >> 4 === 0) run = literalLength(op);
      else if (op >> 4 === 15) op &= 15;
    }

    if (run === 0) break;
  }

  if (o !== size) throw new Malformed(`lz77 2007: the stream makes ${o} bytes, not ${size}`);

  return out;
}
