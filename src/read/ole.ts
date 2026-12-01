// An OLE frame's data as a DXF holds it, and the rule for one CAD programs place: the readers read
// a frame by it, and the edits move one by it.
import { MOST_TRANSFORM } from "../edit/bound.ts";

/** The bytes an OLE frame's data starts with: its mark, then its four corners. */
export const OLE_HEAD = 98;

/** The mark a frame's data starts with, two bytes lowest first. */
export const OLE_MARK = 0x5580;

/**
 * The corners the head of a frame's data holds, from the upper left around to the lower left,
 * each x, y and z, or undefined unless it starts with `OLE_MARK` and its 12 numbers are finite and
 * within `MOST_TRANSFORM`, so that no transform an edit allows takes one past the doubles.
 */
export function oleHeadCorners(head: Uint8Array): number[][] | undefined {
  if (head.length < OLE_HEAD) return undefined;
  const view = new DataView(head.buffer, head.byteOffset, OLE_HEAD);

  if (view.getUint16(0, true) !== OLE_MARK) return undefined;

  const corners = [0, 1, 2, 3].map((k) =>
    [0, 1, 2].map((a) => view.getFloat64(2 + 24 * k + 8 * a, true)),
  );

  return corners.flat().every((n) => Math.abs(n) <= MOST_TRANSFORM) ? corners : undefined;
}

/** A DXF frame's data: where its groups are, its head and its corners. */
export interface OleData {
  /** The index of each group 310 of the data, in order. */
  readonly data: readonly number[];
  /** The index of each of the groups 10, 20, 30, 11, 21 and 31 the frame holds. */
  readonly place: ReadonlyMap<number, number>;
  /** The data's first `OLE_HEAD` bytes. */
  readonly head: Uint8Array;
  readonly corners: number[][];
  /** True when the data's digits are lower case. */
  readonly lower: boolean;
}

/** Whether a group's value is hexadecimal digits alone. */
export const isHex = (value: string): boolean => /^[0-9A-Fa-f]*$/.test(value);

/** What a reader that keeps only a frame's head counted of all its data. */
export interface OleHeld {
  /** The count of the data's digits. */
  readonly digits: number;
  /** True when every group of the data is hexadecimal digits. */
  readonly hex: boolean;
}

/**
 * The data of a DXF's OLE frame, from the groups of its `AcDbOle2Frame` subclass: group 90, the
 * data's length, then the data in groups 310. Undefined unless the groups hold exactly that many
 * bytes in hexadecimal digits and its head gives corners, so a frame CAD programs refuse, cannot
 * place or an edit cannot write is not read. `held` is what was counted of the data where the
 * groups given keep only its head.
 */
export function oleDataOf(
  count: number,
  code: (i: number) => number,
  value: (i: number) => string,
  held?: OleHeld,
): OleData | undefined {
  const data: number[] = [];
  const place = new Map<number, number>();
  let inside = false;
  let stated: string | undefined;
  let digits = 0;
  let hex = true;

  for (let i = 0; i < count; i++) {
    const c = code(i);

    if (c === 1001) break;

    if (c === 100) inside = value(i) === "AcDbOle2Frame";
    else if (!inside) continue;
    else if (c === 90) stated ??= value(i).trim();
    else if (c === 310 && stated !== undefined) {
      data.push(i);
      digits += value(i).length;
      hex &&= isHex(value(i));
    } else if ([10, 20, 30, 11, 21, 31].includes(c) && !place.has(c)) place.set(c, i);
  }

  const whole = held ?? { digits, hex };

  if (
    stated === undefined ||
    !/^\d+$/.test(stated) ||
    !whole.hex ||
    Number(stated) < OLE_HEAD ||
    whole.digits !== 2 * Number(stated)
  )
    return undefined;
  let text = "";

  for (const i of data) {
    if (text.length >= 2 * OLE_HEAD) break;
    text += value(i);
  }

  text = text.slice(0, 2 * OLE_HEAD);

  const head = Uint8Array.from({ length: OLE_HEAD }, (_, k) =>
    parseInt(text.slice(2 * k, 2 * k + 2), 16),
  );

  const corners = oleHeadCorners(head);

  return corners && { data, place, head, corners, lower: /[a-f]/.test(text) };
}
