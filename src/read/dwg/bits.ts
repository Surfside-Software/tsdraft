// Bit-level reader for the encodings of ODA spec chapter 2. Bits run from the most significant
// bit of each byte. Every read stays inside its stream's end and throws `Malformed` past it.
import { keyOf } from "./handles.ts";

/** The byte a bit is in: a shift where the position fits 31 bits, and a division past them. */
const byteOf = (pos: number): number => (pos < 0x80000000 ? pos >> 3 : Math.floor(pos / 8));

/** What a reader throws for bytes that do not hold what their place says they hold. */
export class Malformed extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Malformed";
  }
}

export interface HandleRef {
  code: number;
  /** The handle's key (`./handles.ts`), or the offset of a relative reference. */
  value: number;
}

const F64 = new DataView(new ArrayBuffer(8));

export class BitReader {
  readonly data: Uint8Array;
  /** Position in bits. */
  pos: number;
  readonly end: number;

  constructor(data: Uint8Array, bitPos = 0, bitEnd = data.length * 8) {
    this.data = data;
    this.pos = bitPos;
    this.end = Math.min(bitEnd, data.length * 8);
  }

  /** Bits left before the end. */
  get left(): number {
    return this.end - this.pos;
  }

  #need(n: number): void {
    if (this.pos + n > this.end) throw new Malformed(`read past the end at bit ${this.pos}`);
  }

  bit(): number {
    this.#need(1);
    const b = (this.data[byteOf(this.pos)]! >> (7 - (this.pos % 8))) & 1;
    this.pos++;

    return b;
  }

  /** Up to 32 bits, most significant first. */
  bits(n: number): number {
    this.#need(n);
    // The codes for numbers and handles fit in one byte, possibly across a byte boundary.

    if (n <= 8) {
      const at = byteOf(this.pos);
      const end = (this.pos % 8) + n;
      this.pos += n;

      const v =
        end <= 8
          ? this.data[at]! >>> (8 - end)
          : ((this.data[at]! << 8) | this.data[at + 1]!) >>> (16 - end);

      return v & ((1 << n) - 1);
    }

    let v = 0;

    for (let i = 0; i < n; i++) {
      v = v * 2 + ((this.data[byteOf(this.pos)]! >> (7 - (this.pos % 8))) & 1);
      this.pos++;
    }

    return v;
  }

  rc(): number {
    this.#need(8);
    // Positions in bits pass 2^31 in a section of 256 MB, past what a shift of 32 bits holds.
    const at = byteOf(this.pos);
    const shift = this.pos % 8;
    this.pos += 8;

    if (shift === 0) return this.data[at]!;

    return ((this.data[at]! << shift) | (this.data[at + 1]! >> (8 - shift))) & 0xff;
  }

  rs(): number {
    const lo = this.rc();

    return lo | (this.rc() << 8);
  }

  rl(): number {
    const lo = this.rs();

    return (lo | (this.rs() << 16)) >>> 0;
  }

  rd(): number {
    this.#need(64);
    const at = byteOf(this.pos);
    const shift = this.pos % 8;
    this.pos += 64;

    if (shift === 0) {
      for (let i = 0; i < 8; i++) F64.setUint8(i, this.data[at + i]!);
    } else {
      for (let i = 0; i < 8; i++)
        F64.setUint8(i, (this.data[at + i]! << shift) | (this.data[at + i + 1]! >> (8 - shift)));
    }

    return F64.getFloat64(0, true);
  }

  bb(): number {
    return this.bits(2);
  }

  bs(): number {
    switch (this.bb()) {
      case 0: {
        const v = this.rs();

        return v >= 0x8000 ? v - 0x10000 : v;
      }

      case 1:
        return this.rc();
      case 2:
        return 0;
      default:
        return 256;
    }
  }

  bl(): number {
    switch (this.bb()) {
      case 0:
        return this.rl() | 0;
      case 1:
        return this.rc();
      case 2:
        return 0;
      default:
        throw new Malformed(`BL code 3 at bit ${this.pos - 2}`);
    }
  }

  /** Three bits give the byte count. A zero value needs just those three bits. */
  bll(): bigint {
    const n = this.bits(3);
    let v = 0n;

    for (let i = 0; i < n; i++) v |= BigInt(this.rc()) << BigInt(8 * i);

    return v;
  }

  bd(): number {
    switch (this.bb()) {
      case 0:
        return this.rd();
      case 1:
        return 1;
      case 2:
        return 0;
      default:
        throw new Malformed(`BD code 3 at bit ${this.pos - 2}`);
    }
  }

  /** BitDouble with default (spec 2.9). */
  dd(def: number): number {
    const code = this.bb();

    if (code === 0) return def;

    if (code === 3) return this.rd();
    F64.setFloat64(0, def, true);

    if (code === 2) {
      F64.setUint8(4, this.rc());
      F64.setUint8(5, this.rc());
    }

    for (let i = 0; i < 4; i++) F64.setUint8(i, this.rc());

    return F64.getFloat64(0, true);
  }

  /** BitThickness, R2000+ form. */
  bt(): number {
    return this.bit() ? 0 : this.bd();
  }

  /** BitExtrusion, R2000+ form. */
  be(): [number, number, number] {
    if (this.bit()) return [0, 0, 1];

    return [this.bd(), this.bd(), this.bd()];
  }

  /** Object type, R2010+ form (spec 2.12). */
  ot(): number {
    const code = this.bb();

    if (code === 0) return this.rc();

    if (code === 1) return this.rc() + 0x1f0;

    return this.rs();
  }

  /** A handle reference (spec 2.13): its code and its value, as a key (`./handles.ts`). */
  handle(): HandleRef {
    const first = this.rc();
    const code = first >>> 4;
    const count = first & 15;

    if (count > 8) throw new Malformed(`a handle of ${count} bytes at bit ${this.pos - 4}`);

    if (count < 7) {
      let value = 0;

      for (let i = 0; i < count; i++) value = value * 256 + this.rc();

      return { code, value };
    }

    let value = 0n;

    for (let i = 0; i < count; i++) value = (value << 8n) | BigInt(this.rc());

    return { code, value: keyOf(value) };
  }

  /**
   * Text of the formats before R2007: BS byte count, then the bytes in the file's code page, the
   * last of them a 0 that ends the text.
   */
  tv(decode: (bytes: Uint8Array) => string): string {
    const n = this.bs() & 0xffff;
    this.#need(n * 8);
    const bytes = new Uint8Array(n);

    for (let i = 0; i < n; i++) bytes[i] = this.rc();

    return decode(n > 0 && bytes[n - 1] === 0 ? bytes.subarray(0, n - 1) : bytes);
  }

  /**
   * `tv`, or for a text of more than `most` characters its count of bytes alone, its bytes passed
   * over unread.
   */
  tvAtMost(decode: (bytes: Uint8Array) => string, most: number): string | number {
    const at = this.pos;
    const n = this.bs() & 0xffff;

    // Its last byte may be the 0 that ends it.
    if (n <= most + 1) {
      this.pos = at;

      return this.tv(decode);
    }

    this.#need(n * 8);
    this.pos += n * 8;

    return n;
  }

  /** `tu`, or for a text of more than `most` characters its count alone, passed over unread. */
  tuAtMost(most: number): string | number {
    const at = this.pos;
    const n = this.bs() & 0xffff;

    if (n <= most) {
      this.pos = at;

      return this.tu();
    }

    this.#need(n * 16);
    this.pos += n * 16;

    return n;
  }

  /** Unicode text: BS character count, then 2 bytes per character. */
  tu(): string {
    // The count is unsigned. A text can have 32,768 characters or more.
    const n = this.bs() & 0xffff;
    this.#need(n * 16);
    const units = new Uint16Array(n);

    for (let i = 0; i < n; i++) units[i] = this.rs();
    let s = "";

    for (let i = 0; i < n; i += 4096) s += String.fromCharCode(...units.slice(i, i + 4096));

    return s;
  }
}

/**
 * Reads a modular char at a byte offset, before `end`. Returns the value and the next offset. A
 * value past 2^53 is not exact: the object map reads its handles with `modularHandle`.
 */
export function modularChar(
  data: Uint8Array,
  at: number,
  signed: boolean,
  end = data.length,
): [number, number] {
  let value = 0;
  let shift = 1;

  // Seven bytes of seven bits hold any handle or offset a double holds exactly.
  for (let n = 0; n < 8; n++) {
    if (at >= end) throw new Malformed("a modular char runs off the end");
    const b = data[at++]!;

    if (b & 0x80) {
      value += (b & 0x7f) * shift;
      shift *= 128;
    } else if (signed) {
      value += (b & 0x3f) * shift;

      return [b & 0x40 ? -value : value, at];
    } else {
      value += b * shift;

      return [value, at];
    }
  }

  throw new Malformed("a modular char of more than 8 bytes");
}

/** Reads an unsigned modular char exactly, as the object map holds a handle's difference. */
export function modularHandle(data: Uint8Array, at: number, end: number): [bigint, number] {
  let value = 0n;
  let shift = 0n;

  for (let n = 0; n < 9; n++) {
    if (at >= end) throw new Malformed("a modular char runs off the end");
    const b = data[at++]!;
    value |= BigInt(b & 0x7f) << shift;

    if ((b & 0x80) === 0) return [value, at];
    shift += 7n;
  }

  throw new Malformed("a modular char of more than 9 bytes");
}

/** Reads a modular short at a byte offset, before `end`. */
export function modularShort(data: Uint8Array, at: number, end = data.length): [number, number] {
  let value = 0;
  let shift = 1;

  for (let n = 0; n < 4; n++) {
    if (at + 2 > end) throw new Malformed("a modular short runs off the end");
    const w = data[at]! | (data[at + 1]! << 8);
    at += 2;
    value += (w & 0x7fff) * shift;

    if (!(w & 0x8000)) return [value, at];
    shift *= 0x8000;
  }

  throw new Malformed("a modular short of more than 4 words");
}
