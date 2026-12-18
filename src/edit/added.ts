// What an edit's additions are in the file's read: each added entity as the readers read it, in the
// file's handles and names, with its mark; each definition the file lacks; and the record of the
// edit. Both writers take the marks from here, and `editedRead` the rest.
import type {
  DrawingRead,
  ReadBlock,
  ReadCensus,
  ReadDimensionStyle,
  ReadLeaderStyle,
  ReadTableStyle,
  ReadEntity,
  ReadImageDefinition,
  ReadUnderlayDefinition,
  ReadLayer,
  ReadLinetype,
  ReadMark,
  ReadTextPlacement,
  ReadTextStyle,
} from "../read/model.ts";
import type { Drawing, Point } from "../drawing.ts";
import { drawnDwg, handlesOf } from "../write/dwg/drawn.ts";
import { readDXFNow } from "../read/dxf.ts";
import { layerKey } from "../layers.ts";
import { IMAGE_DICTIONARY } from "../images.ts";
import { UNDERLAY_DICTIONARY } from "../underlays.ts";
import { isKeyed, isString } from "../guards.ts";
import { sha256Text } from "../sha256.ts";
import {
  planAdditions,
  type AdditionsFile,
  type AdditionsPlan,
  type DrawnSpace,
} from "./additions.ts";
import { isStandIn } from "./file-tables.ts";
import { textFontOf } from "../text-font.ts";
import { leaderTargets } from "../picture-marks.ts";
import { placedText } from "./text-change.ts";
import { MARK_FORMAT, markHash } from "./marks.ts";
import { canonicalHandle, EditError, handleNumber, type Edit } from "./model.ts";
import { indexRead } from "./reach.ts";
import { replacement, type Replacement } from "./replaced.ts";

/** One space's additions, as the read of the edited file holds them. */
export interface AddedSpace {
  /** The layout's name, or undefined for model space. */
  readonly layout: string | undefined;
  readonly entities: readonly ReadEntity[];
  readonly census: ReadCensus;
}

export interface Added {
  readonly plan: AdditionsPlan;
  /** What the edit makes of an earlier edit's additions of its name. */
  readonly replaced: Replacement;
  readonly spaces: readonly AddedSpace[];
  /** The mark of each record the additions write that carries one, by its handle. */
  readonly marks: ReadonlyMap<string, ReadMark>;
  /** The definitions the file lacks, as the read holds them. */
  readonly layers: readonly ReadLayer[];
  readonly linetypes: readonly ReadLinetype[];
  readonly textStyles: readonly ReadTextStyle[];
  readonly dimensionStyles: readonly ReadDimensionStyle[];
  readonly leaderStyles: readonly ReadLeaderStyle[];
  readonly tableStyles: readonly ReadTableStyle[];
  /** New definitions only. A placement can also refer to one already in the file. */
  readonly images?: readonly ReadImageDefinition[];
  readonly underlays?: readonly ReadUnderlayDefinition[];
  readonly blocks: readonly ReadBlock[];
  /** The record of the edit: each marked addition's id and handle, in the order written. */
  readonly record: readonly { readonly id: string; readonly handle: string }[];
}

/** A handle of a space's drawing as the file holds it, or as it was for one the file takes none of. */
const handleIn = (space: DrawnSpace, h: string | undefined): string | undefined =>
  h === undefined ? undefined : (space.handles.get(h.toUpperCase()) ?? h);

/** A read value with its handles and names the file's: what the space's drawing names, mapped. */
function inFile<T>(value: T, space: DrawnSpace, depth = 0): T {
  if (depth > 32 || !isKeyed(value)) return value;

  if (Array.isArray(value)) {
    // SAFETY: the list is mapped item by item, each to a value of its own type.
    return value.map((v) => inFile(v, space, depth + 1)) as T;
  }

  // SAFETY: each field is the same field of the same value, its handle or name the file's.
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => {
      if (isString(v) && (key === "handle" || key === "definition" || key.endsWith("Handle")))
        return [key, handleIn(space, v)];

      if (isString(v) && (key === "style" || key === "textStyle") && standIn(v))
        return [key, "Standard"];

      if (isString(v) && (key === "block" || key === "name"))
        return [key, space.names.get(layerKey(v)) ?? v];

      return [key, inFile(v, space, depth + 1)];
    }),
  ) as T;
}

/**
 * A justified text, or an insert's attribute, as the copy stores it: where it starts, worked out
 * from the widths of its font, as a writer of another format works it out, in both formats.
 */
function started(e: ReadEntity, fonts: ReadonlyMap<string, ReadTextStyle>): ReadEntity {
  const start = <T extends ReadTextPlacement>(t: T): T =>
    t.startFrom === "widths" ? { ...t, startFrom: "file", stored: t.at } : t;

  if (e.kind === "text") {
    // The temporary drawing uses a stand-in for a style that only the source defines.
    // Resolve its baseline in the real style before the writers mark the addition.
    const style = fonts.get(layerKey(e.style));

    if (style && e.alignAt !== undefined) {
      const placed = placedText(e, e.value, e.height, [style]);

      if (placed) return { ...e, at: placed.stored, stored: placed.stored, startFrom: "file" };
    }

    return start(e);
  }

  if (e.kind === "insert" && e.attributes !== undefined)
    return { ...e, attributes: e.attributes.map((a) => start(a)) };

  return e;
}

/** The start each justified text and attribute of the additions takes, by its handle. */
export function startsOf(added: Added): Map<string, Point> {
  const out = new Map<string, Point>();

  for (const space of added.spaces)
    for (const e of space.entities) {
      if (e.kind === "text" && e.handle !== undefined && e.alignAt !== undefined)
        out.set(e.handle, e.at);

      if (e.kind === "insert")
        for (const a of e.attributes ?? [])
          if (a.handle !== undefined && a.alignAt !== undefined) out.set(a.handle, a.at);
    }

  return out;
}

const standIn = isStandIn;

/** A census of a space's additions in the file's terms. */
const censusIn = (census: ReadCensus, space: DrawnSpace): ReadCensus => inFile(census, space);

/** The hash of a table record or a block as the read holds it, less its handle. */
const recordHash = (record: {
  readonly handle?: string | undefined;
  readonly name: string;
}): string => {
  const { handle: _, ...rest } = record;

  return sha256Text(JSON.stringify(rest)).slice(0, 32);
};

/** An edit's additions in the file's read, by the plan both writers follow. */
export function addedOf(read: DrawingRead, edit: Edit, file: AdditionsFile): Added {
  const replaced = replacement(read, edit);
  const plan = planAdditions(read, edit, file, replaced.reuse);

  const fonts = new Map(
    read.textStyles.filter((s) => textFontOf(s)).map((s) => [layerKey(s.name), s]),
  );

  const marks = new Map<string, ReadMark>();
  const record: { id: string; handle: string }[] = [];
  const taken = new Set(plan.transplants.map((t) => t.handle));
  const layers: ReadLayer[] = [];
  const linetypes: ReadLinetype[] = [];
  const textStyles: ReadTextStyle[] = [];
  const dimensionStyles: ReadDimensionStyle[] = [];
  const leaderStyles: ReadLeaderStyle[] = [];
  const listed = new Set<string>();
  const tableStyles: ReadTableStyle[] = [];
  const images: ReadImageDefinition[] = [];
  const underlays: ReadUnderlayDefinition[] = [];
  const blocks: ReadBlock[] = [];
  const spaces: AddedSpace[] = [];

  const mark = (handle: string, id: string, hash: string): ReadMark => {
    const m: ReadMark = { format: MARK_FORMAT, name: edit.name, id, handle, hash };
    marks.set(handle, m);
    record.push({ id, handle });

    return m;
  };

  plan.spaces.forEach((space) => {
    const w = readDXFNow(space.text, { geometry: true });
    const entities: ReadEntity[] = [];

    for (const e of w.model.entities ?? []) {
      const own = started(inFile(e, space), fonts);
      const handle = own.handle;
      const marked = handle === undefined ? undefined : plan.marked.get(handle);

      const entity =
        marked === undefined || handle === undefined
          ? own
          : { ...own, mark: mark(handle, marked.id, markHash(own)) };

      if (entity.kind === "multileader" && marked?.target !== undefined)
        leaderTargets.set(entity, marked.target);
      entities.push(entity);
    }

    // A census lists a justified text where it starts, as the copy stores it.
    const at = new Map(
      entities.flatMap((e) =>
        e.kind === "text" && e.handle !== undefined ? [[e.handle, e.at]] : [],
      ),
    );

    const census = censusIn(w.model.census, space);
    spaces.push({
      layout: space.layout,
      entities,
      census: {
        ...census,
        texts: census.texts.map((t) => {
          const start = t.handle === undefined ? undefined : at.get(t.handle);

          return start === undefined ? t : { ...t, at: start };
        }),
      },
    });

    const isNew = (h: string | undefined): h is string => {
      const own = handleIn(space, h);

      return own !== undefined && taken.has(own) && !marks.has(own);
    };

    const definition = <T extends { readonly handle?: string | undefined; readonly name: string }>(
      list: readonly T[],
      table: string,
      into: T[],
      marked = true,
    ): void => {
      for (const item of list)
        if (isNew(item.handle)) {
          const own = inFile(item, space);

          // A definition two spaces need is the first's.
          if (listed.has(own.handle!)) continue;
          listed.add(own.handle!);

          // A table record is marked; an object, such as a style a dictionary names, is listed.
          if (marked) mark(own.handle!, `@${table}/${own.name}`, recordHash(own));

          const name = space.fileNames?.get(item.handle);
          into.push(name === undefined ? own : { ...own, name });
        }
    };

    definition(w.layers, "layers", layers);
    definition(w.linetypes, "linetypes", linetypes);
    definition(w.textStyles, "textStyles", textStyles);
    definition(w.dimensionStyles, "dimensionStyles", dimensionStyles);
    definition(w.leaderStyles ?? [], "leaderStyles", leaderStyles, false);
    definition(w.tableStyles, "tableStyles", tableStyles, false);
    definition(w.images, "images", images, false);
    definition(w.underlays, "underlays", underlays, false);

    for (const b of w.blocks)
      if (isNew(b.handle)) {
        const own = inFile(b, space);

        // A block the additions define is marked; an anonymous one is a picture of one of them.
        if (!own.anonymous)
          mark(own.handle!, `@blocks/${own.name}`, recordHash({ name: own.name }));
        blocks.push(own);
      }
  });

  return {
    plan,
    replaced,
    spaces,
    marks,
    layers,
    linetypes,
    textStyles,
    dimensionStyles,
    leaderStyles,
    tableStyles,
    ...(images.length > 0 && { images }),
    ...(underlays.length > 0 && { underlays }),
    blocks,
    record,
  };
}

/** A handle the read shows at or above the file's seed, or undefined. */
function handleAtSeed(read: DrawingRead, seed: bigint): string | undefined {
  const index = indexRead(read);

  const lists = [
    index.byHandle.keys(),
    index.blocksByHandle.keys(),
    ...[
      read.layers,
      read.linetypes,
      read.textStyles,
      read.dimensionStyles,
      read.leaderStyles ?? [],
      read.tableStyles,
      read.images,
      read.underlays,
      read.xrefs,
      read.layouts.flatMap((l) => l.viewports),
    ].map((list) => list.flatMap((x) => (x.handle === undefined ? [] : [x.handle]))),
  ];

  for (const list of lists)
    for (const h of list) {
      const n = handleNumber(h);

      if (n !== undefined && n >= seed) return canonicalHandle(h);
    }

  return undefined;
}

/**
 * What the read tells of the file the additions go into: its seed, the names its tables hold, and
 * its layouts. A record the read does not list, such as an application's, is taken to be absent;
 * the plan gives such records their handles last, so none of the handles the read shows moves. A
 * DWG's plan takes what `toDWG` writes of the additions, as the DWG editor's does.
 */
export function readAdditionsFile(read: DrawingRead): AdditionsFile {
  const dwg = read.fileFormat === "dwg";
  const records = new Map<string, string>();

  const put = (table: string, name: string, handle: string | undefined): void => {
    records.set(`${table}:${layerKey(name)}`, handle ?? "?");
  };

  for (const l of read.layers) put("LAYER", l.name, l.handle);

  for (const name of ["ByLayer", "ByBlock", "Continuous"]) put("LTYPE", name, undefined);

  for (const l of read.linetypes) put("LTYPE", l.name, l.handle);
  put("STYLE", "Standard", undefined);

  for (const s of read.textStyles) put("STYLE", s.name, s.handle);

  // A DWG `toDWG` wrote with no dimension style holds no `Standard` one, and its read says so.
  if (!dwg) put("DIMSTYLE", "Standard", undefined);

  for (const s of read.dimensionStyles) put("DIMSTYLE", s.name, s.handle);

  for (const b of read.blocks) if (!b.anonymous) put("BLOCK_RECORD", b.name, b.handle);

  for (const x of read.xrefs) put("BLOCK_RECORD", x.name, x.handle);
  put("APPID", "ACAD", undefined);
  put("VPORT", "*Active", undefined);

  for (const name of [
    "LAYER",
    "LTYPE",
    "STYLE",
    "DIMSTYLE",
    "APPID",
    "BLOCK_RECORD",
    "VPORT",
    "VIEW",
    "UCS",
  ])
    records.set(`${name}:`, "?");

  const seed = read.header.handseed === undefined ? undefined : handleNumber(read.header.handseed);

  // `lintEdit` refuses additions to a file with no seed, as it tells of no free handle.
  if (seed === undefined || seed === 0n)
    throw new EditError("The file states no $HANDSEED, which an addition's handle is counted from");
  const taken = handleAtSeed(read, seed);

  if (taken !== undefined)
    throw new EditError(
      `The file's $HANDSEED, ${read.header.handseed}, is not above its handle ${taken}, so an addition's handle could be one the file holds`,
    );

  return {
    handseed: seed,
    record: (table, name) => records.get(`${table}:${name}`),
    space: (layout) =>
      layout === undefined
        ? "?"
        : read.layouts.some((l) => layerKey(l.name) === layerKey(layout))
          ? "?"
          : undefined,
    // The dictionaries of styles and file references the read lists by name and handle.
    root: "?ROOT",
    entries: (dictionary) => {
      // A file whose read lists none of a kind holds no dictionary of them, as far as it tells.
      if (dictionary === "?ROOT")
        return new Map([
          ...((read.leaderStyles ?? []).length > 0
            ? [["ACAD_MLEADERSTYLE", "?MLEADERSTYLE"] as const]
            : []),
          ...(read.tableStyles.length > 0 ? [["ACAD_TABLESTYLE", "?TABLESTYLE"] as const] : []),
          ...(read.images.length > 0 ? [[IMAGE_DICTIONARY, "?IMAGEDEF"] as const] : []),
          ...(read.underlays.length > 0 ? [[UNDERLAY_DICTIONARY, "?PDFDEFINITION"] as const] : []),
        ]);

      const lists = new Map<string, readonly { name: string; handle?: string | undefined }[]>([
        ["?MLEADERSTYLE", read.leaderStyles ?? []],
        ["?TABLESTYLE", read.tableStyles],
        ["?IMAGEDEF", read.images],
        ["?PDFDEFINITION", read.underlays],
      ]);

      const list = lists.get(dictionary);

      return list && new Map(list.map((x) => [x.name, x.handle ?? "?"]));
    },
    classes: new Set(),
    ...(dwg && { writes: (drawing: Drawing) => handlesOf(drawnDwg(drawing)) }),
  };
}
