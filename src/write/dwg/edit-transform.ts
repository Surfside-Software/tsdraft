// A move, a turn and a scale of one decoded record: every point, angle and size its kind holds, as
// `editedRead` and `movedEntity` in the core say the read of it changes. The arithmetic is the
// core's `applied`, so both writers agree where they can. An entity whose extrusion is (0, 0, -1)
// holds its points and angles in its own coordinates, where the arbitrary-axis algorithm of the DXF
// Reference turns the world's X into -X: the transform is taken there, mirrored.
import { seenFromBelow, type Applied } from "../../edit/transform.ts";
import { mirrorRecord } from "./edit-mirror.ts";
import { isNumber } from "./guards.ts";
import { fieldOf, type Rec, type Value } from "../../read/dwg/schema.ts";
import { facing } from "../../read/dwg/entities.ts";
import type { Facing } from "../../read/records.ts";
import { OLE_MOST } from "../../read/dwg/schemas.ts";

/** An angle in degrees from 0 up to 360, as the core's `degrees360` gives it. */
export function degrees360(a: number): number {
  if (a >= 0 && a < 360) return a;
  const r = a % 360;

  return r < 0 ? r + 360 : r === 0 ? 0 : r;
}

/** The transform in the coordinates of an entity that faces `face`. */
export function inFrame(t: Applied, face: Facing): Applied {
  return face === -1 ? seenFromBelow(t) : t;
}

// SAFETY: a field read as a point, a vector or a list of sizes is a list of numbers in the schema.
export const nums = (v: Value | undefined): number[] | undefined =>
  Array.isArray(v) ? (v as number[]) : undefined;

/** The records of a list field, or none where the record has no such field. */
const records = (rec: Rec, field: string): Rec[] => fieldOf.records(rec, field) ?? [];

/** Each point of a list field moved, where the record holds the list. */
function movePoints(rec: Rec, field: string, t: Applied): void {
  const list = fieldOf.points(rec, field);

  if (list) rec[field] = list.map((p) => point(t, p)!);
}

/** A point of two or three numbers moved, its Z scaled about 0 as the DXF writer scales it. */
export function point(t: Applied, v: Value | undefined): number[] | undefined {
  const p = nums(v);

  if (!p) return undefined;
  const [x, y] = t.point([p[0]!, p[1]!]);

  return p.length > 2 ? [x, y, t.size(p[2]!), ...p.slice(3)] : [x, y];
}

export function vector(t: Applied, v: Value | undefined, unit = false): number[] | undefined {
  const p = nums(v);

  if (!p) return undefined;
  const [x, y] = unit ? t.direction([p[0]!, p[1]!]) : t.vector([p[0]!, p[1]!]);

  // A vector's Z is kept: it is 0 for anything in the plan's plane, as the DXF writer keeps it.
  return p.length > 2 ? [x, y, ...p.slice(2)] : [x, y];
}

/** What a scale makes of the heights out of the plane: thickness, elevation, a line's Z. */
const DEPTHS = ["thickness", "elevation", "startZ", "endZ"] as const;

/** An angle in radians turned by `degrees`, kept from 0 up to a whole turn. */
export function turned(radians: number, degrees: number): number {
  const d = (radians * 180) / Math.PI;

  if (degrees % 360 === 0 && d >= 0 && d < 360) return radians;

  return (degrees360(d + degrees) * Math.PI) / 180;
}

/** Sets each field a function maps, where the record holds it. */
function each(rec: Rec, fields: readonly string[], change: (v: Value) => Value | undefined): void {
  for (const name of fields) {
    const v = rec[name];

    if (v === undefined) continue;
    const next = change(v);

    if (next !== undefined) rec[name] = next;
  }
}

const points = (rec: Rec, t: Applied, ...fields: string[]) => each(rec, fields, (v) => point(t, v));

const vectors = (rec: Rec, t: Applied, ...fields: string[]) =>
  each(rec, fields, (v) => vector(t, v));

const directions = (rec: Rec, t: Applied, ...fields: string[]) =>
  each(rec, fields, (v) => vector(t, v, true));

const sizes = (rec: Rec, t: Applied, ...fields: string[]) =>
  each(rec, fields, (v) =>
    isNumber(v) ? t.size(v) : Array.isArray(v) ? nums(v)!.map(t.size) : undefined,
  );

const angles = (rec: Rec, by: number, ...fields: string[]) =>
  each(rec, fields, (v) => (isNumber(v) ? turned(v, by) : undefined));

/** An angle turned where it is not 0, which stands for a default. */
const ownAngles = (rec: Rec, by: number, ...fields: string[]) =>
  each(rec, fields, (v) => (isNumber(v) && v !== 0 ? turned(v, by) : undefined));

export const xyz = (rec: Rec, field: string): number[] => nums(rec[field]) ?? [0, 0, 1];

/** The face of a text, an attribute or an attribute definition (spec 20.4.3). */
export const textFace = (rec: Rec): Facing =>
  facing(rec.extrusionIsDefault === 0 ? xyz(rec, "extrusion") : [0, 0, 1]);

/** A text's, an attribute's or an attribute definition's data moved (spec 20.4.3). */
function text(rec: Rec, world: Applied): void {
  const t = inFrame(world, textFace(rec));
  const flags = fieldOf.number(rec, "dataFlags")!;
  rec.insertion = point(t, rec.insertion)!;
  const justified = (rec.horizontalAlignment ?? 0) !== 0 || (rec.verticalAlignment ?? 0) !== 0;
  let next = flags;

  if ((flags & 0x02) === 0 || justified) {
    const at = t.point([
      fieldOf.number(rec, "alignmentX") ?? 0,
      fieldOf.number(rec, "alignmentY") ?? 0,
    ]);

    rec.alignmentX = at[0];
    rec.alignmentY = at[1];
    next &= ~0x02;
  }

  const rotation = turned(fieldOf.number(rec, "rotation") ?? 0, t.rotate);

  if (rotation === 0) {
    next |= 0x08;
    delete rec.rotation;
  } else {
    next &= ~0x08;
    rec.rotation = rotation;
  }

  rec.dataFlags = next;
  rec.height = t.size(fieldOf.number(rec, "height")!);
  const p = fieldOf.record(rec, "paragraph");

  if (p !== undefined) mtext(p, world);
}

/** Paragraph text's data moved (spec 20.4.46), its columns' sizes with it. */
function mtext(rec: Rec, t: Applied): void {
  points(rec, t, "insertion", "insertionAgain");
  directions(rec, t, "xAxis", "xAxisAgain");
  sizes(
    rec,
    t,
    "rectWidth",
    "rectHeight",
    "textHeight",
    "extentsHeight",
    "extentsWidth",
    "rectWidthAgain",
    "rectHeightAgain",
    "extentsWidthAgain",
    "extentsHeightAgain",
    "columnWidth",
    "gutter",
    "columnHeights",
  );
}

/** The flags an insert's scales are stored by (spec 20.4.9), from the scales. */
export function scaleFlags(x: number, y: number, z: number): number {
  if (x === 1 && y === 1 && z === 1) return 3;

  if (y === x && z === x) return 2;

  if (x === 1) return 1;

  return 0;
}

/** An insert's point, scales and turn (spec 20.4.9), and those of a table, which starts as one. */
function insert(rec: Rec, world: Applied): void {
  const t = inFrame(world, facing(xyz(rec, "extrusion")));
  rec.insertion = point(t, rec.insertion)!;
  rec.rotation = turned(fieldOf.number(rec, "rotation")!, t.rotate);

  if (t.scale === 1) return;
  const flags = fieldOf.number(rec, "scaleFlags")!;
  const x = (flags & 1) === 0 ? fieldOf.number(rec, "scaleX")! : 1;
  const y = (flags & 2) === 0 ? fieldOf.number(rec, "scaleY")! : flags === 3 ? 1 : x;
  const z = (flags & 2) === 0 ? fieldOf.number(rec, "scaleZ")! : flags === 3 ? 1 : x;
  const [sx, sy, sz] = [t.size(x), t.size(y), t.size(z)];
  const next = scaleFlags(sx, sy, sz);
  delete rec.scaleX;
  delete rec.scaleY;
  delete rec.scaleZ;
  rec.scaleFlags = next;

  if ((next & 1) === 0) rec.scaleX = sx;

  if ((next & 2) === 0) {
    rec.scaleY = sy;
    rec.scaleZ = sz;
  }
}

/** What every dimension holds (spec 20.4.22), in its own plane, which faces up. */
function dimension(rec: Rec, t: Applied, kind: string, type: number): void {
  points(rec, t, "textMidpoint");
  ownAngles(rec, t.rotate, "textRotation");

  if (kind === "ARC_DIMENSION") {
    points(rec, t, "definitionPoint", "firstPoint", "secondPoint", "center");
    // Its arc's angles stay as they were, as the leading CAD app's ROTATE leaves them.
    points(rec, t, "leaderStart", "leaderEnd");

    return;
  }

  if (kind === "LARGE_RADIAL_DIMENSION") {
    points(rec, t, "definitionPoint", "chordPoint", "start", "jog");

    return;
  }

  switch (type) {
    case 0x14:
      points(rec, t, "origin", "feature", "leaderEnd");

      return;
    case 0x15:
      points(rec, t, "firstPoint", "secondPoint", "definitionPoint");
      angles(rec, t.rotate, "rotation");
      ownAngles(rec, t.rotate, "extensionLineRotation");

      return;
    case 0x16:
      points(rec, t, "firstPoint", "secondPoint", "definitionPoint");
      ownAngles(rec, t.rotate, "extensionLineRotation");

      return;
    case 0x17:
      points(rec, t, "arcPoint", "firstPoint", "secondPoint", "vertex");

      return;
    case 0x18:
      points(rec, t, "arcPoint", "firstStart", "firstEnd", "secondStart", "secondEnd");

      return;
    case 0x19:
    case 0x1a:
      points(rec, t, "definitionPoint", "chordPoint");

      return;
  }
}

/** A hatch's paths, pattern and seeds (spec 20.4.75), in its own coordinates. */
function hatch(rec: Rec, world: Applied): void {
  const face = facing(xyz(rec, "extrusion"));
  const t = inFrame(world, face);

  for (const path of records(rec, "paths")) {
    for (const p of records(path, "points")) p.point = point(t, p.point)!;

    for (const e of records(path, "edges")) {
      points(e, t, "start", "end", "center");
      sizes(e, t, "radius");
      vectors(e, t, "majorEnd");

      // A circular arc that runs clockwise holds its angles negated. Both turn by as much,
      // unbounded, so a whole circle from 0 to a turn stays one.
      if (e.type === 2 && t.rotate % 360 !== 0) {
        const by = ((e.counterclockwise === 1 ? 1 : -1) * t.rotate * Math.PI) / 180;
        e.startAngle = fieldOf.number(e, "startAngle")! + by;
        e.endAngle = fieldOf.number(e, "endAngle")! + by;
      }

      if (e.type === 4) {
        for (const c of records(e, "controls")) c.point = point(t, c.point)!;

        movePoints(e, "fitPoints", t);
        directions(e, t, "startTangent", "endTangent");
      }
    }
  }

  // The pattern's angle is the world's in both readers, its lines' angles the hatch's own.
  if (rec.solid === 0) {
    angles(rec, world.rotate, "patternAngle");
    sizes(rec, t, "patternScale");

    for (const line of records(rec, "patternLines")) {
      angles(line, t.rotate, "angle");
      points(line, t, "through");
      vectors(line, t, "offset");
      sizes(line, t, "dashes");
    }
  }

  if (rec.gradient !== 0) angles(rec, t.rotate, "gradientAngle");

  movePoints(rec, "seeds", t);
}

/** A multileader's content and its own sizes (spec 20.4.48 and 20.4.86). */
function multileader(rec: Rec, t: Applied): void {
  const c = fieldOf.record(rec, "context")!;

  for (const root of records(c, "roots")) {
    points(root, t, "connection");
    directions(root, t, "direction");
    sizes(root, t, "landing");

    for (const b of records(root, "breaks")) points(b, t, "start", "end");

    for (const line of records(root, "lines")) {
      movePoints(line, "points", t);

      for (const b of records(line, "breaks"))
        for (const pair of records(b, "pairs")) points(pair, t, "start", "end");
      sizes(line, t, "arrowSize");
    }
  }

  points(c, t, "contentBase", "location", "blockLocation", "base");
  sizes(c, t, "textHeight", "arrowSize", "landingGap", "boundaryWidth", "boundaryHeight");
  sizes(c, t, "columnWidth", "columnGutter", "columnSizes", "blockScale");
  directions(c, t, "direction", "baseDirection", "baseVertical");
  angles(c, t.rotate, "blockRotation");
  ownAngles(c, t.rotate, "rotation");
  // The block's matrix, four rows of four, the transform applied after it.
  const m = nums(c.blockMatrix);

  if (m && m.length === 16) {
    const out = [...m];

    for (const col of [0, 1, 2]) {
      const [x, y] = t.vector([m[col]!, m[4 + col]!]);
      out[col] = x;
      out[4 + col] = y;
    }

    const [x, y] = t.point([m[3]!, m[7]!]);
    out[3] = x;
    out[7] = y;
    c.blockMatrix = out;
  }

  sizes(rec, t, "doglegLength", "arrowSize", "blockScale");
}

/**
 * Moves the decoded record of a kind, its DXF name `kind` and its type number `type`, in place, or
 * gives why the kind does not move.
 */
export function transformRecord(
  rec: Rec,
  kind: string,
  type: number,
  t: Applied,
  handle?: string,
): string | undefined {
  if (t.mirror !== undefined) return mirrorRecord(rec, kind, t, handle);

  if (t.scale !== 1)
    for (const field of DEPTHS) {
      const depth = rec[field];

      if (isNumber(depth)) rec[field] = t.size(depth);
    }

  switch (kind) {
    case "LINE": {
      const [sx, sy] = t.point([fieldOf.number(rec, "startX")!, fieldOf.number(rec, "startY")!]);
      const [ex, ey] = t.point([fieldOf.number(rec, "endX")!, fieldOf.number(rec, "endY")!]);
      Object.assign(rec, { startX: sx, startY: sy, endX: ex, endY: ey });

      return undefined;
    }

    case "CIRCLE":
    case "ARC": {
      const o = inFrame(t, facing(xyz(rec, "extrusion")));
      points(rec, o, "center");
      sizes(rec, o, "radius");
      angles(rec, o.rotate, "startAngle", "endAngle");

      return undefined;
    }

    case "POINT": {
      const face = facing(xyz(rec, "extrusion"));

      if (face === 0) return "the POINT is not in the plan's plane";
      points(rec, t, "at");
      // Its angle turns with it in its own coordinates.
      angles(rec, inFrame(t, face).rotate, "xAngle");

      return undefined;
    }

    case "ELLIPSE":
      points(rec, t, "center");
      vectors(rec, t, "majorAxis");

      return undefined;
    case "SPLINE":
      for (const c of records(rec, "controls")) c.point = point(t, c.point)!;

      movePoints(rec, "fitPoints", t);
      directions(rec, t, "startTangent", "endTangent");

      return undefined;
    case "LWPOLYLINE": {
      const flag = fieldOf.number(rec, "flag")!;
      const o = inFrame(t, facing((flag & 1) !== 0 ? xyz(rec, "extrusion") : [0, 0, 1]));
      records(rec, "points").forEach((p, i) => {
        const [x, y] = i === 0 ? ["x", "y"] : ["dx", "dy"];
        const at = o.point([fieldOf.number(p, x!)!, fieldOf.number(p, y!)!]);
        p[x!] = at[0];
        p[y!] = at[1];
      });
      sizes(rec, o, "constantWidth");

      if (Array.isArray(rec.widths))
        rec.widths = fieldOf.points(rec, "widths")!.map((w) => w.map((s) => o.size(s)));

      return undefined;
    }

    case "POLYLINE":
      sizes(rec, t, "startWidth", "endWidth");

      return undefined;
    case "VERTEX": {
      // A 2D polyline's vertex, in the coordinates of its polyline, whose face `t` is given in.
      rec.point = point(t, rec.point)!;
      sizes(rec, t, "startWidth", "endWidth");

      if ((fieldOf.number(rec, "flags")! & 2) !== 0) angles(rec, t.rotate, "tangent");

      return undefined;
    }

    case "TEXT":
    case "ATTRIB":
    case "ATTDEF":
      text(rec, t);

      return undefined;
    case "MTEXT":
      mtext(rec, t);

      return undefined;
    case "INSERT":
      insert(rec, t);

      return undefined;
    case "ACAD_TABLE":
      insert(rec, t);
      directions(rec, t, "direction");

      return undefined;
    case "DIMENSION":
    case "LARGE_RADIAL_DIMENSION":
    case "ARC_DIMENSION":
      dimension(rec, t, kind, type);

      return undefined;
    case "LEADER":
      movePoints(rec, "points", t);
      points(rec, t, "origin");
      directions(rec, t, "xDirection");
      vectors(rec, t, "blockOffset", "endOffset");

      return undefined;
    case "MULTILEADER":
      multileader(rec, t);

      return undefined;
    case "HATCH":
      hatch(rec, t);

      return undefined;
    case "IMAGE":
    case "WIPEOUT":
      points(rec, t, "at");
      vectors(rec, t, "u", "v");

      return undefined;
    case "PDFUNDERLAY":
      points(rec, t, "at");
      angles(rec, t.rotate, "rotation");
      sizes(rec, t, "scaleX", "scaleY", "scaleZ");

      return undefined;
    case "SOLID":
    case "TRACE": {
      const o = inFrame(t, facing(xyz(rec, "extrusion")));
      points(rec, o, "corner1", "corner2", "corner3", "corner4");

      return undefined;
    }

    // Its corners, in the world's coordinates; its object is kept as it is.
    case "OLE2FRAME": {
      const corners = fieldOf.points(rec, "corners")?.map((p) => point(t, p)!);

      if (corners?.length !== 4 || corners.some((p) => p.length !== 3))
        return "the OLE frame's data holds no corners";

      // A reader leaves a frame unread past the bound, so the edit would write one it cannot read.
      if (!corners.flat().every((n) => Math.abs(n) <= OLE_MOST))
        return `the OLE frame's corners would pass ${OLE_MOST}, past which a read leaves a frame unread`;
      rec.corners = corners;

      return undefined;
    }

    case "VIEWPORT":
      points(rec, t, "center");

      return undefined;
    default:
      return `tsdraft does not move the kind ${kind}`;
  }
}

/** The face a 2D polyline gives its vertices. */
export const polylineFace = (rec: Rec): Facing => facing(xyz(rec, "extrusion"));
