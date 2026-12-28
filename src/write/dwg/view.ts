// The active viewport of a drawing: the view the core's R2018 DXF gives it, so the file opens on
// the drawing.
import type { Drawing } from "../../drawing.ts";
import { boxer } from "../../extents.ts";
import { checksLimit } from "../../lint.ts";
import { capped, dxfDouble } from "./numbers.ts";

/** Width over height of the active view of model space, as the core writes it. */
const ASPECT = 1.6;

export interface View {
  center: [number, number];
  height: number;
  /** Width over height. */
  aspect: number;
}

/**
 * The view of the active viewport: centered on the box `boxer` gives model space and a tenth taller
 * than the box needs at that aspect, never less than 1.1 high. The core caps the box and the height
 * at the largest number the leading CAD app reads, for a drawing that spans more than that. The
 * numbers are the ones the leading CAD app holds after it reads them from the core's DXF. `lint`
 * boxes a drawing within the same limit first, so a drawing that reaches the limit is refused
 * before it gets here.
 */
export function activeView(drawing: Drawing): View {
  const boxOf = boxer(
    drawing.textStyles,
    drawing.blocks,
    undefined,
    undefined,
    undefined,
    drawing.dimensionStyles,
    drawing.leaderStyles,
    checksLimit(drawing),
    undefined,
    drawing.tableStyles,
  );

  const [left, bottom, right, top] = boxOf(drawing.entities) ?? [0, 0, 1, 1];

  const [minX, minY, maxX, maxY] = [capped(left), capped(bottom), capped(right), capped(top)];

  const height = capped(Math.max(maxY - minY, (maxX - minX) / ASPECT, 1) * 1.1);

  return {
    center: [dxfDouble((minX + maxX) / 2), dxfDouble((minY + maxY) / 2)],
    height: dxfDouble(height),
    aspect: dxfDouble(ASPECT),
  };
}
