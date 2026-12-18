// Bookmark titles. tsdraft writes a bookmark for each sheet, titled with the layout's name, and
// has no option for another title. This step adds the sheet's title, as in "C-3   DRAINAGE &
// GRADING", with pdf-lib. It is the only module that uses pdf-lib.
import assert from "node:assert/strict";
import { PDFDocument, PDFName, PDFHexString } from "pdf-lib";
import { register } from "./ref/Copperleaf/key-plan.mts";

export async function nameBookmarks(plot) {
  const pdf = await PDFDocument.load(plot, { updateMetadata: false });
  const { context } = pdf;
  const outlines = context.lookup(pdf.catalog.get(PDFName.of("Outlines")));
  let item = context.lookup(outlines.get(PDFName.of("First")));
  for (const [id, name] of register) {
    assert.equal(item.get(PDFName.of("Title")).decodeText(), id);
    item.set(PDFName.of("Title"), PDFHexString.fromText(id + "   " + name));
    const next = item.get(PDFName.of("Next"));
    item = next && context.lookup(next);
  }
  assert.equal(item, undefined);
  return pdf.save({ useObjectStreams: false });
}
