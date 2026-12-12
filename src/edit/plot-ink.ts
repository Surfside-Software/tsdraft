// The pen a sheet's color-dependent plot style assigns to each ACI index.
// Read only its color and screening. No lineweight, pattern or dither simulation.
import { isNumber } from "../guards.ts";
import { adler32, inflate } from "../raster.ts";
import { PLOT_STYLE_TABLES } from "../papers.ts";
import { plottedColor } from "../svg.ts";
import type { Rgb } from "../drawing.ts";
import { QUESTION_LIMITS, sheetWithin } from "../read/questions.ts";
import type { DrawingRead } from "../read/model.ts";
import type { Added } from "./added.ts";
import type { EditDiagnostic, LintEditOptions } from "./lint.ts";

/** Gray 0 is black and 255 is white. Keep at least a fifth of black ink. */
export const MAX_PLOT_GRAY = 204;

const SIGNATURE = "PIAFILEVERSION_2.0,CTBVER1,compress\r\npmzlibcodec";
const HEADER = 60;
const MAX_BYTES = 1_048_576;
const MAX_TEXT = 2_097_152;

function content(bytes: Uint8Array): string | undefined {
  if (!(bytes instanceof Uint8Array) || bytes.length <= HEADER || bytes.length > MAX_BYTES)
    return undefined;
  const text = new TextDecoder("latin1");

  if (text.decode(bytes.subarray(0, 48)) !== SIGNATURE) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, HEADER);
  const size = view.getUint32(52, true);
  const body = bytes.subarray(HEADER);

  if (
    !size ||
    size > MAX_TEXT ||
    view.getUint32(56, true) !== body.length ||
    view.getUint32(48, true) !== adler32(body)
  )
    return undefined;
  const plain = inflate(body, size);

  return plain?.length === size ? text.decode(plain) : undefined;
}

function gray([r, g, b]: Rgb): number {
  return Math.floor((299 * r + 587 * g + 114 * b) / 1000);
}

function rgb(value: number): Rgb {
  return [(value >>> 16) & 255, (value >>> 8) & 255, value & 255];
}

function plottedGray(table: string, index: number): number {
  return gray(rgb(Number.parseInt(plottedColor(table, index).slice(1), 16)));
}

interface Pen {
  color?: number;
  color_policy?: number;
  screen?: number;
}

/** The color policy's low bits control dither, grayscale and an explicit
 * pen color. On paper, screening blends the resulting gray toward white. */
function penGray(pen: Pen, index: number): number | undefined {
  const { screen, color, color_policy: policy } = pen;

  if (
    screen === undefined ||
    screen < 0 ||
    screen > 100 ||
    policy === undefined ||
    policy < 0 ||
    policy > 7
  )
    return undefined;
  let shade: number;

  if ((policy & 4) !== 0) {
    if (color === undefined || color < -2147483648 || color > 4294967295 || color >>> 24 !== 255)
      return undefined;
    shade = gray(rgb(color));
  } else shade = plottedGray(policy & 2 ? "Grayscale.ctb" : "acad.ctb", index);

  return Math.round(255 - ((255 - shade) * screen) / 100);
}

/** The zero-based records of plot_style, one per color. A string in this
 * format starts with a quote and runs to the end of its line. Never interpret
 * a brace, a field or a section name inside that text as structure. */
export function tableGrays(bytes: Uint8Array): ReadonlyMap<number, number> | undefined {
  const data = content(bytes);

  if (data === undefined) return undefined;
  const grays = new Map<number, number>();
  const seen = new Set<number>();
  let section: string | undefined;
  let styles = false;
  let depth = 0;
  let index = 0;
  let pen: Pen | undefined;

  for (const row of data.split("\n")) {
    const line = row.trim();

    if (!line) continue;

    if (line === "}") {
      if (depth === 0) return undefined;

      if (depth === 2 && pen) {
        const shade = penGray(pen, index);

        if (shade !== undefined) grays.set(index, shade);
        pen = undefined;
      }

      depth--;

      if (!depth) section = undefined;
      continue;
    }

    const equals = line.indexOf("=");

    if (equals < 0) {
      if (!line.endsWith("{") || depth >= 8) return undefined;
      const name = line.slice(0, -1).trim();

      if (depth === 0) {
        section = name;

        if (name === "plot_style") {
          if (styles) return undefined;
          styles = true;
        }
      } else if (section === "plot_style") {
        if (depth !== 1 || !/^\d{1,3}$/.test(name)) return undefined;
        index = Number(name) + 1;

        if (index > 255 || seen.has(index)) return undefined;
        seen.add(index);
        pen = {};
      }

      depth++;
      continue;
    }

    if (!pen) continue;
    const field = line.slice(0, equals).trim();

    if (field !== "color" && field !== "color_policy" && field !== "screen") continue;
    const value = line.slice(equals + 1).trim();

    if (!/^-?\d{1,10}$/.test(value) || pen[field] !== undefined) return undefined;
    pen[field] = Number(value);
  }

  return depth === 0 && grays.size ? grays : undefined;
}

/** Look up each project table at most once. A bad replacement of a built-in
 * table is unknown too, since the project might plot it differently. */
export function plotGrays(files: Readonly<Record<string, Uint8Array>> | undefined) {
  const tables = new Map<string, ReadonlyMap<number, number> | undefined>();

  const given = new Map<string, Uint8Array>();

  for (const [name, bytes] of Object.entries(files ?? {})) {
    const key = name.toLowerCase();
    given.set(key, given.has(key) ? new Uint8Array() : bytes);
  }

  const known = new Map(PLOT_STYLE_TABLES.map((name) => [name.toLowerCase(), name]));

  return (name: string, color: number | Rgb): number | undefined => {
    if (!isNumber(color)) return gray(color);
    const key = name.toLowerCase();

    if (given.has(key)) {
      if (!tables.has(key) && tables.size < 16) tables.set(key, tableGrays(given.get(key)!));

      return tables.get(key)?.get(color);
    }

    const table = known.get(key);

    if (table !== undefined) return plottedGray(table, color);
    const percent = /^screening (25|50|75)%\.ctb$/.exec(key)?.[1];

    return percent === undefined
      ? undefined
      : Math.round(255 - ((255 - plottedGray("acad.ctb", color)) * Number(percent)) / 100);
  };
}

/** Check the layers and overrides that a visible addition actually plots
 * through. At most one light-ink warning per addition per layout, even for
 * an insert with many light strokes or a layer seen in several viewports. */
export function checkPlotInk(
  read: DrawingRead,
  added: Added,
  options: LintEditOptions,
  report: (d: EditDiagnostic) => void,
): void {
  if (!read.layouts.length || !added.spaces.length) return;
  const maximum = options.maxPlotGray ?? MAX_PLOT_GRAY;

  const warn = (message: string, handle?: string) =>
    report({
      rule: "edit-addition-layer",
      severity: "warning",
      message,
      ...(handle !== undefined && { handle }),
    });

  if (!isNumber(maximum) || !(maximum >= 0 && maximum <= 255)) {
    warn("Screening was not checked. Give maxPlotGray from 0 (black) to 255 (white)");

    return;
  }

  const handles = new Map<string, string>();

  for (const space of added.spaces) {
    for (const e of space.entities) {
      if (e.handle === undefined) continue;
      handles.set(e.handle, e.handle);

      if (e.kind === "insert") {
        for (const a of e.attributes ?? [])
          if (a.handle !== undefined) handles.set(a.handle, e.handle);
      }
    }
  }

  if (!handles.size) return;
  const measure = plotGrays(options.plotStyleTables);
  // The spatial query has its own limits per layout. Bound the whole edit,
  // including repeated model indexes and empty viewports on many sheets.
  let room = QUESTION_LIMITS.work;

  const charge = (cost: number): boolean => {
    room -= cost;

    return room >= 0;
  };

  for (const sheet of read.layouts) {
    const name = JSON.stringify(sheet.name);
    const path = sheet.plotStyleTable || "acad.ctb";
    const table = path.split(/[\\/]/).pop() || path;
    room -=
      read.layouts.length +
      (read.model.entities?.length ?? 0) +
      sheet.viewports.length +
      name.length +
      path.length;

    if (room <= 0) {
      warn(
        `Screening was not checked from layout ${name} onward. The plot check reached its limit`,
      );

      return;
    }

    let shown;

    try {
      shown = sheetWithin(read, sheet.name, charge);
    } catch {
      // A sheet the preview can't measure must never stop the writer.
      warn(`Screening was not checked from layout ${name} onward. The sheet could not be measured`);

      return;
    }

    if (!shown) continue;
    const pale = new Map<string, { gray: number; layer: string }>();
    let unchecked = false;

    for (const entity of shown.entities) {
      const source = entity.through[0] ?? entity.handle;
      const handle = source === undefined ? undefined : handles.get(source);

      if (handle === undefined) continue;
      const value = measure(table, entity.color);

      if (value === undefined) {
        if (!unchecked)
          warn(
            `Screening was not checked for every addition on layout ${name}. The plot style table ${JSON.stringify(table)} is missing or cannot be read for that color`,
            handle,
          );
        unchecked = true;
        continue;
      }

      if (value > (pale.get(handle)?.gray ?? maximum))
        pale.set(handle, { gray: value, layer: entity.layer });
    }

    for (const [handle, pen] of pale) {
      const id = added.plan.marked.get(handle)?.id ?? handle;
      warn(
        `The addition ${id} on layer ${JSON.stringify(pen.layer)} plots too lightly on layout ${name} with ${JSON.stringify(table)}. Its gray is ${pen.gray} of 255, above the limit of ${maximum}`,
        handle,
      );
    }

    if (shown.capped) {
      warn(
        `Screening was not checked for every addition from layout ${name} onward. The plot check reached its limit`,
      );

      return;
    }
  }
}
