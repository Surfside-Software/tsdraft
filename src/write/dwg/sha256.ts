// SHA-256 (FIPS 180-4), used to derive a drawing's GUIDs from its contents. The constants are
// computed from the primes, as the standard defines them.

function primes(count: number): number[] {
  const out: number[] = [];

  for (let n = 2; out.length < count; n++) if (out.every((p) => n % p !== 0)) out.push(n);

  return out;
}

/** The first 32 bits of the fractional part of `x`. */
const fraction = (x: number): number => Math.floor((x - Math.floor(x)) * 2 ** 32) >>> 0;

const K = Uint32Array.from(primes(64), (p) => fraction(Math.cbrt(p)));
const H0 = Uint32Array.from(primes(8), (p) => fraction(Math.sqrt(p)));

const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));

export class Sha256 {
  private h = Uint32Array.from(H0);
  private block = new Uint8Array(64);
  private fill = 0;
  private length = 0;
  private w = new Int32Array(64);

  update(data: Uint8Array): this {
    this.length += data.length;
    let at = 0;

    while (at < data.length) {
      if (this.fill === 0 && at + 64 <= data.length) {
        this.compress(data, at);
        at += 64;
        continue;
      }

      const take = Math.min(64 - this.fill, data.length - at);
      this.block.set(data.subarray(at, at + take), this.fill);
      this.fill += take;
      at += take;

      if (this.fill === 64) {
        this.compress(this.block, 0);
        this.fill = 0;
      }
    }

    return this;
  }

  private compress(b: Uint8Array, at: number): void {
    const w = this.w;

    for (let i = 0; i < 16; i++, at += 4)
      w[i] = (b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!;

    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]!;
      const c = w[i - 2]!;
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(c, 17) ^ rotr(c, 19) ^ (c >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) | 0;
    }

    // Signed arithmetic keeps each intermediate word at 32 bits. The final state is unsigned.
    const s = this.h;

    let a = s[0]! | 0,
      bb = s[1]! | 0,
      c = s[2]! | 0,
      d = s[3]! | 0;

    let e = s[4]! | 0,
      f = s[5]! | 0,
      g = s[6]! | 0,
      h = s[7]! | 0;

    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + K[i]! + w[i]!) | 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & bb) ^ (a & c) ^ (bb & c);
      const t2 = (s0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = bb;
      bb = a;
      a = (t1 + t2) | 0;
    }

    // Each word is kept to 32 bits. The state is a Uint32Array and would wrap anyway, and the
    // mask says so where the sum is made.
    s[0] = (s[0]! + a) >>> 0;
    s[1] = (s[1]! + bb) >>> 0;
    s[2] = (s[2]! + c) >>> 0;
    s[3] = (s[3]! + d) >>> 0;
    s[4] = (s[4]! + e) >>> 0;
    s[5] = (s[5]! + f) >>> 0;
    s[6] = (s[6]! + g) >>> 0;
    s[7] = (s[7]! + h) >>> 0;
  }

  /** The 32-byte digest. The hasher cannot be used afterwards. */
  digest(): Uint8Array {
    const bits = this.length * 8;
    const tail = new Uint8Array(((this.fill + 9 + 63) & ~63) - this.fill);
    tail[0] = 0x80;
    const dv = new DataView(tail.buffer);
    dv.setUint32(tail.length - 8, Math.floor(bits / 2 ** 32));
    dv.setUint32(tail.length - 4, bits >>> 0);
    this.length -= tail.length;
    this.update(tail);
    const out = new Uint8Array(32);
    const ov = new DataView(out.buffer);
    this.h.forEach((v, i) => ov.setUint32(i * 4, v));

    return out;
  }
}
