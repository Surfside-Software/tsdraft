// The SHA-256 of an edit as data: the same for an edit and for its copy through JSON, so the edit a
// build previewed and the one a write builds again can be told apart.
import { createHash } from "node:crypto";
import type { Edit } from "tsdraft";

export const editHash = (edit: Edit): string =>
  createHash("sha256").update(JSON.stringify(edit)).digest("hex");
