// Which edit made each builder of additions, and for which space, so a helper given the builder
// can take the edit's plot ratio and know whether it draws in model space.
import type { DrawingBuilder } from "../drawing.ts";
import type { LayerChanges } from "./model.ts";

/** A builder of an edit's additions. */
type EditBuilt = DrawingBuilder<"R2018", number, undefined, string, string>;

/** What an edit's builder of additions draws in: its layout, or model space, and the edit's ratio. */
export interface EditSpace {
  readonly layout: string | undefined;
  readonly ratio: number | undefined;
  /** The layer changes the edit has stated so far, by key, which helpers of its builders see. */
  readonly layers: ReadonlyMap<string, readonly LayerChanges[]>;
}

const spaces = new WeakMap<EditBuilt, EditSpace>();

/** Records the space and ratio of an edit's builder. */
export function recordEditSpace(builder: EditBuilt, space: EditSpace): void {
  spaces.set(builder, space);
}

/** The space and ratio of an edit's builder, or undefined for a builder no edit made. */
export function editSpaceOf(builder: EditBuilt): EditSpace | undefined {
  return spaces.get(builder);
}
