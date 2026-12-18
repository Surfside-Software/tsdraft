# The readers

Rules for agents who change anything under `src/read/`. [AGENTS.md](../../AGENTS.md) has the rules
that hold for every change.

## Clean-room rules for DWG

These rules apply to `src/read/dwg/`, the writer and editor in `src/write/dwg/`, their callers,
documentation and tests.

- Use the ODA's published _Open Design Specification for .dwg files_, the DXF Reference
  and independent experiments with drawings created for that purpose. Use the published
  MS-CFB and MS-OLEDS specifications only for the payload of an OLE frame.
- Never consult the source of another DWG reader or writer, regardless of its licence.
  Never copy code, tables or text from a specification or another implementation. Describe
  a field in your own words and record the section or independent observation behind it.
- Use only original, synthetic drawings in this repository. Never commit someone else's
  file, extracted bytes, names or drawing contents. Keep format research and reference files
  out of the package. `test/workshop.dwg` is a complete drawing made for the reader tests.
- The library has no dependency on a filesystem or a CAD program. Keep the read path
  portable. Bound counts, offsets and lengths before allocating, decompressing or iterating.
  Preserve the limits on section sizes, decoded records, handles and references. Unlike DXF,
  DWG requires random access. Collect a stream within the limit in `src/read/dwg/reader.ts`.
- Export `readDWG` from `tsdraft`. The modules in `tsdraft/internal/dwg/*` are implementation
  details. Keep the public function on the shared `ReadOptions` and `DrawingRead` contract.
- Export `toDWG`, `lintDWG`, `editDWG` and `dwgEditor` from `tsdraft`. The modules in
  `tsdraft/internal/dwg-write/*` are implementation details. The reader imports nothing of
  `src/write/`.
- The writer uses no Node module and reads no file. `toDWG` runs `lint` for R2018 first and
  throws its `DrawingError`. The same drawing always gives the same bytes: dates are fixed and
  the drawing's GUIDs come from a hash of the drawing.
- Copy no bytes of another program's file into the writer: no template drawing, and no section
  or object kept as an opaque block. Every byte it writes comes from code that knows the field.
  An edit copies the records it does not change from the file it edits, and from no other.

## Shared model

- `src/read/` reads a file into a `DrawingRead`, the read model, which is not a `Drawing` and is
  never written back. `readDXF` reads as the bytes arrive and must never hold the whole file or
  a list that grows with entities past its limits, `CENSUS_LIMIT`, `BLOCK_ITEMS` and
  `GEOMETRY_ITEMS`; a record's binary groups are dropped as they arrive. Without `geometry` it
  keeps no text of model space or a layout and no attribute value. It throws only a
  `ReadError`, for a file it cannot read at all, and counts the rest it does not understand under
  `unread`. A group's default, such as the text style `Standard`, is filled in, since the leading
  CAD app leaves a default out. `src/read/entities.ts` reads each kind of `ReadEntity`, for blocks
  and spaces alike, and `costOf` there is what each costs against a budget. A string holds what
  that app holds after reading the file, by the passes `src/read/groups.ts` makes, and a justified
  text whose file stores its alignment point as its start is placed from `layoutText` only where
  the layout is exact. No map of a read is keyed by a name longer than a DXF value holds, since
  V8 hashes a long string by its length alone. `src/read/document.ts` is the document of a DXF:
  where each record is in bytes, so the records copied in order give the file back. It is
  internal. `checkDrawingRead` holds a reader's answer to the model's fields: change both
  together, and the reading page, `docs/reading.md`. `test/read-fuzz.ts` fuzzes the reader from
  a seed, and `test/read-agreement.ts` holds a read with geometry to the `Drawing` it came from.
  A read with `only` reads the file twice, and `src/read/part.ts` decides what it keeps: a box
  there is never smaller than what the picture draws, and an entity it cannot box is kept.
- An `MTEXT`'s `fieldText` is attached in the reader's last pass, after `GEOMETRY_ITEMS` chose
  what is kept, within `FIELD_WORK` and `FIELD_CHARS` of `src/read/fields.ts`, so it never takes
  an entity away. A text whose fields the reader did not keep, or never looked at, is `"not
  kept"`, and the edit rules refuse its copy. `src/read/fields.ts` alone works a text out for a
  picture: once a conversion, for the host and its xrefs together, within `FIELD_DRAWN`, and the
  same on every layout. A picture of a read by area, as of an xref a named sheet's preview reads,
  may work out past `FIELD_DRAWN` a text a whole read leaves as saved, as such a read keeps
  entities a whole read leaves past `GEOMETRY_ITEMS`: that is expected. Both formats use the same entity costs,
  field rules and filters. Keep format-specific record names in `src/read/dwg/rules.ts`.
