// A mirror of one DXF record, as `mirroredEntity` says the read of it changes: the values of the
// groups that hold its points, angles and bulges written again, by kind, and every other byte
// copied. A record seen from below is mirrored in its own coordinates.
import type { Point } from "../drawing.ts";
import { numberAs, shortest, type HeldGroup, type Splice } from "./dxf-groups.ts";
import { facingOf, own, verticesFacingOf } from "./dxf-move.ts";
import { mirroredAttachment, mirroredText, reverses } from "./mirror.ts";
import { degrees360 } from "./moved.ts";
import { seenFromBelow, type Applied } from "./transform.ts";

const TURN = 2 * Math.PI;

/** An angle in radians from 0 up to a whole turn. */
const radians = (a: number): number => {
  const r = a % TURN;

  return r < 0 ? r + TURN : r;
};

/** The groups of a record's own data, by place, with the subclass each is in. */
interface Own {
  readonly g: HeldGroup;
  readonly i: number;
  readonly subclass: string;
  /** True inside an embedded object, from a group 101 on. */
  readonly embedded: boolean;
}

function owned(groups: readonly HeldGroup[]): Own[] {
  const out: Own[] = [];
  let subclass = "";
  let embedded = false;

  for (const [i] of own(groups)) {
    const g = groups[i]!;

    if (g.code === 100) subclass = g.value.trim();

    if (g.code === 101) embedded = true;
    out.push({ g, i, subclass, embedded });
  }

  return out;
}

interface Mirrorer {
  readonly groups: readonly HeldGroup[];
  readonly out: Splice[];
  problem?: string;
  /** The point whose X is at place `i`, its Y after it, made `to`. */
  point(i: number, to: Point): void;
  /** The same point, made what `f` makes of it. */
  mapped(i: number, f: (p: Point) => Point): void;
  number(g: HeldGroup, value: number): void;
  /** A group the record leaves out at its default, written after `anchor`. */
  insert(anchor: HeldGroup, code: number, value: number): void;
  result(): Splice[] | string;
}

function mirrorer(groups: readonly HeldGroup[]): Mirrorer {
  const out: Splice[] = [];

  const held = (i: number): Point | undefined => {
    const gx = groups[i]!;
    const gy = groups[i + 1];

    if (gy?.code === gx.code + 10) return [Number(gx.value), Number(gy.value)];
    m.problem ??= `a point whose group ${gx.code} has no ${gx.code + 10} after it`;

    return undefined;
  };

  const m: Mirrorer = {
    groups,
    out,
    point(i, to) {
      const p = held(i);

      if (p === undefined) return;

      if (to[0] !== p[0]) out.push(numberAs(groups[i]!, to[0]));

      if (to[1] !== p[1]) out.push(numberAs(groups[i + 1]!, to[1]));
    },
    mapped(i, f) {
      const p = held(i);

      if (p !== undefined) m.point(i, f(p));
    },
    number(g, value) {
      if (value !== Number(g.value)) out.push(numberAs(g, value));
    },
    insert(anchor, code, value) {
      const end = groups[0]?.eol ?? "\r\n";
      out.push({
        from: anchor.end,
        to: anchor.end,
        text: `${String(code).padStart(3)}${end}${shortest(value)}${end}`,
      });
    },
    result: () => (m.problem === undefined ? out : `the record holds ${m.problem}`),
  };

  return m;
}

/** The kinds a DXF mirror writes. */
export const MIRRORED_KINDS: ReadonlySet<string> = new Set([
  "LINE",
  "POINT",
  "CIRCLE",
  "ARC",
  "ELLIPSE",
  "SPLINE",
  "LWPOLYLINE",
  "POLYLINE",
  "VERTEX",
  "SOLID",
  "TRACE",
  "TEXT",
  "ATTRIB",
  "MTEXT",
  "INSERT",
  "SEQEND",
]);

/**
 * The splices that mirror one record, or why it is not mirrored. `owner` gives the groups of the
 * record whose coordinates it is in, a 2D polyline's for its vertices.
 */
export function mirrorRecord(
  kind: string,
  groups: readonly HeldGroup[],
  world: Applied,
  owner?: readonly HeldGroup[],
): Splice[] | string {
  if (!MIRRORED_KINDS.has(kind)) return `a ${kind} is not mirrored by this version of tsdraft`;
  const face = owner === undefined ? facingOf(groups) : verticesFacingOf(owner);

  if (face === 0) return `the ${kind} is not in the plan's plane`;
  const t = face === 1 ? world : seenFromBelow(world);
  const m = mirrorer(groups);
  const list = owned(groups);

  const at = (code: number, subclass?: string): Own | undefined =>
    list.find(
      (o) =>
        o.g.code === code && !o.embedded && (subclass === undefined || o.subclass === subclass),
    );

  if (kind !== "MTEXT" && list.some((o) => o.embedded))
    return `the ${kind} holds an embedded object, paragraph text, which this version of tsdraft does not mirror`;

  // Points held in the entity's own coordinates, and those held in the world's, which a record
  // seen from below holds too.
  const ownPoints = (...codes: number[]): void => {
    for (const o of list) if (codes.includes(o.g.code)) m.mapped(o.i, (p) => t.point(p));
  };

  const worldPoints = (...codes: number[]): void => {
    for (const o of list) if (codes.includes(o.g.code)) m.mapped(o.i, (p) => world.point(p));
  };

  switch (kind) {
    case "LINE":
      worldPoints(10, 11);
      break;
    case "POINT": {
      worldPoints(10);
      const g = at(50);
      // Group 50 is reflected in the point's own coordinates.
      const turned = degrees360(t.rotate - (g === undefined ? 0 : Number(g.g.value)));

      if (g !== undefined) m.number(g.g, turned);
      else if (turned !== 0) {
        const anchor = [39, 20, 30, 230].map((c) => at(c)).findLast((o) => o !== undefined);

        if (anchor === undefined) return "the POINT holds no place for its group 50";
        m.insert(anchor.g, 50, turned);
      }

      break;
    }

    case "CIRCLE":
      ownPoints(10);
      break;
    case "ARC": {
      ownPoints(10);
      const start = at(50, "AcDbArc");
      const end = at(51, "AcDbArc");

      if (start === undefined || end === undefined) return "the ARC holds no angles";
      m.number(start.g, degrees360(t.degrees(Number(end.g.value))));
      m.number(end.g, degrees360(t.degrees(Number(start.g.value))));
      break;
    }

    case "ELLIPSE": {
      worldPoints(10);
      const axis = at(11);

      if (axis === undefined) return "the ELLIPSE holds no major axis";
      m.mapped(axis.i, (v) => world.vector(v));
      const start = at(41);
      const end = at(42);

      if (start !== undefined && end !== undefined) {
        const [a, b] = [Number(start.g.value), Number(end.g.value)];

        // A whole ellipse stays one.
        if (!(b - a >= TURN - 1e-12)) {
          m.number(start.g, radians(-b));
          m.number(end.g, radians(-a));
        }
      }

      break;
    }

    case "SPLINE":
      worldPoints(10, 11);

      for (const o of list)
        if (o.g.code === 12 || o.g.code === 13) m.mapped(o.i, (v) => world.direction(v));

      break;
    case "LWPOLYLINE":
      ownPoints(10);

      for (const o of list) if (o.g.code === 42) m.number(o.g, -Number(o.g.value));

      break;
    case "POLYLINE":
    case "SEQEND":
      break;
    case "VERTEX": {
      ownPoints(10);
      const bulge = at(42);

      if (bulge !== undefined) m.number(bulge.g, -Number(bulge.g.value));
      const tangent = at(50);

      if (tangent !== undefined)
        m.number(tangent.g, degrees360(t.degrees(Number(tangent.g.value))));
      break;
    }

    case "SOLID":
    case "TRACE":
      ownPoints(10, 11, 12, 13);
      break;
    case "TEXT":
    case "ATTRIB":
      return text(kind, groups, list, m, t, face);
    case "MTEXT":
      return mtext(list, m, world);
    case "INSERT":
      return insert(list, m, t);
  }

  return m.result();
}

/** A single-line text or an attribute, placed as `mirroredText` places it. */
function text(
  kind: string,
  groups: readonly HeldGroup[],
  list: readonly Own[],
  m: Mirrorer,
  t: Applied,
  face: 1 | -1,
): Splice[] | string {
  const first = list.filter((o) => o.subclass === "AcDbText");
  const find = (code: number): Own | undefined => first.find((o) => o.g.code === code);
  const handle = groups.find((g) => g.code === 5)?.value.trim();
  const ink = t.mirror?.ink(handle);

  if (ink === undefined) return `the ${kind} is not one the edit's read holds`;
  const startAt = find(10);

  if (startAt === undefined) return `the ${kind} holds no point`;
  const alignAt = find(11);
  const rotationAt = find(50);
  const flags = Number(find(71)?.g.value ?? 0);
  const align = Number(find(72)?.g.value ?? 0);

  // A text's vertical justification is its second AcDbText's 73, an attribute's its 74.
  const valignAt = list.find((o) =>
    kind === "TEXT"
      ? o.g.code === 73 && o.subclass === "AcDbText"
      : o.g.code === 74 && o.subclass === "AcDbAttribute",
  );

  const valign = Number(valignAt?.g.value ?? 0);
  const value = (o: Own): Point => [Number(o.g.value), Number(groups[o.i + 1]?.value)];
  const justified = align !== 0 || valign !== 0;

  if (justified && alignAt === undefined) return `the justified ${kind} holds no alignment point`;

  const made = mirroredText(
    {
      // Where it starts as the read gives it, which a justified text's file may not hold.
      start: face === 1 ? ink.start : [-ink.start[0], ink.start[1]],
      ...(justified && alignAt !== undefined && { alignAt: value(alignAt) }),
      rotation: Number(rotationAt?.g.value ?? 0),
      align,
      valign,
      backward: (flags & 2) !== 0,
      upsideDown: (flags & 4) !== 0,
      ink,
    },
    t,
  );

  m.point(startAt.i, made.start);

  if (made.alignAt !== undefined && alignAt !== undefined) m.point(alignAt.i, made.alignAt);

  if (rotationAt !== undefined) m.number(rotationAt.g, made.rotation);
  else if (made.rotation !== 0) {
    const anchor = find(1) ?? find(40);

    if (anchor === undefined) return `the ${kind} holds no place for its group 50`;
    m.insert(anchor.g, 50, made.rotation);
  }

  return m.result();
}

/** Paragraph text: its point and direction mirrored, its attachment the other way. */
function mtext(list: readonly Own[], m: Mirrorer, world: Applied): Splice[] | string {
  const find = (code: number): Own | undefined =>
    list.find((o) => o.g.code === code && o.subclass === "AcDbMText" && !o.embedded);

  const point = find(10);
  const direction = find(11);
  const angle = find(50);
  const attachment = find(71);

  if (point === undefined || attachment === undefined) return "the MTEXT holds no point";

  // Its direction, group 11, where it holds one, or else its angle, group 50, in degrees.
  const rotation =
    direction !== undefined
      ? degrees360(
          (Math.atan2(Number(m.groups[direction.i + 1]!.value), Number(direction.g.value)) * 180) /
            Math.PI,
        )
      : Number(angle?.g.value ?? 0);

  const reversed = reverses(rotation, world);
  const turned = degrees360(world.rotate - rotation + (reversed ? 180 : 0));

  m.mapped(point.i, (p) => world.point(p));

  if (direction !== undefined) {
    const was: Point = [Number(direction.g.value), Number(m.groups[direction.i + 1]!.value)];
    const [x, y] = world.direction(was);
    m.point(direction.i, reversed ? [-x, -y] : [x, y]);
  }

  if (angle !== undefined) m.number(angle.g, turned);
  else if (direction === undefined && turned !== 0) {
    const anchor = [43, 42, 31, 21, 7, 30].map((c) => find(c)).find((o) => o !== undefined);

    if (anchor === undefined) return "the MTEXT holds no place for its group 50";
    m.insert(anchor.g, 50, turned);
  }

  m.number(attachment.g, mirroredAttachment(Number(attachment.g.value), reversed));

  // Its embedded object holds its attachment again at 70, its direction at 10 and its point at 11.
  const embedded = (code: number): Own | undefined =>
    list.find((o) => o.embedded && o.g.code === code);

  const again = embedded(70);

  if (again !== undefined) m.number(again.g, mirroredAttachment(Number(again.g.value), reversed));
  const along = embedded(10);

  if (along !== undefined)
    m.mapped(along.i, (v) => {
      const [x, y] = world.direction(v);

      return reversed ? [-x, -y] : [x, y];
    });
  const place = embedded(11);

  if (place !== undefined) m.mapped(place.i, (p) => world.point(p));

  return m.result();
}

/** An insert: its point mirrored, its X scale the other way, and its turn. */
function insert(list: readonly Own[], m: Mirrorer, t: Applied): Splice[] | string {
  const find = (code: number): Own | undefined =>
    list.find((o) => o.g.code === code && o.subclass === "AcDbBlockReference");

  const point = find(10);

  if (point === undefined) return "the INSERT holds no point";

  // In rows and columns, which a mirror would lay out the other way.
  if (
    (find(70) !== undefined && Number(find(70)!.g.value) > 1) ||
    (find(71) !== undefined && Number(find(71)!.g.value) > 1)
  )
    return "the INSERT is in rows and columns, which this version of tsdraft does not mirror";
  m.mapped(point.i, (p) => t.point(p));
  const scale = find(41);
  const rotation = find(50);
  const x = scale === undefined ? 1 : Number(scale.g.value);
  const turned = degrees360(t.rotate - Number(rotation?.g.value ?? 0) + 180);

  const after = (...codes: number[]): HeldGroup =>
    codes.map((c) => find(c)?.g).find((g) => g !== undefined) ?? point.g;

  if (scale !== undefined) m.number(scale.g, -x);
  else m.insert(after(30, 20), 41, -1);

  // Texts added at one place keep their order, so a 50 the record lacks follows the 41 written.
  if (rotation !== undefined) m.number(rotation.g, turned);
  else if (turned !== 0) m.insert(after(43, 42, 41, 30, 20), 50, turned);

  return m.result();
}
