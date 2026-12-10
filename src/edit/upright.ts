import type { Point } from "../drawing.ts";
import { byName } from "../extents.ts";
import { isTooLarge } from "../format.ts";
import { layerKey } from "../layers.ts";
import { placer } from "../paragraphs.ts";
import { byHandle, handleKey, type DrawingRead } from "../read/model.ts";
import { layoutMtext } from "../read/mtext.ts";
import { sheetShows, viewportToPaper } from "../read/questions.ts";
import { indexRead } from "./reach.ts";

/**
 * Half turns for model text and paragraphs shown upside down through a viewport, by its handle.
 * Use the new twist if the edit changes it. Text inside an insert is left alone.
 */
export function uprightTurns(
  read: DrawingRead,
  { viewport, twist }: { readonly viewport: string; readonly twist?: number },
): { handle: string; transform: { about: Point; rotate: 180 } }[] {
  const turns: ReturnType<typeof uprightTurns> = [];
  const key = handleKey(viewport);

  if (key === undefined) return turns;
  const { byHandle: handles } = indexRead(read);

  for (const layout of read.layouts) {
    const found = layout.viewports.find((v) => handleKey(v.handle) === key);

    if (found === undefined) continue;
    const view = twist === undefined ? found : { ...found, twist };
    const map = viewportToPaper(view);
    const [a, b, , , px, py] = map;
    const det = a * a + b * b;

    if (
      !map.every(Number.isFinite) ||
      !Number.isFinite(det) ||
      !Number.isFinite(1 / det) ||
      ![(a * px + b * py) / det, (a * py - b * px) / det].every(Number.isFinite) ||
      view.center.some(isTooLarge) ||
      view.viewCenter.some(isTooLarge)
    )
      return turns;
    const viewTwist = view.twist;
    const sheet = { ...layout, viewports: [view] };
    const shown = sheetShows({ ...read, layouts: [sheet] }, sheet.name);
    const styles = byName(read.textStyles);

    for (const { viewport: i, handle, box } of shown?.entities ?? []) {
      if (i === undefined || handle === undefined) continue;
      const at = byHandle(handles, handle);

      if (at?.kind !== "entity" || at.space.kind !== "model") continue;
      const { entity } = at;

      if (entity.kind !== "text" && entity.kind !== "mtext") continue;
      const turn = (entity.rotation + viewTwist) % 360;
      const angle = turn < 0 ? turn + 360 : turn;

      if (!(angle > 90 + 1e-9 && angle < 270 + 1e-9)) continue;

      if (entity.kind === "mtext") {
        const {
          frame: [left, bottom, right, top],
        } = layoutMtext(entity, styles.get(layerKey(entity.style)));

        // A second column does not widen the frame of the first.
        const about = placer(entity)(left + (entity.width || right - left) / 2, (bottom + top) / 2);
        turns.push({ handle, transform: { about, rotate: 180 } });

        continue;
      }

      if (entity.backward || entity.upsideDown) continue;
      // The center of the mapped box is the image of its model-space center.
      const [x0, y0, x1, y1] = box;
      const x = (x0 + x1) / 2 - px;
      const y = (y0 + y1) / 2 - py;
      turns.push({
        handle,
        transform: { about: [(a * x + b * y) / det, (a * y - b * x) / det], rotate: 180 },
      });
    }

    break;
  }

  return turns;
}
