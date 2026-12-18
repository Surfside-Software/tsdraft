// A space's additions as `toDWG` writes them. `toDWG` numbers its handles as the core's DXF writer
// does, but leaves out records the DXF holds: the plot styles' dictionary and its placeholder, the
// group dictionary, and a `Standard` dimension style in a drawing with no other. A file the leading
// CAD app saved holds each of them, and one `toDWG` wrote may not, so the plan of additions into a
// DWG, in the editor and in the read that foretells the copy, takes a table record or object as new
// only where `toDWG` writes it.
import type { Drawing } from "../../drawing.ts";
import { EditError } from "../../edit/model.ts";
import { readDWGBytes } from "../../read/dwg/reader.ts";
import { Records } from "./edit-records.ts";
import { writeDwg } from "./writer.ts";

/** A space's additions as `toDWG` writes them, read as records. */
export function drawnDwg(drawing: Drawing): Records {
  try {
    return new Records(readDWGBytes(writeDwg(drawing)).document);
  } catch (error) {
    throw new EditError(
      `The additions cannot be written as DWG: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/** The handles of the records a DWG holds, as its DXF names them. */
export function handlesOf(w: Records): Set<string> {
  const out = new Set<string>();

  for (let i = 0; i < w.doc.count; i++) out.add(w.hex(i));

  return out;
}
