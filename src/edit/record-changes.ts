// The records of a DWG an edit changes, each copied once, and the lists in them that grow.
import { fieldOf, type Handle, type Rec, type Value } from "../read/dwg/schema.ts";
import type { Decoded, Records } from "../write/dwg/edit-records.ts";

/** What one call changes of a file's records, into `changed`. */
export function recordChanges(records: Records, changed: Map<number, Decoded>) {
  // The lists this call has copied once and grows in place: a list copied for each item it takes
  // costs the square of its length.
  const grown = new WeakSet<Value[]>();

  /** A record of the file to change, as decoded and changed so far. */
  const change = (i: number, why: string): Rec => {
    let d = changed.get(i);

    if (d === undefined) {
      const was = records.changeable(i, why, undefined);
      d = { rec: structuredClone(was.rec), pad: was.pad };
      changed.set(i, d);
    }

    return d.rec;
  };

  const growing = <T extends Value>(
    rec: Rec,
    list: string,
    read: (r: Rec, name: string) => T[] | undefined,
  ): T[] => {
    const held = read(rec, list);

    if (held !== undefined && grown.has(held)) return held;
    const copy = [...(held ?? [])];
    grown.add(copy);
    rec[list] = copy;

    return copy;
  };

  const push = (rec: Rec, list: string, count: string | undefined, item: Handle): void => {
    const held = growing(rec, list, fieldOf.handles);
    held.push(item);

    if (count !== undefined) rec[count] = held.length;
  };

  /** Lists an insert at the end of its block record's inserts. */
  const listInsert = (rec: Rec, insert: number): void => {
    growing(rec, "insertMarks", fieldOf.numbers).push(1);
    push(rec, "inserts", undefined, { code: 4, value: insert });
  };

  return { change, push, listInsert };
}
