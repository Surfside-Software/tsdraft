// The areas of an attachment needed to draw the host's sheets. A nested
// attachment shows model space, even if its parent has no paper at all.
import type { DrawingRead, Point, ReadEntity, xrefAreas } from "tsdraft";

export interface AreaTools {
  readonly layerKey: (name: string) => string;
  readonly xrefAreas: typeof xrefAreas;
  readonly MOST_WINDOWS: number;
}

type Area = readonly [Point, Point];

/** Whole for undefined, no visible insert for null, otherwise windows in this file's model. */
export type XrefPart = readonly Area[] | null | undefined;

/** Join the needs of several routes to a file. A whole read wins over a partial one. */
export function together(a: XrefPart, b: XrefPart, limit: number): XrefPart {
  if (a === undefined || b === undefined) return undefined;

  if (!b?.length) return a;

  if (a && b.length <= limit) {
    const more = b.filter(
      ([[x0, y0], [x1, y1]]) =>
        !a.some(([[l, bottom], [r, t]]) => x0 >= l && y0 >= bottom && x1 <= r && y1 <= t),
    );

    if (a.length + more.length <= limit) return more.length ? [...a, ...more] : a;
  }

  if (!a && b.length <= limit) return b;
  // Past what a read takes, one box that holds them all. Never drop a window.

  let left = Infinity,
    bottom = Infinity,
    right = -Infinity,
    top = -Infinity;

  for (const areas of [a, b]) {
    for (const corners of areas ?? []) {
      for (const [x, y] of corners) {
        left = Math.min(left, x);
        bottom = Math.min(bottom, y);
        right = Math.max(right, x);
        top = Math.max(top, y);
      }
    }
  }

  return [
    [
      [left, bottom],
      [right, top],
    ],
  ];
}

/** What a host's paper or a block inserts is read whole. For a top-level
 * model insert take back the host's views, or the windows inherited from it. */
export function xrefParts(
  library: AreaTools,
  read: DrawingRead,
  incoming?: readonly Area[],
): (xref: string) => XrefPart {
  // What the layouts' paper inserts, and what every block the drawing draws inserts.
  const byName = new Map(read.blocks.map((b) => [library.layerKey(b.name), b]));
  const whole = new Set<string>();
  const drawn = new Set<string>();
  const queue: string[] = [];

  const reach = (list: readonly ReadEntity[] | undefined, paper: boolean) => {
    for (const e of list ?? []) {
      if (e.kind !== "insert") continue;
      const key = library.layerKey(e.block);

      if (paper) whole.add(key);

      if (!drawn.has(key)) {
        drawn.add(key);
        queue.push(key);
      }
    }
  };

  reach(read.model.entities, false);

  if (!incoming) for (const layout of read.layouts) reach(layout.entities, true);

  for (let q = 0; q < queue.length; q++) {
    const block = byName.get(queue[q]!);

    if (!block) continue;

    for (const e of block.entities) if (e.kind === "insert") whole.add(library.layerKey(e.block));
    reach(block.entities, false);
  }

  return (xref) => {
    if (whole.has(library.layerKey(xref))) return undefined;

    const areas = incoming
      ? library.xrefAreas(read, incoming, xref)
      : read.layouts.flatMap((l) => library.xrefAreas(read, l.name, xref));

    return together(null, areas, library.MOST_WINDOWS);
  };
}
