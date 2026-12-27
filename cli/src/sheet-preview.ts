// The parts of a named sheet that a preview can keep between edits of its model.
import type {
  DrawingRead,
  EditPreview,
  PictureRun,
  ReadEntity,
  ReadPicture,
  ReadSvgOptions,
} from "tsdraft";
import { SPENT_FIELD } from "./fields-preview.ts";
import { isString } from "./guards.ts";

type Tools = Pick<typeof import("tsdraft"), "editedPicture" | "layerKey">;

type Changes = Pick<EditPreview, "drawn" | "erased" | "moved" | "added">;

type FilePictures = typeof import("#tsdraft/read/picture").filePictures;

export type SheetPreview = (
  filePictures: FilePictures,
  change?: Changes,
) => (layout: string) => string | undefined;

/** Each placement has its own set of fragments, even in two viewports of one insert. */
function placements(picture: ReadPicture, name: string): Map<string, PictureRun> {
  const runs = new Map<string, PictureRun>();

  for (const piece of picture.pieces) {
    if (isString(piece) || piece.kind !== "fragments") continue;

    for (const f of piece.fragments) {
      if (f.run?.xref !== name) continue;
      runs.set([piece.space, piece.viewport, f.handle].join("/"), f.run);
    }
  }

  return runs;
}

/**
 * A sheet that places one name for the edited file at the top of a space. A nested
 * insert or an array has no separate run for each placement. Draw those sheets whole.
 * Keep the original pictures with this sheet. Each edit gets its own conversions, shared
 * across its layouts and dropped after the last one.
 */
export function sheetPreview(
  library: Tools,
  read: DrawingRead,
  options: Omit<ReadSvgOptions, "layout" | "view">,
  names: readonly string[],
): SheetPreview | undefined {
  const name = names[0];

  if (name === undefined || names.length !== 1) return undefined;
  const given = options.xrefs?.[name];

  if (!given) return undefined;
  const key = library.layerKey(name);

  if (!read.xrefs.some((x) => library.layerKey(x.name) === key)) return undefined;

  for (const ref of Object.values(options.xrefs ?? {})) {
    const other = "read" in ref ? ref.read : ref;

    if (other.xrefs.some((x) => library.layerKey(x.name) === key)) return undefined;
  }

  const places = (e: ReadEntity) => e.kind === "insert" && library.layerKey(e.block) === key;

  if (read.blocks.some((b) => b.entities?.some(places))) return undefined;

  // The paper and the other models have already been drawn. Keep just the inserts,
  // the viewports and their clip outlines when drawing the changes.
  let usable = true;
  let placed = false;

  const keep = (e: ReadEntity) => {
    if (e.kind !== "insert" || !places(e)) return false;

    placed = true;

    if (!e.handle || e.array || e.block !== name) usable = false;

    return true;
  };

  const host = {
    ...read,
    blocks: [],
    model: { ...read.model, entities: read.model.entities?.filter(keep) ?? [] },
    layouts: read.layouts.map((l) => {
      const clips = new Set(l.viewports.map((v) => v.clipBy).filter(Boolean));

      return {
        ...l,
        entities: (l.entities ?? []).filter((e) => keep(e) || (e.handle && clips.has(e.handle))),
      };
    }),
  };

  if (!usable || !placed) return undefined;
  const kept = new Map<string, ReadPicture>();

  const combine = (
    before: ReadPicture,
    part: ReadPicture | undefined,
    { moved, erased }: Changes,
  ) => {
    // A placement entering a window for the first time has no run to put it in.
    // A changed entity entering a run might belong behind an entity already there.
    const original = placements(before, name);
    const again = part ? placements(part, name) : new Map<string, PictureRun>();

    for (const [at, run] of again) {
      const held = original.get(at);

      if (!held) return undefined;

      if (moved.size) {
        const handles = new Set(held.fragments.map((f) => f.handle));

        for (const f of run.fragments)
          if (f.handle && moved.has(f.handle) && !handles.has(f.handle)) return undefined;
      }
    }

    // Taking the last visible entity out can take the insert and the viewport's
    // clip out too. Replacing the contents alone would keep both empty wrappers.
    for (const [at, held] of original) {
      if (again.get(at)?.fragments.length || !held.fragments.length) continue;

      if (held.fragments.every((f) => f.handle && (erased.has(f.handle) || moved.has(f.handle))))
        return undefined;
    }

    return library.editedPicture(before, {
      xref: name,
      erased,
      changed: moved,
      ...(part && { drawn: part }),
    });
  };

  return (filePictures, change) => {
    let original: ReturnType<FilePictures> | undefined;
    let changes: ReturnType<FilePictures> | undefined;

    return (layout) => {
      try {
        let before = kept.get(layout);

        if (!before) {
          before = (original ??= filePictures(read, options))(layout);
          kept.set(layout, before);
        }

        if (!change) return before.svg;

        if (Object.hasOwn(before.notes.approximate, SPENT_FIELD)) return undefined;

        const { moved, erased, drawn, added } = change;

        if (!moved.size && !erased.size && !added.size) return before.svg;

        if (!drawn.model.entities?.length) return combine(before, undefined, change);

        changes ??= filePictures(host, {
          ...options,
          xrefs: { [name]: "read" in given ? { ...given, read: drawn } : drawn },
        });

        return combine(before, changes(layout), change);
      } catch (error) {
        // An erasure can bring a sheet that exceeded a drawing limit back under it.
        // Let a full draw of the edited sheet decide whether to report a problem.
        if (error instanceof RangeError) return undefined;
        throw error;
      }
    };
  };
}
