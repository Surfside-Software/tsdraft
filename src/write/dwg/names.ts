// Layer names as the leading CAD app takes them: which two names it holds to be the same layer.
// tsdraft's lint matches an entity to its layer by the same rule and does not export it, so it is
// stated here, and a test holds the two together for every character.

type Range = readonly [first: number, last: number];

/**
 * Where the leading CAD app takes upper and lower case as the same letter: A to Z, and every cased
 * character in these ranges. It folds one character at a time, so a capital sigma is the
 * same as a small sigma and not as a final sigma. Cased characters outside the ranges, such as
 * U+0178, U+1E9E, Cherokee and letters added to Unicode after about 2008, are different
 * names to the leading CAD app in their two cases.
 */
const FOLDED: readonly Range[] = [
  [0x41, 0x5a],
  [0xc0, 0x12e],
  [0x132, 0x176],
  [0x179, 0x1c4],
  [0x1c7, 0x1c7],
  [0x1ca, 0x1ca],
  [0x1cd, 0x1f1],
  [0x1f4, 0x232],
  [0x23b, 0x23d],
  [0x241, 0x376],
  [0x386, 0x3ee],
  [0x3f7, 0x522],
  [0x531, 0x556],
  [0x1e00, 0x1e94],
  [0x1ea0, 0x1ffc],
  [0x2160, 0x216f],
  [0x24b6, 0x24cf],
  [0xa640, 0xa65e],
  [0xa662, 0xa696],
  [0xa722, 0xa78b],
  [0xff21, 0xff3a],
];

const inRanges = (code: number, ranges: readonly Range[]): boolean =>
  ranges.some(([first, last]) => code >= first && code <= last);

/**
 * A name with every letter the leading CAD app folds in its lower case. Two names with the same
 * fold are one name to the leading CAD app.
 */
export function foldDwgName(name: string): string {
  let out = "";

  for (let i = 0; i < name.length; i++) {
    const c = name[i]!;
    const lower = inRanges(name.charCodeAt(i), FOLDED) ? c.toLowerCase() : c;
    // Every folded character has a lower case of one character. Keep the original otherwise.
    out += lower.length === 1 ? lower : c;
  }

  return out;
}
