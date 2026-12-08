// What the preview of an edit needs of the fields of its pictures: the core's notes of a field
// drawn as saved, and when the pictures before an edit may not be kept for the picture after it.
import type { DrawingRead, ReadEntity } from "tsdraft";
import { isObject } from "./guards.ts";

/** What the core's notes start with for a field a picture draws as saved. */
export const SAVED_FIELD = "a field drawn as saved";

/** The note of a field drawn as saved because the picture's work on fields ran out. */
export const SPENT_FIELD = "a field drawn as saved past the picture's limit";

/**
 * True when the fragments of a picture before an edit may not stand for the picture after it:
 * the picture before ran out of its work on fields, or the edited read holds a text of fields the
 * source does not, so the work after it may run out where it did not before.
 */
export function fieldsMove(
  before: { notes: { approximate: object } },
  read: DrawingRead,
  after: DrawingRead,
): boolean {
  if (Object.hasOwn(before.notes.approximate, SPENT_FIELD)) return true;

  if (after === read) return false;
  const held = new Map<object, number>();

  for (const e of entitiesOf(read))
    if (e.kind === "mtext" && isObject(e.fieldText))
      held.set(e.fieldText, (held.get(e.fieldText) ?? 0) + 1);

  for (const e of entitiesOf(after)) {
    if (e.kind !== "mtext" || !isObject(e.fieldText)) continue;
    const n = held.get(e.fieldText) ?? 0;

    if (n === 0) return true;
    held.set(e.fieldText, n - 1);
  }

  return false;
}

/** Every entity a read keeps, of its spaces and its blocks. */
function* entitiesOf(read: DrawingRead): Generator<ReadEntity> {
  for (const list of [
    read.model.entities,
    ...read.layouts.map((l) => l.entities),
    ...read.blocks.map((b) => b.entities),
  ])
    yield* list ?? [];
}
