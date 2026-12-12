// Empty areas of a plotted sheet, in the paper coordinates of its layout.
import type { SheetCoverage } from "./state.ts";

/**
 * The largest rectangle of clear cells. For each possible bottom row, grow upwards.
 * Once a column has ink in this band it stays out. The grid has at most 48 rows.
 */
function largest(grid: Uint8Array[], columns: number) {
  const rows = grid.length;
  let best;
  let area = 0;

  for (let bottom = 0; bottom < rows; bottom++) {
    const blocked = new Uint8Array(columns);

    for (let top = bottom + 1; top <= rows; top++) {
      let left = 0;

      for (let x = 0; x < columns; x++) {
        if (grid[top - 1]![x]) blocked[x] = 1;

        if (blocked[x]) {
          left = x + 1;
          continue;
        }

        const width = x + 1 - left;
        const height = top - bottom;

        if (width < Math.min(columns, 3) || height < Math.min(rows, 3)) continue;

        if (width * height <= area) continue;
        area = width * height;
        best = { left, bottom, right: x + 1, top, area };
      }
    }
  }

  return best;
}

/**
 * Measure the whole layout on white paper, from the pixels the renderer already drew.
 * A single stroke can make an otherwise clear block unusable, so count every cell it touches.
 */
export function sheetCoverage(
  pixels: Uint8Array,
  width: number,
  height: number,
  across: number,
  down: number,
): SheetCoverage {
  const scale = 48 / Math.max(across, down);
  const columns = Math.min(width, Math.max(1, Math.round(across * scale)));
  const rows = Math.min(height, Math.max(1, Math.round(down * scale)));
  const grid = Array.from({ length: rows }, () => new Uint8Array(columns));
  let occupied = 0;

  for (let row = 0; row < rows; row++) {
    const cells = grid[row]!;
    const y0 = Math.round(((rows - row - 1) * height) / rows);
    const y1 = Math.round(((rows - row) * height) / rows);

    for (let col = 0; col < columns; col++) {
      const x0 = Math.round((col * width) / columns);
      const x1 = Math.round(((col + 1) * width) / columns);

      scan: for (let y = y0; y < y1; y++) {
        for (let i = 4 * (y * width + x0); i < 4 * (y * width + x1); i += 4) {
          if (pixels[i]! >= 245 && pixels[i + 1]! >= 245 && pixels[i + 2]! >= 245) continue;
          cells[col] = 1;
          occupied++;
          break scan;
        }
      }
    }
  }

  const percent = (area: number) => Math.round((1000 * area) / (columns * rows)) / 10;

  const point = (x: number, y: number): [number, number] => [
    Number(((x * across) / columns).toFixed(6)),
    Number(((y * down) / rows).toFixed(6)),
  ];

  const empty = [];

  for (let i = 0; i < 3; i++) {
    const rect = largest(grid, columns);

    if (!rect || rect.area < columns * rows * 0.03) break;
    const { left, bottom, right, top } = rect;
    empty.push({ min: point(left, bottom), max: point(right, top), percent: percent(rect.area) });

    for (let row = bottom; row < top; row++) grid[row]!.fill(1, left, right);
  }

  return { columns, rows, occupiedPercent: percent(occupied), empty };
}
