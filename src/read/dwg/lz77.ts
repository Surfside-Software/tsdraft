// Decompressor for the compressed pages of an AC1018+ DWG (ODA spec 4.7). It reads each input
// byte once, writes each output byte once, and never writes past the output it is given or copies
// from before its start.
import { Malformed } from "./bits.ts";

export interface Lz77Stats {
  literalBytes: number;
  matches: number;
  /** Count of matches per opcode class, keyed by the class's first opcode value. */
  opcodeClasses: Map<number, number>;
  maxOffset: number;
  maxLength: number;
  overlapping: number;
}

export interface Lz77Result {
  data: Uint8Array;
  /** Bytes of input consumed, up to and including the terminator opcode. */
  consumed: number;
  stats: Lz77Stats;
}

/**
 * Decompress a stream to exactly `size` bytes. Offsets encode distance minus one. For far opcodes
 * 0x10 through 0x1F, the low three bits store length minus two, with zero introducing extra length
 * bytes. Bit 3 adds 0x4000 to the distance.
 */
export function decompress(src: Uint8Array, size: number): Lz77Result {
  const out = new Uint8Array(size);
  const r = decompressInto(src, out, true);

  if (r.written !== size)
    throw new Malformed(`lz77: produced ${r.written} bytes, expected ${size}`);

  return { data: out, consumed: r.consumed, stats: r.stats };
}

/**
 * Decompresses `src` into `out`, from its start. With `whole`, the stream must end within `size`
 * bytes, of which `out` keeps the first: the rest, such as the zeros that pad a last page past
 * the part its section holds, is parsed and not written. Without `whole`, decompression stops once
 * `out` is full. `written` counts the bytes the stream makes, kept or not.
 */
export function decompressInto(
  src: Uint8Array,
  out: Uint8Array,
  whole = false,
  size = out.length,
): { written: number; consumed: number; stats: Lz77Stats } {
  const kept = Math.min(out.length, size);
  let ip = 0;
  let op = 0;

  const stats: Lz77Stats = {
    literalBytes: 0,
    matches: 0,
    opcodeClasses: new Map(),
    maxOffset: 0,
    maxLength: 0,
    overlapping: 0,
  };

  const done = () => ({ written: op, consumed: ip, stats });

  const byte = (): number => {
    if (ip >= src.length) throw new Malformed(`lz77: input ends at ${ip}`);

    return src[ip++]!;
  };

  /** Reads a literal length. Returns 0 without consuming when the next byte is an opcode. */
  const literalLength = (): number => {
    const b = byte();

    if (b >= 0x01 && b <= 0x0e) return b + 3;

    if ((b & 0xf0) !== 0) {
      ip--;

      return 0;
    }

    if (b === 0x0f) return 0x12;
    let total = 0x0f;

    for (;;) {
      const n = byte();

      if (n === 0) total += 0xff;
      else {
        total += n;
        break;
      }
    }

    return total + 3;
  };

  const longLength = (): number => {
    let total = 0;
    let b = byte();

    if (b !== 0) return b;
    total = 0xff;

    for (;;) {
      b = byte();

      if (b === 0) total += 0xff;
      else return total + b;
    }
  };

  /** Copies literals, and says whether the output is full and decompression stops. */
  const copyLiterals = (n: number): boolean => {
    if (op + n > size) {
      if (whole) throw new Malformed(`lz77: literal run of ${n} overruns output at ${op}`);
      n = size - op;
    }

    const keep = Math.max(0, Math.min(n, kept - op));

    for (let i = 0; i < keep; i++) out[op++] = byte();

    if (ip + n - keep > src.length) throw new Malformed(`lz77: input ends at ${src.length}`);
    ip += n - keep;
    op += n - keep;
    stats.literalBytes += n;

    return !whole && op === size;
  };

  if (copyLiterals(literalLength())) return done();

  for (;;) {
    const op1 = byte();

    if (op1 === 0x11) break;
    let length: number;
    let offset: number;
    let lit: number;
    let cls: number;

    if (op1 < 0x10) throw new Malformed(`lz77: opcode ${op1.toString(16)} at ${ip - 1}`);

    if (op1 >= 0x40) {
      cls = 0x40;
      length = (op1 >> 4) - 1;
      const op2 = byte();
      offset = ((op2 << 2) | ((op1 & 0x0c) >> 2)) + 1;
      lit = op1 & 3;
    } else if (op1 >= 0x20) {
      cls = op1 === 0x20 ? 0x20 : 0x21;
      length = op1 === 0x20 ? longLength() + 0x21 : op1 - 0x1e;
      const b1 = byte();
      const b2 = byte();
      offset = ((b1 >> 2) | (b2 << 6)) + 1;
      lit = b1 & 3;
    } else {
      cls = (op1 & 7) === 0 ? 0x10 : 0x12;
      length = (op1 & 7) === 0 ? longLength() + 9 : (op1 & 7) + 2;
      const b1 = byte();
      const b2 = byte();
      offset = ((b1 >> 2) | (b2 << 6)) + 0x4000 + (op1 & 8 ? 0x4000 : 0);
      lit = b1 & 3;
    }

    if (offset > op) throw new Malformed(`lz77: offset ${offset} before start at ${op}`);
    let full = false;

    if (op + length > size) {
      if (whole) throw new Malformed(`lz77: match of ${length} overruns output at ${op}`);
      length = size - op;
      full = true;
    }

    stats.matches++;
    stats.opcodeClasses.set(cls, (stats.opcodeClasses.get(cls) ?? 0) + 1);

    if (offset > stats.maxOffset) stats.maxOffset = offset;

    if (length > stats.maxLength) stats.maxLength = length;

    if (length > offset) stats.overlapping++;

    const keep = Math.max(0, Math.min(length, kept - op));

    for (let i = 0; i < keep; i++) {
      out[op] = out[op - offset]!;
      op++;
    }

    op += length - keep;

    if (full || (!whole && op === size)) return done();

    if (lit === 0) lit = literalLength();

    if (copyLiterals(lit)) return done();
  }

  return done();
}
