// The refusals of a change of an entity, a layer's change and a viewport's that the read can
// tell, beside those `handleProblem` gives every statement that names a handle.
import { isString } from "../guards.ts";
import { layerKey } from "../layers.ts";
import { parseParagraphIn } from "../paragraph-codes.ts";
import { layoutMtext } from "../read/mtext.ts";
import type { DrawingRead, ReadEntity, ReadMtext, ReadViewport } from "../read/model.ts";
import { changedEntity, changedViewport, layerNamed, linetypeNamed } from "./changed.ts";
import { fileFonts, namedIn } from "./file-fonts.ts";
import type { EditRule } from "./lint.ts";
import { canonicalHandle, type EditStatement, type EntityChanges } from "./model.ts";
import { notePlacement } from "./note-change.ts";
import type { ReadIndex } from "./reach.ts";
import {
  breaksColumn,
  heldProperties,
  MOST_STORED_TEXT,
  storedLength,
  storedStartProblem,
  styleOf,
  type LineText,
} from "./text-change.ts";
import { PARAGRAPH_COLUMNS_MOST } from "../rules.ts";

export interface ChangeProblem {
  readonly rule: EditRule;
  readonly severity: "error" | "warning";
  readonly message: string;
  readonly handle?: string;
}

const error = (rule: EditRule, message: string, handle?: string): ChangeProblem => ({
  rule,
  severity: "error",
  message,
  ...(handle !== undefined && { handle }),
});

/**
 * Why paragraph text of columns cannot be changed so, or undefined when it can: `before` is the
 * text before the change and `after` after it. Two or more columns take no width. One dynamic column of a height of its own takes no change that would flow its
 * text into a second, and none whose text holds a column break, `\N`, but a replacement of its
 * text alone in columns the file gives one height.
 */
function columnsProblem(
  before: ReadMtext,
  after: ReadMtext,
  given: Pick<EntityChanges, "text" | "width" | "height">,
  read: DrawingRead,
): string | undefined {
  const e = after;
  const width = after.width;
  const c = e.columns;

  if (c === undefined) return undefined;

  if ((c.count ?? 1) > 1 || (c.heights?.length ?? 0) > 1)
    return given.width !== undefined
      ? "it is paragraph text of two or more columns, which hold their own widths, so it takes no width"
      : undefined;

  // A dynamic column of a height of its own, given once or as its one height.
  const tall = c.height ?? c.heights?.[0];

  if (c.count !== undefined || tall === undefined || !(tall > 0)) return undefined;
  const style = styleOf(read.textStyles, e.style);

  if (breaksColumn(after.value)) {
    const replaced =
      given.text !== undefined &&
      !isString(given.text) &&
      given.width === undefined &&
      given.height === undefined;

    if (!replaced || c.height === undefined)
      return "its text after the change holds a column break, \\N, which starts a second column";

    // The file holds how many columns the text takes, and the copy keeps that count as stored, so a
    // replacement may not flow the text into more columns than it took before. One that takes
    // fewer leaves the stored count above the columns the text fills.
    const was = layoutMtext(before, style).columns.length;
    const now = layoutMtext(after, style).columns.length;

    if (was >= PARAGRAPH_COLUMNS_MOST || now >= PARAGRAPH_COLUMNS_MOST)
      return `its text takes ${PARAGRAPH_COLUMNS_MOST} columns, the most the layout lays out, so its columns cannot be judged`;

    return now > was
      ? `its text after the change takes ${now} columns, each ${tall} high, where it took ${was}`
      : undefined;
  }

  // A dynamic column of a height of its own flows into a second when the text grows past it.
  const { columns: _, ...one } = e;
  const layout = layoutMtext({ ...one, width }, style);
  const [, bottom, , top] = layout.frame;

  return top - bottom > tall * (1 + 1e-9)
    ? `its text after the change runs past its column's height, ${tall}, into a second column`
    : undefined;
}

/** The handles of the texts the read's fields show, made once for each read. */
export function fieldTexts(read: DrawingRead): ReadonlySet<string> {
  let held = fieldTextsOf.get(read);

  if (held === undefined) {
    held = new Set(
      read.fields.flatMap((f) =>
        f.text.handle === undefined ? [] : [canonicalHandle(f.text.handle)],
      ),
    );
    fieldTextsOf.set(read, held);
  }

  return held;
}

const fieldTextsOf = new WeakMap<DrawingRead, ReadonlySet<string>>();

/**
 * The problems of a change of the entity `e`, which `handleProblem` found nothing wrong with, in a
 * file of `format`.
 */
export function entityChangeProblems(
  read: DrawingRead,
  e: ReadEntity,
  statement: Extract<EditStatement, { kind: "change" }>,
  format?: "dxf" | "dwg",
): ChangeProblem[] {
  const out: ChangeProblem[] = [];
  const c = statement.changes;
  const h = canonicalHandle(statement.handle);

  if (c.layer !== undefined && layerNamed(read, c.layer) === undefined)
    out.push(
      error(
        "edit-change",
        `The file holds no layer ${JSON.stringify(c.layer)}: an edit adds no layer yet`,
        h,
      ),
    );

  if (c.linetype !== undefined && linetypeNamed(read, c.linetype) === undefined)
    out.push(
      error(
        "edit-change",
        `The file holds no linetype ${JSON.stringify(c.linetype)}: an edit adds no linetype yet`,
        h,
      ),
    );

  // A host keeps an xref's layer only while VISRETAIN is 1, and the xref's file owns it.
  if (c.layer !== undefined && layerNamed(read, c.layer)?.xref === true)
    out.push(
      error(
        "edit-change",
        `${JSON.stringify(c.layer)} is a layer of an xref: an entity of the host goes on a layer of its own`,
        h,
      ),
    );

  const shows = (handle: string | undefined): boolean =>
    handle !== undefined && fieldTexts(read).has(canonicalHandle(handle));

  for (const [tag, t] of Object.entries(c.attributes ?? {}))
    if (!isString(t) && e.kind === "insert")
      for (const a of e.attributes ?? [])
        if (a.tag.toUpperCase() === tag.toUpperCase() && shows(a.handle))
          out.push(
            error(
              "edit-change",
              `The attribute ${JSON.stringify(tag)} of ${h} shows a field, which writes its own value back over a part of it: give it a whole value`,
              h,
            ),
          );

  if (
    c.text !== undefined &&
    !isString(c.text) &&
    (shows(h) || (e.kind === "mtext" && e.fieldText !== undefined))
  )
    out.push(
      error(
        "edit-change",
        `${h} shows a field, which writes its own value back over a part of it: give it a whole value, which takes the field out`,
        h,
      ),
    );

  if (c.height !== undefined && e.kind === "text" && e.align === "aligned")
    out.push(error("edit-change", `${h} is an aligned text, whose height its two points set`, h));

  const made = changedEntity(e, c, read);

  const note =
    e.kind === "multileader" &&
    (c.text !== undefined || c.height !== undefined || c.width !== undefined);

  if ("problem" in made)
    out.push(error(note ? "edit-multileader" : "edit-change", `${h}: ${made.problem}`, h));
  else if (note && e.kind === "multileader" && made.kind === "multileader") {
    const place = notePlacement(e, made, read);

    if (isString(place))
      out.push({
        rule: "edit-multileader",
        severity: "warning",
        message: `${h}: the copy keeps the place the file stores for its note, which the leading CAD app does not work out again until the note is edited there: ${place}`,
        handle: h,
      });
  } else if (
    made.kind === "mtext" &&
    (c.width !== undefined || c.text !== undefined || c.height !== undefined)
  ) {
    const why = e.kind === "mtext" ? columnsProblem(e, made, c, read) : undefined;

    if (why !== undefined) out.push(error("edit-change", `${h} cannot be changed so: ${why}`, h));
  }

  // A DWG stores what a DXF leaves to the program that reads it.
  if (format === "dwg" && !("problem" in made) && out.every((p) => p.severity !== "error"))
    out.push(...dwgProblems(e, made, c, h, read));

  if (!("problem" in made)) {
    const warning = fontWarning(e, c, read);

    if (warning !== undefined)
      out.push({ rule: "edit-font", severity: "warning", message: `${h}: ${warning}`, handle: h });
    const kept = propertiesWarning(e, c);

    if (kept !== undefined)
      out.push({
        rule: "edit-paragraph-code",
        severity: "warning",
        message: `${h}: ${kept}`,
        handle: h,
      });
  }

  return out;
}

/**
 * The refusals of a change of an entity of a DWG that a DXF takes, from `made`, the entity after
 * it: a single-line text, or an insert's attribute, whose value or height changes and whose start
 * or size the copy would store where tsdraft does not work it out, as `storedStartProblem` says;
 * and a value the copy stores that a DWG holds no room for, past `MOST_STORED_TEXT` characters as
 * it stores them: a changed single-line value or note, and every paragraph value the edit gives,
 * changed or not, which the copy stores again.
 */
function dwgProblems(
  e: ReadEntity,
  made: ReadEntity,
  c: EntityChanges,
  h: string,
  read: DrawingRead,
): ChangeProblem[] {
  const out: ChangeProblem[] = [];

  const long = (what: string, value: string): void => {
    const length = storedLength(value);

    if (length > MOST_STORED_TEXT)
      out.push(
        error(
          "edit-change",
          `${what}: its new text takes ${length} characters in a DWG, which holds at most ${MOST_STORED_TEXT}`,
          h,
        ),
      );
  };

  const line = (what: string, attribute: boolean, before: LineText, after: LineText): void => {
    if (after.value !== before.value) long(what, after.value);

    if (after.value === before.value && after.height === before.height) return;
    const why = storedStartProblem(what, attribute, before, after, read.textStyles);

    if (why !== undefined) out.push(error("edit-change", why, h));
  };

  if (e.kind === "text" && made.kind === "text") line(h, false, e, made);
  else if (e.kind === "mtext" && made.kind === "mtext" && c.text !== undefined) long(h, made.value);
  else if (e.kind === "multileader" && made.kind === "multileader" && made.text !== e.text)
    long(h, made.text);
  else if (e.kind === "insert" && made.kind === "insert") {
    const given = new Set(Object.keys(c.attributes ?? {}).map((tag) => tag.toUpperCase()));

    (e.attributes ?? []).forEach((before, k) => {
      const after = made.attributes?.[k];
      const what = attributeNamed(before.tag, h);

      if (after === undefined) return;

      if (before.paragraph === undefined) line(what, true, before, after);
      else if (given.has(before.tag.toUpperCase())) long(what, after.value);
    });
  }

  return out;
}

/** How a message names an insert's attribute, by its tag and the insert's handle. */
export const attributeNamed = (tag: string, handle: string): string =>
  `The attribute ${JSON.stringify(tag)} of ${handle}`;

/** The problems of a layer's change. */
export function layerChangeProblems(
  read: DrawingRead,
  statement: Extract<EditStatement, { kind: "layer" }>,
): ChangeProblem[] {
  const out: ChangeProblem[] = [];
  const layer = layerNamed(read, statement.name);
  const c = statement.changes;

  if (layer === undefined) {
    out.push(
      error(
        "edit-layer",
        `The file holds no layer ${JSON.stringify(statement.name)}${statement.name.includes("|") ? ": a host keeps a record of an xref's layer only while its VISRETAIN is 1, and its DWG holds none otherwise" : ""}`,
      ),
    );

    return out;
  }

  if (c.linetype !== undefined && linetypeNamed(read, c.linetype) === undefined)
    out.push(
      error(
        "edit-layer",
        `The file holds no linetype ${JSON.stringify(c.linetype)}: an edit adds no linetype yet`,
      ),
    );

  const current = read.header.clayer ?? "0";

  if (c.frozen === true && layerKey(layer.name) === layerKey(current))
    out.push(error("edit-layer", `${layer.name} is the current layer, which is never frozen`));

  if (c.linetype !== undefined && /^by(layer|block)$/i.test(c.linetype))
    out.push(
      error("edit-layer", "A layer's linetype is one of the file's, not ByLayer or ByBlock"),
    );

  return out;
}

/** The four corners of what a viewport shows of model space. */
function viewCorners(v: ReadViewport): (readonly [number, number])[] {
  const ratio = v.ratio > 0 ? v.ratio : 1;
  const [w, h] = [v.width / ratio / 2, v.viewHeight / 2];
  const turn = (-v.twist * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];

  return [
    [-w, -h],
    [w, -h],
    [w, h],
    [-w, h],
  ].map(
    ([x, y]) =>
      [v.viewCenter[0] + x! * cos - y! * sin, v.viewCenter[1] + x! * sin + y! * cos] as const,
  );
}

/** The box of points, `[left, bottom, right, top]`. */
const boxOf = (points: readonly (readonly [number, number])[]) =>
  [
    Math.min(...points.map((p) => p[0])),
    Math.min(...points.map((p) => p[1])),
    Math.max(...points.map((p) => p[0])),
    Math.max(...points.map((p) => p[1])),
  ] as const;

/** The problems of a viewport's change. */
export function viewportChangeProblems(
  read: DrawingRead,
  index: ReadIndex,
  statement: Extract<EditStatement, { kind: "viewport" }>,
  missing: string,
): ChangeProblem[] {
  const h = canonicalHandle(statement.handle);
  const at = index.byHandle.get(h);

  if (at === undefined)
    return [
      error(
        "edit-missing",
        `The edit changes the viewport ${h}, which the file does not hold${missing}`,
        h,
      ),
    ];

  if (at.kind !== "viewport") return [error("edit-viewport", `${h} is not a viewport`, h)];
  const out: ChangeProblem[] = [];
  const c = statement.changes;

  for (const name of [...(c.freeze ?? []), ...(c.thaw ?? [])])
    if (layerNamed(read, name) === undefined)
      out.push(
        error(
          "edit-viewport",
          `The file holds no layer ${JSON.stringify(name)} to freeze or thaw in ${h}`,
          h,
        ),
      );

  const frame = c.corner !== undefined || c.width !== undefined || c.height !== undefined;

  if (frame && at.viewport.clipBy !== undefined)
    out.push(
      error(
        "edit-viewport",
        `${h} is clipped by ${at.viewport.clipBy}, whose outline would not change with the frame, so its frame is not resized or moved`,
        h,
      ),
    );

  if (frame && !(at.viewport.height > 0 && at.viewport.ratio > 0))
    out.push(
      error(
        "edit-viewport",
        `${h}'s frame or view has no height, so it has no scale to keep, and its frame is not resized or moved`,
        h,
      ),
    );

  if (
    at.viewport.turnedView &&
    (c.center !== undefined || c.ratio !== undefined || c.twist !== undefined)
  )
    out.push(
      error(
        "edit-viewport",
        `${h} looks along another direction than straight down, so it is not re-aimed`,
        h,
      ),
    );

  if (
    read.only !== undefined &&
    (frame || c.center !== undefined || c.ratio !== undefined || c.twist !== undefined)
  ) {
    // What the viewport shows after lies inside one area of the read or one window of a layout
    // it keeps, or the preview and the checks would miss what it shows.
    const v = changedViewport(at.viewport, c, read);
    const corners = viewCorners(v);
    const only = read.only;

    const inside = (box: readonly [number, number, number, number]): boolean =>
      corners.every(([x, y]) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]);

    const areas = (only.areas ?? []).map(
      ([p, q]) =>
        [
          Math.min(p[0], q[0]),
          Math.min(p[1], q[1]),
          Math.max(p[0], q[0]),
          Math.max(p[1], q[1]),
        ] as const,
    );

    const kept = new Set((only.layouts ?? []).map((n) => n.toUpperCase()));

    const windows = read.layouts
      .filter((l) => kept.has(l.name.toUpperCase()))
      .flatMap((l) =>
        l.viewports.filter((w) => w.on && w.twist % 360 === 0).map((w) => boxOf(viewCorners(w))),
      );

    const shown = [...areas, ...windows].some(inside);

    if (!shown)
      out.push(
        error(
          "edit-viewport",
          `${h} would show model space the edit's read leaves out: name the new view's area in the edit's only`,
          h,
        ),
      );
  }

  return out;
}

/** The whole values of paragraph text a change gives, each with the value it replaces. */
function wholeValues(
  e: ReadEntity,
  c: EntityChanges,
): { readonly stored: string; readonly value: string }[] {
  if (isString(c.text) && e.kind === "mtext") return [{ stored: e.value, value: c.text }];

  if (isString(c.text) && e.kind === "multileader") return [{ stored: e.text, value: c.text }];

  if (e.kind !== "insert") return [];

  return Object.entries(c.attributes ?? {}).flatMap(([tag, t]) => {
    const a = e.attributes?.find(
      (b) => b.paragraph !== undefined && b.tag.toUpperCase() === tag.toUpperCase(),
    );

    return isString(t) && a !== undefined ? [{ stored: a.value, value: t }] : [];
  });
}

/** The most `\p` codes an `edit-paragraph-code` warning names; it counts the rest. */
const CODES_NAMED = 4;

/**
 * What the `edit-paragraph-code` warning of a change says: the `\p` codes its whole values keep
 * as the text holds them, which tsdraft does not lay out. Undefined for a change that keeps none.
 */
function propertiesWarning(e: ReadEntity, c: EntityChanges): string | undefined {
  const codes = new Set<string>();

  for (const { stored, value } of wholeValues(e, c))
    for (const code of parseParagraphIn(value, undefined, heldProperties(stored)).fileProperties)
      codes.add(code);

  if (codes.size === 0) return undefined;

  const listed = [...codes]
    .slice(0, CODES_NAMED)
    .map((code) => JSON.stringify(`\\p${code.slice(0, 64)};`));

  const more = codes.size - listed.length;

  return `the new value keeps ${listed.join(", ")}${more > 0 ? ` and ${more} more` : ""} as the text holds it, which tsdraft does not lay out in full, so the pictures approximate the paragraph`;
}

/** The most fonts an `edit-font` warning names; it counts the rest. */
const FONTS_NAMED = 4;

/**
 * What the `edit-font` warning of a change says: the fonts its whole values of paragraph text keep,
 * in codes the file holds, that `FONTS` does not hold, and each font that stands in for one in the
 * pictures. Undefined for a change whose values keep none.
 */
function fontWarning(e: ReadEntity, c: EntityChanges, read: DrawingRead): string | undefined {
  const values = wholeValues(e, c).map((w) => w.value);

  if (values.length === 0) return undefined;
  const fonts = namedIn(fileFonts(read));
  // Each font and the font of `FONTS` that stands in for it, once; a name is a few hundred
  // characters at most, as a code the file holds is.
  const drawn = new Map<string, string>();

  for (const value of values)
    for (const use of parseParagraphIn(value, fonts).fileFonts) {
      const font = use.drawn ?? "the text's own font when that is an SHX font, else simplex.shx";
      drawn.set(
        `${use.letter}${use.name}\u0000${font}`,
        `${JSON.stringify(use.name)} (\\${use.letter}) in ${font}`,
      );
    }

  if (drawn.size === 0) return undefined;
  const listed = [...drawn.values()].slice(0, FONTS_NAMED);

  const more = drawn.size - listed.length;

  return `the new value keeps font codes the file holds whose fonts FONTS does not hold, so the copy keeps them as written and the pictures draw and measure ${listed.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}
