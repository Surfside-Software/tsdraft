// What the edit tests share: an edit of a file's bytes, the check that a copy holds what its edit
// says, and a dimension to edit.
import assert from "node:assert/strict";
import {
  checkEditedCopy,
  dxfEditor,
  type DrawingBuilder,
  type DrawingRead,
  type Edit,
  type EditStatement,
} from "../src/index.ts";
import { sha256 } from "../src/sha256.ts";

export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);

/** An edit `rev-1` of `plan.dxf`, which has these bytes. */
export const editOf = (bytes: Uint8Array, more: Partial<Edit> = {}): Edit => ({
  format: 0,
  file: "plan.dxf",
  sha256: sha256(bytes),
  name: "rev-1",
  statements: [],
  ...more,
});

export const editBy = (bytes: Uint8Array, statements: readonly EditStatement[]): Edit =>
  editOf(bytes, { statements });

/** Asserts that every check of an edited DXF passes. */
export async function passes(
  bytes: Uint8Array,
  read: DrawingRead,
  edit: Edit,
  copy: Uint8Array,
  message?: string,
): Promise<void> {
  const checks = await checkEditedCopy(dxfEditor, bytes, read, edit, copy);
  assert.deepEqual(
    checks.filter((c) => !c.passed),
    [],
    message,
  );
}

/** A dimension style `D`, and a dimension 10 long in it. */
export function dimensioned(d: DrawingBuilder): void {
  d.dimensionStyle({
    name: "D",
    textHeight: 0.1,
    arrowSize: 0.1,
    extensionOffset: 0,
    extensionBeyond: 0,
    textGap: 0,
    precision: 0,
  });
  d.linearDimension([0, 0], [10, 0], [0, 2], { style: "D" });
}
