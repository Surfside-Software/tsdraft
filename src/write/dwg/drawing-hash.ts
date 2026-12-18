// A hash of a Drawing as it was given, with every number at full precision. The drawing's GUIDs
// come from it, so two different drawings never share one, also when they differ only past the
// sixth decimal and their files are equal.
import { toJSON } from "../../json.ts";
import type { Drawing } from "../../drawing.ts";
import { Sha256 } from "./sha256.ts";

/**
 * The SHA-256 of the drawing's canonical JSON as UTF-8. The same drawing gives the same hash,
 * whatever order its keys were set in.
 */
export function hashDrawing(drawing: Drawing): Uint8Array {
  return new Sha256().update(new TextEncoder().encode(toJSON(drawing))).digest();
}
