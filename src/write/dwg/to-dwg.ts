// The clean-room AC1032 writer.
import type { Diagnostic } from "../../lint.ts";
import type { Drawing } from "../../drawing.ts";
import { dwgProblems, writeDwg } from "./writer.ts";

/**
 * Writes the drawing as a DWG file of the 2018 format (AC1032). Throws tsdraft's `DrawingError`
 * with the diagnostics of `lintDWG` when the drawing cannot be written.
 */
export function toDWG(drawing: Drawing): Uint8Array {
  return writeDwg(drawing);
}

/**
 * Every problem `toDWG` would refuse the drawing for, without writing it, so a caller can ask
 * before export. It is the errors of tsdraft's `lint` for R2018 and its `check-capped` warning,
 * which `toDXF` refuses too, or, when there are none, what
 * a DWG cannot hold though tsdraft's DXF can: a text longer than 65,534 characters, and a
 * centered or right-justified text with a character outside U+0020 to U+007E and U+00A0 to
 * U+00FF, with `%%`, or with a space at either end. An attribute definition's default value
 * and the value an insert gives an attribute are texts too. Empty when `toDWG` will write the
 * drawing.
 */
export function lintDWG(drawing: Drawing): Diagnostic[] {
  return dwgProblems(drawing);
}
