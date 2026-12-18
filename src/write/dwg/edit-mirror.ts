// A mirror of one decoded record, as the core's `mirroredEntity` says the read of it changes: the
// points, angles and bulges of each kind a mirror is made of, in the entity's own coordinates where
// it holds them there. A single-line text is placed by the core's `mirroredText`, from its ink in
// the edit's read.
import { mirroredAttachment, mirroredText, reverses } from "../../edit/mirror.ts";
import type { Applied } from "../../edit/transform.ts";
import { isNumber } from "./guards.ts";
import { fieldOf, type Rec } from "../../read/dwg/schema.ts";
import { facing } from "../../read/dwg/entities.ts";
import {
  degrees360,
  inFrame,
  nums,
  point,
  scaleFlags,
  textFace,
  vector,
  xyz,
} from "./edit-transform.ts";

const TURN = 2 * Math.PI;

/** An angle in radians from 0 up to a whole turn. */
const radians = (a: number): number => {
  const r = a % TURN;

  return r < 0 ? r + TURN : r;
};

/** The angle, in radians, the mirror reflects `a` to. */
const reflected = (t: Applied, a: number): number => radians(t.radians(a));

const negated = (b: number): number => (b === 0 ? 0 : -b);

function points(rec: Rec, t: Applied, ...fields: string[]): void {
  for (const f of fields) {
    const p = point(t, rec[f]);

    if (p !== undefined) rec[f] = p;
  }
}

/** Mirrors the decoded record of a kind in place, or gives why the kind is not mirrored. */
export function mirrorRecord(
  rec: Rec,
  kind: string,
  t: Applied,
  handle: string | undefined,
): string | undefined {
  switch (kind) {
    case "LINE": {
      const [sx, sy] = t.point([fieldOf.number(rec, "startX")!, fieldOf.number(rec, "startY")!]);
      const [ex, ey] = t.point([fieldOf.number(rec, "endX")!, fieldOf.number(rec, "endY")!]);
      Object.assign(rec, { startX: sx, startY: sy, endX: ex, endY: ey });

      return undefined;
    }

    case "CIRCLE":
      points(rec, inFrame(t, facing(xyz(rec, "extrusion"))), "center");

      return undefined;
    case "ARC": {
      const o = inFrame(t, facing(xyz(rec, "extrusion")));
      const [a, b] = [fieldOf.number(rec, "startAngle")!, fieldOf.number(rec, "endAngle")!];
      points(rec, o, "center");
      rec.startAngle = reflected(o, b);
      rec.endAngle = reflected(o, a);

      return undefined;
    }

    case "POINT": {
      const face = facing(xyz(rec, "extrusion"));

      if (face === 0) return "the POINT is not in the plan's plane";
      points(rec, t, "at");
      // Reflected in its own coordinates.
      rec.xAngle = reflected(inFrame(t, face), fieldOf.number(rec, "xAngle") ?? 0);

      return undefined;
    }

    case "ELLIPSE": {
      points(rec, t, "center");
      rec.majorAxis = vector(t, rec.majorAxis)!;
      const [a, b] = [fieldOf.number(rec, "startParameter")!, fieldOf.number(rec, "endParameter")!];

      // A whole ellipse stays one.
      if (!(b - a >= TURN - 1e-12)) {
        rec.startParameter = radians(-b);
        rec.endParameter = radians(-a);
      }

      return undefined;
    }

    case "SPLINE":
      for (const c of fieldOf.records(rec, "controls") ?? []) c.point = point(t, c.point)!;

      if (Array.isArray(rec.fitPoints))
        rec.fitPoints = fieldOf.points(rec, "fitPoints")!.map((p) => point(t, p)!);

      for (const f of ["startTangent", "endTangent"])
        if (rec[f] !== undefined) rec[f] = vector(t, rec[f], true)!;

      return undefined;
    case "LWPOLYLINE": {
      const flag = fieldOf.number(rec, "flag")!;
      const o = inFrame(t, facing((flag & 1) !== 0 ? xyz(rec, "extrusion") : [0, 0, 1]));
      (fieldOf.records(rec, "points") ?? []).forEach((p, i) => {
        const [x, y] = i === 0 ? ["x", "y"] : ["dx", "dy"];
        const at = o.point([fieldOf.number(p, x!)!, fieldOf.number(p, y!)!]);
        p[x!] = at[0];
        p[y!] = at[1];
      });

      if (Array.isArray(rec.bulges)) rec.bulges = (nums(rec.bulges) ?? []).map(negated);

      return undefined;
    }

    case "POLYLINE":
    case "SEQEND":
      return undefined;
    case "VERTEX":
      // In the coordinates of its polyline, whose face `t` is given in.
      rec.point = point(t, rec.point)!;
      rec.bulge = negated(fieldOf.number(rec, "bulge") ?? 0);

      if ((fieldOf.number(rec, "flags")! & 2) !== 0)
        rec.tangent = reflected(t, fieldOf.number(rec, "tangent") ?? 0);

      return undefined;
    case "SOLID":
    case "TRACE":
      points(
        rec,
        inFrame(t, facing(xyz(rec, "extrusion"))),
        "corner1",
        "corner2",
        "corner3",
        "corner4",
      );

      return undefined;
    case "TEXT":
    case "ATTRIB":
      return text(rec, kind, t, handle);
    case "MTEXT":
      return mtext(rec, t);
    case "INSERT":
      return insert(rec, t);
    default:
      return `tsdraft does not mirror the kind ${kind}`;
  }
}

/** A single-line text or an attribute (spec 20.4.3), placed as `mirroredText` places it. */
function text(
  rec: Rec,
  kind: string,
  world: Applied,
  handle: string | undefined,
): string | undefined {
  if (fieldOf.record(rec, "paragraph") !== undefined)
    return `the ${kind} is of paragraph text, which this version of tsdraft does not mirror`;
  const ink = world.mirror?.ink(handle);

  if (ink === undefined) return `the ${kind} is not one the edit's read holds`;
  const face = textFace(rec);

  if (face !== 1 && face !== -1) return `the ${kind} is not in the plan's plane`;
  const t = inFrame(world, face);
  const flags = fieldOf.number(rec, "dataFlags")!;
  const align = fieldOf.number(rec, "horizontalAlignment") ?? 0;
  const valign = fieldOf.number(rec, "verticalAlignment") ?? 0;
  const justified = align !== 0 || valign !== 0;

  const alignAt: [number, number] = [
    fieldOf.number(rec, "alignmentX") ?? 0,
    fieldOf.number(rec, "alignmentY") ?? 0,
  ];

  const generation = fieldOf.number(rec, "generation") ?? 0;

  const made = mirroredText(
    {
      // Where it starts as the read gives it, in its own coordinates.
      start: face === -1 ? [-ink.start[0], ink.start[1]] : ink.start,
      ...(justified && { alignAt }),
      rotation: degrees360(((fieldOf.number(rec, "rotation") ?? 0) * 180) / Math.PI),
      align,
      valign,
      backward: (generation & 2) !== 0,
      upsideDown: (generation & 4) !== 0,
      ink,
    },
    t,
  );

  rec.insertion = [...made.start];
  let next = flags;

  if (made.alignAt !== undefined) {
    rec.alignmentX = made.alignAt[0];
    rec.alignmentY = made.alignAt[1];
    next &= ~0x02;
  }

  if (made.rotation === 0) {
    next |= 0x08;
    delete rec.rotation;
  } else {
    next &= ~0x08;
    rec.rotation = (made.rotation * Math.PI) / 180;
  }

  rec.dataFlags = next;

  return undefined;
}

/** Paragraph text (spec 20.4.46): its point and direction mirrored, its attachment the other way. */
function mtext(rec: Rec, t: Applied): string | undefined {
  if (facing(xyz(rec, "extrusion")) !== 1)
    return "the MTEXT is not seen from above, which this version of tsdraft does not mirror";

  const axis = nums(rec.xAxis)!;
  const rotation = degrees360((Math.atan2(axis[1]!, axis[0]!) * 180) / Math.PI);
  const reversed = reverses(rotation, t);

  for (const [p, d, a] of [
    ["insertion", "xAxis", "attachment"],
    ["insertionAgain", "xAxisAgain", "attachmentAgain"],
  ] as const) {
    if (rec[p] !== undefined) rec[p] = point(t, rec[p])!;

    if (rec[d] !== undefined) {
      const [x, y, ...z] = vector(t, rec[d], true)!;
      rec[d] = reversed ? [-x!, -y!, ...z] : [x!, y!, ...z];
    }

    const at = rec[a];

    if (isNumber(at)) rec[a] = mirroredAttachment(at, reversed);
  }

  return undefined;
}

/** An insert (spec 20.4.9): its point mirrored, its X scale the other way, and its turn. */
function insert(rec: Rec, world: Applied): string | undefined {
  const t = inFrame(world, facing(xyz(rec, "extrusion")));
  rec.insertion = point(t, rec.insertion)!;
  rec.rotation = radians(t.radians(fieldOf.number(rec, "rotation")!) + Math.PI);
  const flags = fieldOf.number(rec, "scaleFlags")!;
  const x = (flags & 1) === 0 ? fieldOf.number(rec, "scaleX")! : 1;
  const y = (flags & 2) === 0 ? fieldOf.number(rec, "scaleY")! : flags === 3 ? 1 : x;
  const z = (flags & 2) === 0 ? fieldOf.number(rec, "scaleZ")! : flags === 3 ? 1 : x;
  const sx = negated(x);
  const next = scaleFlags(sx, y, z);
  delete rec.scaleX;
  delete rec.scaleY;
  delete rec.scaleZ;
  rec.scaleFlags = next;

  if ((next & 1) === 0) rec.scaleX = sx;

  if ((next & 2) === 0) {
    rec.scaleY = y;
    rec.scaleZ = z;
  }

  return undefined;
}
