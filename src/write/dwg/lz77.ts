// Compressor for the pages of an AC1018+ DWG (ODA spec 4.7).
//
// A stream is a literal run, then any number of (match, literal run) pairs, then the
// terminator. A match copies `length` bytes from `distance` bytes back, and may overlap the
// bytes it writes. The file stores distance - 1. Three match forms exist:
//
//   near  distance 1..1024,      length 3..14            2 bytes
//   mid   distance 1..16384,     length 3..33, or more   3 bytes, plus length bytes above 33
//   far   distance 16385..32767, length 4..9, or more    3 bytes, plus length bytes above 9
//
// The far opcodes this compressor writes are 0x10 and 0x12 to 0x17: the low three bits hold the
// length less 2, or 0 when length bytes follow. The leading CAD app also reads 0x18 to 0x1F, where
// bit 3 adds 16,384 to the distance, so a match could reach 49,151 bytes back. This compressor does
// not, by a decision of the writer: the leading CAD app's own files never do, and the spec gives
// those opcodes another meaning, so another reader may not follow. No match here is more than
// 32,767 bytes back, in data pages and map pages alike.
//
// A literal run of 1 to 3 bytes is announced by two bits of the match before it and costs
// nothing extra. A longer run has its own length byte or bytes. The first run of a stream has
// no match before it, so it is 4 bytes or longer.
//
// The match finder keeps hash chains over 3-byte sequences, and the parser picks matches by
// dynamic programming over exact byte costs, so the output is close to the smallest this
// format allows for the window it searches.

const MIN_MATCH = 3;
const HASH_BITS = 15;
const NEAR_MAX_DISTANCE = 0x400;
const MID_MAX_DISTANCE = 0x4000;
const FAR_MAX_DISTANCE = 0x7fff;
const NEAR_MAX_LENGTH = 14;
const MID_SHORT_MAX_LENGTH = 33;

/** Opcodes 0x12 to 0x17 hold far lengths 4 to 9. */
const FAR_SHORT_MAX_LENGTH = 9;

/**
 * A match this long is taken whole. Below it the parser weighs every length of every
 * candidate, which costs time in proportion to the length, so data with long repeats at every
 * position, such as many texts that share a label, would take seconds per megabyte. At 128
 * the test drawings compress to the same size as with no limit.
 */
const DEFAULT_NICE_LENGTH = 128;

export interface CompressOptions {
  /** How many earlier positions to try per match search. Higher is smaller and slower. */
  chainDepth?: number;
  /** A match this long is taken at once, without weighing alternatives inside it. */
  niceLength?: number;
}

/** Bytes a run-on length costs: one byte, plus one for every 255 above the first 255. */
function extraLengthBytes(n: number): number {
  return 1 + Math.floor((n - 1) / 255);
}

/** Bytes a match costs, or 0 when no form can express it. */
export function matchCost(length: number, distance: number): number {
  if (distance <= NEAR_MAX_DISTANCE && length <= NEAR_MAX_LENGTH) return 2;

  if (distance <= MID_MAX_DISTANCE)
    return length <= MID_SHORT_MAX_LENGTH ? 3 : 3 + extraLengthBytes(length - MID_SHORT_MAX_LENGTH);

  if (distance > FAR_MAX_DISTANCE || length < 4) return 0;

  return length <= FAR_SHORT_MAX_LENGTH ? 3 : 3 + extraLengthBytes(length - FAR_SHORT_MAX_LENGTH);
}

/** Bytes the length of a literal run costs, beyond the literals themselves. */
export function literalHeaderCost(n: number, first: boolean): number {
  if (n === 0) return 0;

  if (n <= 3) return first ? Infinity : 0;

  if (n <= 18) return 1;

  return 1 + extraLengthBytes(n - 18);
}

function pushRunOn(out: number[], n: number): void {
  let left = n;

  while (left > 255) {
    out.push(0);
    left -= 255;
  }

  out.push(left);
}

function pushLiteralHeader(out: number[], n: number): void {
  // 4..18 fit one byte holding n - 3. Longer runs: a zero byte, then n - 18 as a run-on length.
  if (n <= 18) out.push(n - 3);
  else {
    out.push(0);
    pushRunOn(out, n - 18);
  }
}

function pushMatch(out: number[], length: number, distance: number, literalsAfter: number): void {
  const lit = literalsAfter <= 3 ? literalsAfter : 0;
  const d = distance - 1;

  if (distance <= NEAR_MAX_DISTANCE && length <= NEAR_MAX_LENGTH) {
    out.push(((length + 1) << 4) | ((d & 3) << 2) | lit, d >> 2);

    return;
  }

  if (distance <= MID_MAX_DISTANCE) {
    if (length <= MID_SHORT_MAX_LENGTH) out.push(length + 0x1e);
    else {
      out.push(0x20);
      pushRunOn(out, length - MID_SHORT_MAX_LENGTH);
    }

    out.push(((d << 2) & 0xff) | lit, d >> 6);

    return;
  }

  const f = distance - 0x4000;

  if (length <= FAR_SHORT_MAX_LENGTH) out.push(0x10 | (length - 2));
  else {
    out.push(0x10);
    pushRunOn(out, length - FAR_SHORT_MAX_LENGTH);
  }

  out.push(((f << 2) & 0xff) | lit, f >> 6);
}

/** One step of a parse: `literals` plain bytes, then a match. The last step has length 0. */
export interface Token {
  literals: number;
  length: number;
  distance: number;
}

/** Writes a parse as a stream, ending with the terminator and the two zero bytes after it. */
export function encodeTokens(data: Uint8Array, tokens: readonly Token[]): Uint8Array {
  const out: number[] = [];
  let pos = 0;

  for (let t = 0; t < tokens.length; t++) {
    const tok = tokens[t]!;

    if (t === 0) {
      if (tok.literals > 0 && tok.literals < 4)
        throw new RangeError("the first literal run of a stream must be 0 or at least 4 bytes");

      if (tok.literals > 0) pushLiteralHeader(out, tok.literals);
    } else if (tok.literals > 3) pushLiteralHeader(out, tok.literals);

    for (let i = 0; i < tok.literals; i++) out.push(data[pos++]!);

    if (tok.length === 0) break;

    if (matchCost(tok.length, tok.distance) === 0 || tok.length < MIN_MATCH)
      throw new RangeError(`no match form for length ${tok.length} at distance ${tok.distance}`);
    pushMatch(out, tok.length, tok.distance, tokens[t + 1]?.literals ?? 0);
    pos += tok.length;
  }

  if (pos !== data.length) throw new RangeError("the parse does not cover the data");
  // The terminator. The leading CAD app refuses a stream without the two zero bytes.
  out.push(0x11, 0, 0);

  return Uint8Array.from(out);
}

/** Finds a parse of `data` with a small encoded size. */
export function parse(data: Uint8Array, options: CompressOptions = {}): Token[] {
  const n = data.length;

  if (n < 4) throw new RangeError("a compressed stream needs at least 4 bytes of data");
  const chainDepth = options.chainDepth ?? 64;
  const nice = options.niceLength ?? DEFAULT_NICE_LENGTH;

  // cost[i]: fewest bytes that encode data[0..i) with a match ending at i (or i = 0).
  const cost = new Float64Array(n + 1).fill(Infinity);
  const fromLit = new Int32Array(n + 1);
  const fromLen = new Int32Array(n + 1);
  const fromDist = new Int32Array(n + 1);
  cost[0] = 0;

  const head = new Int32Array(1 << HASH_BITS).fill(-1);
  const prev = new Int32Array(n);

  const hashAt = (i: number): number =>
    (((data[i]! << 10) ^ (data[i + 1]! << 5) ^ data[i + 2]!) * 0x9e37) & ((1 << HASH_BITS) - 1);

  let inserted = 0;

  const insertUpTo = (limit: number): void => {
    const stop = Math.min(limit, n - 2);

    for (; inserted < stop; inserted++) {
      const h = hashAt(inserted);
      prev[inserted] = head[h]!;
      head[h] = inserted;
    }
  };

  // The cheapest way to reach position i as the start of a match, over the literal run before
  // it: reach[i] = min over boundaries b <= i of cost[b] + (i - b) + header(i - b).
  // Runs of 4 and longer are tracked through the best "cost[b] - b", which leaves out the
  // rare extra header bytes of runs above 18. The backtrack recomputes exact sizes.
  let bestLongBase = Infinity;
  let bestLongAt = -1;
  let skipUntil = 0;

  const candLen = new Int32Array(64);
  const candDist = new Int32Array(64);

  for (let i = 0; i + MIN_MATCH <= n; i++) {
    // A boundary b may start a long run that reaches i when i - b >= 4.
    if (i >= 4) {
      const b = i - 4;
      const base = cost[b]! - b;

      if (base < bestLongBase) {
        bestLongBase = base;
        bestLongAt = b;
      }
    }

    if (i < skipUntil) continue;
    let reach = Infinity;
    let reachLit = 0;

    if (cost[i]! < reach) {
      reach = cost[i]!;
      reachLit = 0;
    }

    for (let k = 1; k <= 3 && k < i; k++) {
      const c = cost[i - k]! + k;

      if (c < reach) {
        reach = c;
        reachLit = k;
      }
    }

    if (bestLongAt >= 0) {
      const run = i - bestLongAt;
      const c = cost[bestLongAt]! + run + literalHeaderCost(run, bestLongAt === 0);

      if (c < reach) {
        reach = c;
        reachLit = run;
      }
    }

    if (reach === Infinity) continue;

    insertUpTo(i);
    // Walk the chain from the nearest earlier occurrence outward, keeping each new best length.
    let count = 0;
    let bestLen = MIN_MATCH - 1;
    const maxLen = n - i;
    let p = head[hashAt(i)]!;

    for (let depth = 0; p >= 0 && depth < chainDepth; depth++, p = prev[p]!) {
      const dist = i - p;

      if (dist > FAR_MAX_DISTANCE) break;

      if (data[p + bestLen] !== data[i + bestLen] && bestLen >= MIN_MATCH) continue;
      let len = 0;

      while (len < maxLen && data[p + len] === data[i + len]) len++;

      if (len > bestLen) {
        if (count === 64) break;
        candLen[count] = len;
        candDist[count] = dist;
        count++;
        bestLen = len;

        if (len >= nice) break;
      }
    }

    if (count === 0) continue;

    const distance = candDist[count - 1];

    const longCost = bestLen >= nice && distance !== undefined ? matchCost(bestLen, distance) : 0;

    if (distance !== undefined && longCost !== 0) {
      // Long enough: take all of it from here, and do not start matches inside it.
      const c = reach + longCost;
      const end = i + bestLen;

      if (c < cost[end]!) {
        cost[end] = c;
        fromLit[end] = reachLit;
        fromLen[end] = bestLen;
        fromDist[end] = distance;
      }

      skipUntil = end;
      continue;
    }

    let from = MIN_MATCH;

    for (let k = 0; k < count; k++) {
      const top = candLen[k]!;
      const dist = candDist[k]!;

      for (let len = from; len <= top; len++) {
        const mc = matchCost(len, dist);

        if (mc === 0) continue;
        const c = reach + mc;
        const end = i + len;

        if (c < cost[end]!) {
          cost[end] = c;
          fromLit[end] = reachLit;
          fromLen[end] = len;
          fromDist[end] = dist;
        }
      }

      from = top + 1;
    }
  }

  // Close the stream: the best boundary to run literals from to the end.
  let endAt = -1;
  let endCost = Infinity;

  for (let b = 0; b <= n; b++) {
    if (cost[b] === Infinity) continue;
    const run = n - b;
    const c = cost[b]! + run + literalHeaderCost(run, b === 0);

    if (c < endCost) {
      endCost = c;
      endAt = b;
    }
  }

  const tokens: Token[] = [{ literals: n - endAt, length: 0, distance: 0 }];

  for (let at = endAt; at > 0;) {
    const len = fromLen[at]!;
    const lit = fromLit[at]!;
    tokens.push({ literals: lit, length: len, distance: fromDist[at]! });
    at -= len + lit;
  }

  tokens.reverse();

  return tokens;
}

/** Compresses one page. The output ends with the terminator and two zero bytes. */
export function compress(data: Uint8Array, options: CompressOptions = {}): Uint8Array {
  return encodeTokens(data, parse(data, options));
}

/**
 * A parse that takes the longest match it finds at each place and moves on, searching
 * `chainDepth` earlier places: an order of magnitude faster than `parse` and a few percent
 * larger. The copy of a firm's file uses it, whose size is the firm's already; `toDWG`'s own
 * files keep `parse`, whose sizes are held to the leading CAD app's.
 */
export function quickParse(data: Uint8Array, chainDepth = 4): Token[] {
  const n = data.length;

  if (n < 4) throw new RangeError("a compressed stream needs at least 4 bytes of data");
  const head = new Int32Array(1 << HASH_BITS).fill(-1);
  const prev = new Int32Array(n);

  const hashAt = (i: number): number =>
    (((data[i]! << 10) ^ (data[i + 1]! << 5) ^ data[i + 2]!) * 0x9e37) & ((1 << HASH_BITS) - 1);

  const insert = (i: number): void => {
    if (i + 2 >= n) return;
    const h = hashAt(i);
    prev[i] = head[h]!;
    head[h] = i;
  };

  const tokens: Token[] = [];
  let literals = 0;
  let i = 0;

  while (i + MIN_MATCH <= n) {
    let bestLen = 0;
    let bestDist = 0;

    // The first run of a stream is 0 or 4 bytes and more, so no match ends a run of 1 to 3.
    if (tokens.length > 0 || literals === 0 || literals >= 4) {
      const maxLen = n - i;
      let p = i + 2 < n ? head[hashAt(i)]! : -1;

      for (let depth = 0; p >= 0 && depth < chainDepth; depth++, p = prev[p]!) {
        const dist = i - p;

        if (dist > FAR_MAX_DISTANCE) break;

        if (bestLen > 0 && data[p + bestLen] !== data[i + bestLen]) continue;
        let len = 0;

        while (len < maxLen && data[p + len] === data[i + len]) len++;

        if (len >= MIN_MATCH && len > bestLen && matchCost(len, dist) !== 0) {
          bestLen = len;
          bestDist = dist;
        }
      }
    }

    if (bestLen === 0) {
      insert(i);
      literals++;
      i++;
      continue;
    }

    tokens.push({ literals, length: bestLen, distance: bestDist });

    for (let k = 0; k < bestLen; k++) insert(i + k);
    i += bestLen;
    literals = 0;
  }

  tokens.push({ literals: literals + (n - i), length: 0, distance: 0 });

  return tokens;
}

/** `compress` with `quickParse`. */
export function compressQuickly(data: Uint8Array): Uint8Array {
  return encodeTokens(data, quickParse(data));
}
