// A mirror as the leading CAD app's MIRROR makes one with MIRRTEXT 0: what it makes of each kind
// the read model holds, the readable text it keeps, and what it refuses. Both writers place a text by `mirroredText`, in its own coordinates, so they agree
// with `editedRead`.
import type { Point } from "../drawing.ts";
import { nearestFont } from "../fonts.ts";
import { layerKey } from "../layers.ts";
import { drawnValue, fontMetrics, layoutText, tableIndex } from "../measure.ts";
import {
  canonicalHandle,
  type DrawingRead,
  type ReadAttribute,
  type ReadEntity,
  type ReadEntityBase,
  type ReadTextPlacement,
  type ReadTextStyle,
} from "../read/model.ts";
import { degrees360 } from "./moved.ts";
import { turn, type Applied, type Ink } from "./transform.ts";

/** The kinds a mirror is made of. */
export const MIRRORED: ReadonlySet<ReadEntity["kind"]> = new Set([
  "line",
  "polyline",
  "circle",
  "arc",
  "ellipse",
  "spline",
  "point",
  "text",
  "mtext",
  "insert",
  "solid",
]);

/** The codes a single-line text's justification is written with, groups 72 and 73. */
const ALIGN = { center: 1, right: 2, aligned: 3, middle: 4, fit: 5 } as const;
const VALIGN = { bottom: 1, middle: 2, top: 3 } as const;

/**
 * Where a text's ink lies, from its value and its style, as `Ink` says: along it, from where the
 * first character's ink starts to where the last one's ends, which an SHX font's layout gives and
 * a TrueType font's each character's left and right of its ink; up it, from the lowest bottom of a
 * character's ink below the baseline to the highest top above a capital's.
 */
export function textInk(
  value: string,
  height: number,
  widthFactor: number,
  font: string | undefined,
): Omit<Ink, "start"> {
  const nearest = nearestFont(font ?? "txt.shx");
  const shx = nearest.font.endsWith(".shx");
  const layout = layoutText({ value, height, font: nearest.font, widthFactor });
  const { metrics } = fontMetrics(nearest.font);
  const along = height * widthFactor;
  let bottom = 0;
  let top = 0;
  let advances = 0;
  let first: number | undefined;
  let last: number | undefined;
  let odd = false;

  for (const character of drawnValue(value)) {
    let index = tableIndex(character.codePointAt(0)!);

    if (index < 0) {
      odd = true;
      index = tableIndex("?".charCodeAt(0));
    }

    if (last !== undefined) advances += metrics.advances[last]!;
    first ??= index;
    last = index;
    bottom = Math.min(bottom, metrics.bottoms[index]!);
    top = Math.max(top, metrics.tops[index]!);
  }

  // A TrueType character's left is its ink's left where that is past its point, and its head
  // where it starts before it.
  const from =
    shx || first === undefined
      ? layout.start
      : (metrics.lefts[first]! + metrics.heads[first]!) * along;

  const to = shx || last === undefined ? layout.end : (advances + metrics.rights[last]!) * along;

  const exact = nearest.exact && !layout.approximate && !odd;

  return {
    along: [from, to],
    up: [bottom * height, top * height],
    exactAlong: exact,
    // A TrueType font's table holds a character's bottom no higher than the baseline and its top
    // no lower than a capital's, and one ink the leading CAD app finds below the baseline at 0.
    exactUp: exact && shx,
  };
}

const inks = new WeakMap<DrawingRead, (handle: string | undefined) => Ink | undefined>();

/** The ink of each single-line text and attribute of a read, by its handle. */
export function inkOf(read: DrawingRead): (handle: string | undefined) => Ink | undefined {
  let found = inks.get(read);

  if (found === undefined) inks.set(read, (found = indexInk(read)));

  return found;
}

function indexInk(read: DrawingRead): (handle: string | undefined) => Ink | undefined {
  let placed: Map<string, ReadTextPlacement & { readonly value: string }> | undefined;
  let styles: Map<string, ReadTextStyle> | undefined;
  const found = new Map<string, Ink | undefined>();

  const index = (): Map<string, ReadTextPlacement & { readonly value: string }> => {
    const out = new Map<string, ReadTextPlacement & { readonly value: string }>();

    const add = (e: ReadEntity): void => {
      if (e.kind === "text" && e.handle !== undefined) out.set(canonicalHandle(e.handle), e);

      if (e.kind === "insert")
        for (const a of e.attributes ?? [])
          if (a.handle !== undefined) out.set(canonicalHandle(a.handle), a);
    };

    for (const e of read.model.entities ?? []) add(e);

    for (const l of read.layouts) for (const e of l.entities ?? []) add(e);

    for (const b of read.blocks) for (const e of b.entities) add(e);

    return out;
  };

  return (handle) => {
    if (handle === undefined) return undefined;
    const key = canonicalHandle(handle);

    if (found.has(key)) return found.get(key);
    placed ??= index();
    const t = placed.get(key);
    let ink: Ink | undefined;

    if (t !== undefined) {
      // Built once: a firm's file can hold thousands of styles, and a mirror thousands of texts.
      if (styles === undefined) {
        styles = new Map();

        for (const s of read.textStyles)
          if (!styles.has(layerKey(s.name))) styles.set(layerKey(s.name), s);
      }

      const style = styles.get(layerKey(t.style));

      ink = {
        ...textInk(t.value, t.height, t.widthFactor ?? 1, style?.family ?? style?.font),
        start: t.at,
      };
    }

    found.set(key, ink);

    return ink;
  };
}

/**
 * True when the mirror turns a text at `rotation` degrees about the end of its baseline, so it
 * reads the same way, and false when it turns it over its baseline: when the mirror sends its
 * direction the other way along X, or along Y for a text that runs up or down.
 */
export function reverses(rotation: number, t: Applied): boolean {
  const [x, y] = turn(rotation);
  const [mx, my] = t.direction([x, y]);

  return Math.abs(x) > 1e-9 ? x * mx < 0 : y * my < 0;
}

/** A single-line text in the coordinates it is mirrored in. */
export interface TextToMirror {
  /** Its first point, where it starts to draw, the file's group 10. */
  readonly start: Point;
  /** Its alignment point, group 11, for a justified text. */
  readonly alignAt?: Point;
  /** Degrees counterclockwise. */
  readonly rotation: number;
  /** Groups 72 and 73. */
  readonly align: number;
  readonly valign: number;
  readonly backward: boolean;
  readonly upsideDown: boolean;
  readonly ink: Ink;
}

export interface MirroredText {
  readonly start: Point;
  readonly alignAt?: Point;
  readonly rotation: number;
}

/**
 * A text as the leading CAD app's MIRROR leaves it with MIRRTEXT 0: readable, its ink where the
 * mirror puts the ink, its justification and its flags kept. A text justified right on its
 * baseline, aligned or fitted, which the mirror turns about the end of its baseline, takes its two
 * points the other way round.
 */
export function mirroredText(p: TextToMirror, t: Applied): MirroredText {
  const reversed = reverses(p.rotation, t);
  const rotation = degrees360(t.rotate - p.rotation + (reversed ? 180 : 0));
  const [ux, uy] = turn(p.rotation);
  const [nx, ny] = turn(rotation);
  const a = p.alignAt;

  const rel: Point =
    a === undefined
      ? [0, 0]
      : [
          (a[0] - p.start[0]) * ux + (a[1] - p.start[1]) * uy,
          -(a[0] - p.start[0]) * uy + (a[1] - p.start[1]) * ux,
        ];

  const swapped =
    a !== undefined && (p.align === 3 || p.align === 5 || (p.align === 2 && p.valign === 0));

  const [from, to] = p.ink.along;
  const [low, high] = p.ink.up;
  const m = t.point(p.start);

  const start: Point = reversed
    ? ((along) => [m[0] - along * nx, m[1] - along * ny])(
        swapped ? rel[0] : p.backward ? -(from + to) : from + to,
      )
    : ((up) => [m[0] + up * ny, m[1] - up * nx])(p.upsideDown ? -(low + high) : low + high);

  return {
    start,
    ...(a !== undefined && {
      alignAt: [
        start[0] + rel[0] * nx - rel[1] * ny,
        start[1] + rel[0] * ny + rel[1] * nx,
      ] satisfies Point,
    }),
    rotation,
  };
}

/** Paragraph text's attachment, mirrored: left for right when it reverses, top for bottom else. */
export function mirroredAttachment(attachment: number, reversed: boolean): number {
  if (!(attachment >= 1 && attachment <= 9)) return attachment;
  const row = Math.floor((attachment - 1) / 3);
  const column = (attachment - 1) % 3;

  return reversed ? row * 3 + (2 - column) + 1 : (2 - row) * 3 + column + 1;
}

/** A text of the read, mirrored. */
function placement<T extends ReadTextPlacement & ReadEntityBase>(e: T, t: Applied): T {
  const ink = t.mirror?.ink(e.handle);

  if (ink === undefined) return e;

  const made = mirroredText(
    {
      start: ink.start,
      ...(e.alignAt !== undefined && { alignAt: e.alignAt }),
      rotation: e.rotation,
      align: e.align === undefined ? 0 : ALIGN[e.align],
      valign: e.valign === undefined ? 0 : VALIGN[e.valign],
      backward: e.backward === true,
      upsideDown: e.upsideDown === true,
      ink,
    },
    t,
  );

  return {
    ...e,
    at: made.start,
    stored: made.start,
    startFrom: "file",
    ...(made.alignAt !== undefined && { alignAt: made.alignAt }),
    rotation: made.rotation,
  };
}

const negated = (b: number): number => (b === 0 ? 0 : -b);

/** The entity as the mirror leaves it. `movedEntity` gives one of a kind of `MIRRORED` here. */
export function mirroredEntity(e: ReadEntity, t: Applied): ReadEntity {
  const points = (list: readonly Point[]): Point[] => list.map((p) => t.point(p));

  switch (e.kind) {
    case "line":
      return { ...e, from: t.point(e.from), to: t.point(e.to) };
    case "polyline":
      return {
        ...e,
        points: points(e.points),
        ...(e.bulges !== undefined && { bulges: e.bulges.map(negated) }),
      };
    case "circle":
      return { ...e, center: t.point(e.center) };
    case "arc":
      return {
        ...e,
        center: t.point(e.center),
        start: degrees360(t.degrees(e.end)),
        end: degrees360(t.degrees(e.start)),
      };
    case "ellipse":
      return {
        ...e,
        center: t.point(e.center),
        majorAxis: t.vector(e.majorAxis),
        ...(e.startParameter !== undefined &&
          e.endParameter !== undefined && {
            startParameter: degrees360(-e.endParameter),
            endParameter: degrees360(-e.startParameter),
          }),
      };
    case "spline":
      return {
        ...e,
        controlPoints: points(e.controlPoints),
        ...(e.fitPoints !== undefined && { fitPoints: points(e.fitPoints) }),
        ...(e.startTangent !== undefined && { startTangent: t.direction(e.startTangent) }),
        ...(e.endTangent !== undefined && { endTangent: t.direction(e.endTangent) }),
      };
    case "point": {
      const { rotation, ...rest } = e;
      // The file's group 50 is reflected, and the read holds the figure's turn the other way.
      const turned = degrees360(-t.rotate - (rotation ?? 0));

      return { ...rest, at: t.point(e.at), ...(turned !== 0 && { rotation: turned }) };
    }

    case "solid":
      return { ...e, points: points(e.points) };
    case "text":
      return placement(e, t);
    case "mtext": {
      const reversed = reverses(e.rotation, t);

      return {
        ...e,
        at: t.point(e.at),
        rotation: degrees360(t.rotate - e.rotation + (reversed ? 180 : 0)),
        attachment: mirroredAttachment(e.attachment, reversed),
      };
    }

    case "insert":
      return {
        ...e,
        at: t.point(e.at),
        scale: [negated(e.scale[0]), e.scale[1]],
        rotation: degrees360(t.rotate - e.rotation + 180),
        ...(e.attributes !== undefined && {
          attributes: e.attributes.map((a): ReadAttribute => placement(a, t)),
        }),
      };
    default:
      return e;
  }
}

/**
 * The handles of the texts of `e`, itself or an insert's attributes, that the mirror places by
 * ink the widths of their font do not give exactly.
 */
export function looseTexts(e: ReadEntity, t: Applied): string[] {
  let texts: readonly (ReadTextPlacement & ReadEntityBase)[] = [];

  if (e.kind === "text") texts = [e];
  else if (e.kind === "insert") texts = e.attributes ?? [];

  return texts.flatMap((p) => {
    const ink = t.mirror?.ink(p.handle);

    if (ink === undefined || p.handle === undefined) return [];

    const swapped =
      p.alignAt !== undefined &&
      (p.align === "aligned" ||
        p.align === "fit" ||
        (p.align === "right" && p.valign === undefined));

    // A text that takes its two points the other way round needs no ink along it.
    const exact = reverses(p.rotation, t) ? swapped || ink.exactAlong : ink.exactUp;

    return exact ? [] : [canonicalHandle(p.handle)];
  });
}

/** Why a mirror of the entity is refused, or undefined when it is made. */
export function notMirrored(read: DrawingRead, e: ReadEntity): string | undefined {
  if (!MIRRORED.has(e.kind)) {
    const kind = e.kind.replaceAll("-", " ");

    return `${/^[aeiou]/.test(kind) ? "an" : "a"} ${kind}, which ${MIRROR_REFUSED[e.kind] ?? "this version of tsdraft does not mirror"}`;
  }

  if (e.kind === "mtext" && e.columns !== undefined)
    return "paragraph text in columns, whose columns a mirror would lay out again";

  if (e.kind === "text") return textRefused(e);

  if (e.kind === "insert" && e.array !== undefined) {
    return "an insert in rows and columns, which this version of tsdraft does not mirror";
  }

  if (e.kind === "insert") {
    const key = layerKey(e.block);

    if (read.xrefs.some((x) => layerKey(x.name) === key))
      return "an xref, whose drawing a mirror of its insert would show mirrored in its host: attach it again";

    if (e.clip !== undefined)
      return "an insert with a clip, whose boundary a mirror would have to place again";

    for (const a of e.attributes ?? []) {
      if (a.paragraph !== undefined)
        return `an insert whose attribute ${a.tag} is of paragraph text, which this version of tsdraft does not mirror`;
      const why = textRefused(a);

      if (why !== undefined) return `an insert whose attribute ${a.tag} is ${why}`;
    }
  }

  return undefined;
}

function textRefused(e: ReadTextPlacement): string | undefined {
  if ((e.oblique ?? 0) !== 0)
    return "a slanted text, whose ink a mirror places and no case of the leading CAD app's shows yet";

  if (e.startFrom === "alignment")
    return "a justified text whose file stores no start for it and whose start the widths of its font do not give, which a mirror places from";

  return undefined;
}

/** Why each kind a mirror is refused for is refused. */
const MIRROR_REFUSED: Partial<Record<ReadEntity["kind"], string>> = {
  dimension: "the leading CAD app draws again as it mirrors one: erase it and draw it again",
  "radial-dimension":
    "the leading CAD app draws again as it mirrors one: erase it and draw it again",
  "angular-dimension":
    "the leading CAD app draws again as it mirrors one: erase it and draw it again",
  "arc-length-dimension":
    "the leading CAD app draws again as it mirrors one: erase it and draw it again",
  "ordinate-dimension": "a mirror would measure the other way: erase it and draw it again",
  multileader: "lays its note and its landing out again as it is mirrored",
  leader: "lays its hook and its note out again as it is mirrored",
  hatch:
    "keeps its pattern as MIRRHATCH 0 says, which this version of tsdraft does not lay out: erase it and draw it again",
  wipeout: "holds its frame as an image does, which a mirror would leave mirrored",
  image: "a mirror would show backward",
  underlay: "a mirror would show backward",
  "ole-frame": "stays upright",
  table: "lays its cells out again",
  "3dsolid": "holds modeler data no writer changes",
  region: "holds modeler data no writer changes",
  body: "holds modeler data no writer changes",
};
