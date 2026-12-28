// New points of the records a stretch or a vertices statement givePoints, as the core's read of
// them says: a light polyline's vertices and bulges, a 2D polyline's vertex records, a line's and
// a 2D solid's ends, an arc through its new ends and a hatch's loops. Each is
// decoded, changed and encoded again through its schema, and what depends on it is checked as a
// move's is, but a dimension that names it, which only its erasure lets go.
import { canonicalHandle, EditError, type Edit } from "../../edit/model.ts";
import { sameRun, stretchApplied, type StretchPlan } from "../../edit/stretch.ts";
import type { ReadEntity, ReadHatch, ReadPolyline } from "../../read/model.ts";
import type { ReadIndex } from "../../edit/reach.ts";
import { isString } from "./guards.ts";
import { fieldOf, type Rec } from "../../read/dwg/schema.ts";
import type { Decoded, Records } from "./edit-records.ts";
import type { Erasure } from "./edit-erase.ts";
import { checkBlockOf, handles } from "./edit-move.ts";
import { polylineFace, transformRecord } from "./edit-transform.ts";
import { facing } from "../../read/dwg/entities.ts";
import type { Facing } from "../../read/records.ts";
import { EXTRA_TYPE } from "../../read/dwg/schemas.ts";

type Point = readonly [number, number];

const own = (p: Point, face: Facing): [number, number] =>
  face === -1 ? [-p[0], p[1]] : [p[0], p[1]];

const sidesOf = (n: number, closed: boolean): number => (closed ? n : n - 1);

/** A light polyline's points and bulges (spec 20.4.85), of the same count or another. */
function lwpolyline(rec: Rec, e: ReadPolyline): string | undefined {
  const flag = fieldOf.number(rec, "flag")!;
  const extrusion = (flag & 1) !== 0 ? (fieldOf.numbers(rec, "extrusion") ?? [0, 0, 1]) : [0, 0, 1];
  const face = facing(extrusion);

  if (face === 0) return "the LWPOLYLINE is not in the plan's plane";
  const n = e.points.length;
  const was = fieldOf.number(rec, "pointCount")!;

  if (was === 0) return "the LWPOLYLINE holds no vertices";

  if (n !== was && ((flag & 1024) !== 0 || (flag & 32) !== 0))
    return "the LWPOLYLINE holds widths or ids of each vertex, which another count of vertices would part from them";
  const sides = sidesOf(n, e.closed);
  const bulges = Array.from({ length: n }, (_, i) => (i < sides ? face * (e.bulges?.[i] ?? 0) : 0));
  const bulged = (flag & 16) !== 0 || bulges.some((b) => b !== 0);

  rec.points = e.points.map((p, i) => {
    const [x, y] = own(p, face);

    return i === 0 ? { x, y } : { dx: x, dy: y };
  });
  rec.pointCount = n;
  rec.flag = bulged ? flag | 16 : flag;

  if (bulged) {
    rec.bulgeCount = n;
    rec.bulges = bulges;
  }

  return undefined;
}

/** An arc's center, radius and angles in radians (spec 20.4.18), seen from above. */
function arc(rec: Rec, e: Extract<ReadEntity, { kind: "arc" }>): string | undefined {
  if (facing(fieldOf.numbers(rec, "extrusion") ?? [0, 0, 1]) !== 1)
    return "the ARC is not seen from above, +Z";
  const center = fieldOf.numbers(rec, "center")!;
  rec.center = [e.center[0], e.center[1], ...center.slice(2)];
  rec.radius = e.radius;
  rec.startAngle = (e.start * Math.PI) / 180;
  rec.endAngle = (e.end * Math.PI) / 180;

  return undefined;
}

/** A hatch's loops (spec 20.4.75): a polyline path's points, or a path of lines' ends. */
function hatch(rec: Rec, e: ReadHatch): string | undefined {
  if (facing(fieldOf.numbers(rec, "extrusion") ?? [0, 0, 1]) !== 1)
    return "the HATCH is not seen from above, +Z";
  const paths = fieldOf.records(rec, "paths") ?? [];

  if (paths.length !== e.loops.length)
    return "the HATCH holds another number of loops than its read";

  for (let k = 0; k < paths.length; k++) {
    const path = paths[k]!;
    const loop = e.loops[k]!;
    const n = loop.points.length;
    const points = fieldOf.records(path, "points");

    if (points !== undefined) {
      if (points.length !== n)
        return "a polyline loop holds another number of points than its read";
      const bulged = fieldOf.number(path, "bulged") === 1;

      for (let i = 0; i < n; i++) {
        points[i]!.point = [loop.points[i]![0], loop.points[i]![1]];

        if (bulged) points[i]!.bulge = loop.bulges?.[i] ?? 0;
        else if ((loop.bulges?.[i] ?? 0) !== 0)
          return "a polyline loop with no bulges would take one";
      }

      continue;
    }

    const edges = fieldOf.records(path, "edges") ?? [];

    if (edges.length !== n) return "a loop holds another number of sides than its read";

    let first: readonly number[] | undefined;
    let end: readonly number[] | undefined;

    for (let i = 0; i < n; i++) {
      const edge = edges[i]!;

      if (edge.type !== 1)
        return "a loop of the HATCH holds an edge that is not a line: move the hatch whole, or erase it and draw it again";
      const start = fieldOf.numbers(edge, "start")!;
      const nextEnd = fieldOf.numbers(edge, "end")!;

      first ??= start;

      if (
        (end !== undefined &&
          (Math.abs(end[0]! - start[0]!) > 1e-6 || Math.abs(end[1]! - start[1]!) > 1e-6)) ||
        (i === n - 1 &&
          (Math.abs(nextEnd[0]! - first[0]!) > 1e-6 || Math.abs(nextEnd[1]! - first[1]!) > 1e-6))
      )
        return "a line in a loop of the HATCH does not end at the next line's start: move the hatch whole, or erase it and draw it again";
      end = nextEnd;
      edge.start = [loop.points[i]![0], loop.points[i]![1]];
      edge.end = [loop.points[(i + 1) % n]![0], loop.points[(i + 1) % n]![1]];
    }
  }

  return undefined;
}

/**
 * Gives each record a stretch or a vertices statement moves in part its new points, and a 2D
 * polyline's vertex records theirs. Each changed record goes into `changed`. Throws an `EditError` for one it refuses.
 */
export function givePoints(
  records: Records,
  edit: Edit,
  plan: StretchPlan,
  index: ReadIndex,
  erasure: Erasure,
  changed: Map<number, Decoded>,
): void {
  const doc = records.doc;
  const repointedAt = new Map<number, number>();

  for (const [h, { statement }] of plan.repointed) {
    const i = records.indexOfHex(h);

    if (i === undefined)
      throw new EditError(`The file holds no record of the handle ${h}`, statement);

    if (erasure.erased[i])
      throw new EditError(
        `${h} is given new points and erased by statement ${erasure.statementOf[i]}`,
        statement,
      );
    repointedAt.set(i, statement);
  }

  const what = (i: number) => `${records.kind(i)} ${records.hex(i)}`;

  const decodedFor = (i: number, statement: number): Decoded =>
    changed.get(i) ?? records.changeable(i, "The stretch", statement);

  for (const [i, statement] of repointedAt) {
    const s = edit.statements[statement]!;
    checkBlockOf(
      records,
      i,
      statement,
      s.kind === "stretch" ? "stretches" : "sets the vertices of",
    );
    const h = records.hex(i);
    const entity = plan.repointed.get(canonicalHandle(h))!.entity;
    const was = decodedFor(i, statement);
    const rec = structuredClone(was.rec);
    const kind = records.kind(i);
    const type = doc.types[i]!;
    let why: string | undefined;

    // What depends on it: an associative dimension, which only its erasure lets go, and an
    // associative hatch, which the same statement gives new points.
    for (const r of handles(records, i, rec, "reactors")) {
      const k = records.kind(r);

      if (k === "DIMASSOC") {
        const dictionary = records.index(doc.owners[r]!);

        const dimension =
          dictionary === undefined ? undefined : records.index(doc.owners[dictionary]!);

        if (dimension === undefined || erasure.erased[dimension] !== 1)
          throw new EditError(
            `The ${what(i)} is named by an associative dimension, whose measurement would change: erase the dimension, or leave it`,
            statement,
          );
      } else if (k === "HATCH") {
        const d = records.decoded(r);

        if (
          !isString(d) &&
          d.rec.associative === 1 &&
          repointedAt.get(r) !== statement &&
          erasure.erased[r] !== 1
        )
          throw new EditError(
            `The ${what(i)} bounds the associative ${what(r)}, which the same statement does not stretch or the edit erase`,
            statement,
          );
      } else if (k.startsWith("ACDBASSOC"))
        throw new EditError(
          `The ${what(i)} is held by the ${k} ${records.hex(r)} of an associative network, which no edit changes`,
          statement,
        );
    }

    if ((kind === "LINE" || kind === "SOLID" || kind === "TRACE") && s.kind === "stretch") {
      if (kind !== "LINE" && facing(fieldOf.numbers(rec, "extrusion") ?? [0, 0, 1]) !== 1)
        why = `the ${kind} is not seen from above, +Z`;
      else why = transformRecord(rec, kind, type, stretchApplied(s.window, s.by));
    } else if (kind === "LWPOLYLINE" && entity.kind === "polyline") why = lwpolyline(rec, entity);
    else if (kind === "ARC" && entity.kind === "arc") why = arc(rec, entity);
    else if (
      (type === EXTRA_TYPE.POLYLINE_2D || type === EXTRA_TYPE.POLYLINE_3D) &&
      entity.kind === "polyline"
    ) {
      const flags = fieldOf.number(rec, "flags") ?? 0;
      const vertices = handles(records, i, rec, "vertices");
      const face = polylineFace(rec);

      const splineFlags = fieldOf.number(rec, "splineFlags") ?? 0;
      const sides = sidesOf(entity.points.length, entity.closed);
      const bulged = entity.bulges?.slice(0, sides).some((bulge) => bulge !== 0) === true;

      if ((type === EXTRA_TYPE.POLYLINE_2D ? flags & 6 : splineFlags) !== 0)
        why = "the heavy polyline is fitted, by a curve or a spline";
      else if (type === EXTRA_TYPE.POLYLINE_3D && bulged) why = "a 3D polyline holds no bulges";
      else if (vertices.length !== entity.points.length)
        why = "the heavy polyline holds another number of vertex records than it is given points";
      else
        vertices.forEach((v, k) => {
          const vd = decodedFor(v, statement);
          const vr = structuredClone(vd.rec);
          const p = fieldOf.numbers(vr, "point")!;
          const [x, y] = own(entity.points[k]!, face);
          vr.point = [x, y, ...p.slice(2)];

          if (type === EXTRA_TYPE.POLYLINE_2D)
            vr.bulge = k < sides ? face * (entity.bulges?.[k] ?? 0) : 0;
          changed.set(v, { rec: vr, pad: vd.pad });
        });
    } else if (kind === "HATCH" && entity.kind === "hatch") {
      if (entity.associative) {
        // Each loop is the copy of its one boundary, a polyline the same statement stretches, or one
        // it leaves as it is with the loop.
        const before = index.byHandle.get(canonicalHandle(h));

        const loops =
          before?.kind === "entity" && before.entity.kind === "hatch" ? before.entity.loops : [];

        const paths = fieldOf.records(rec, "paths") ?? [];

        paths.forEach((path, k) => {
          const bounds = handles(records, i, path, "boundaries");
          const b = bounds.length === 1 ? bounds[0]! : undefined;

          const at =
            b === undefined ? undefined : index.byHandle.get(canonicalHandle(records.hex(b)));

          const loop = entity.loops[k];
          const left = loop !== undefined && sameRun(loop, { ...loops[k]!, closed: true });

          if (
            b === undefined ||
            at?.kind !== "entity" ||
            at.entity.kind !== "polyline" ||
            (repointedAt.get(b) !== statement && !(left && !repointedAt.has(b))) ||
            loops[k] === undefined ||
            !sameRun(loops[k]!, at.entity)
          )
            why ??=
              "an associative hatch is stretched only with each boundary, a polyline its loop copies, stretched by the same statement";
        });
      }

      why ??= hatch(rec, entity);
    } else why = `a ${kind} is not given new points by this version of tsdraft`;

    if (why !== undefined) throw new EditError(`The stretch of the ${what(i)}: ${why}`, statement);
    changed.set(i, { rec, pad: was.pad });
  }
}
