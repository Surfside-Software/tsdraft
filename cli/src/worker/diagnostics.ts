// Places diagnostics on the drawing and runs the optional text, dimension and intent
// checks supported by the library the drawing loaded.
import { readFileSync } from "node:fs";
import type { Diagnostic, DimensionWarning, Drawing, Intent, TextWarning } from "tsdraft";
import type { Box, BuildDiagnostic } from "../state.ts";
import { fitted, framed } from "../framed.ts";
import { LEFT_OUT } from "../omit.ts";
import type { TextCheck } from "./protocol.ts";
import type { GivenXrefs, TextOptions, Library, CoreLibrary } from "./library.ts";
import { withPath } from "./errors.ts";
import { viewportBox, shownLayers } from "./summaries.ts";

/**
 * The spacing of 32-bit floats at a size, which has 24 significant bits. `Math.log2` may round up
 * to the next power of two just under one, so the power is checked against the size itself.
 */
function floatStep(size: number): number {
  if (!(size > 0) || !Number.isFinite(size)) return 0;
  let power = Math.floor(Math.log2(size));

  if (2 ** power > size) power--;
  else if (2 ** (power + 1) <= size) power++;

  return 2 ** (power - 23);
}

/** Errors before warnings, each in the order found. */
export const errorsBefore = (a: { severity: string }, b: { severity: string }) =>
  Number(a.severity === "warning") - Number(b.severity === "warning");

/** A warning with the kind of the entity it names, in its layout or in model space. */
const withKind =
  (drawing: Drawing) =>
  (warning: TextWarning | DimensionWarning): BuildDiagnostic => {
    const entities =
      warning.layout === undefined
        ? drawing.entities
        : drawing.layouts?.find((l) => l.name === warning.layout)?.entities;

    const kind = warning.entity === undefined ? undefined : entities?.[warning.entity]?.kind;

    return withPath(kind === undefined ? warning : { ...warning, kind });
  };

/** The width in pixels a picture is judged at when the request names none: the command's own. */
const PICTURE_WIDTH = 1600;

/**
 * The warning of a picture written in the drawing's own coordinates, `svg`, whose drawing reaches
 * from `min` to `max`, when single precision steps there by more than half a pixel. A renderer
 * keeps numbers in single precision, whose step at the farthest coordinate is the spacing of
 * 32-bit floats there. A pixel is the picture's width over the width its PNG is drawn, as `toPNG`
 * fits it to `width`; past half of one, lines may draw out of place and texts on top of each other.
 * `older` is a view a copy of tsdraft that writes every picture in the drawing's coordinates drew.
 */
export function farFromOrigin(
  min: readonly number[],
  max: readonly number[],
  svg: string,
  width = PICTURE_WIDTH,
  older = false,
): BuildDiagnostic[] {
  const reach = Math.max(...[...min, ...max].map(Math.abs));
  const drawn = fitted(svg, width);
  const pixel = drawn.across / drawn.width;
  const step = floatStep(reach);

  if (!(step > pixel / 2)) return [];
  const far = Math.round(reach).toLocaleString("en-US");
  const size = Number(pixel.toPrecision(2));

  const why = `A renderer keeps the picture's numbers in single precision, whose step there is ${step}, more than half a pixel: its PNG is ${drawn.width} pixels across, each ${size}, so lines may draw out of place and texts on top of each other`;

  return [
    {
      rule: "picture-far-from-origin",
      severity: "warning",
      message: older
        ? `The copy of tsdraft this drawing imports writes a view in the drawing's own coordinates, and this one is ${far} from the origin. ${why}. Update it: a newer copy writes a view from its own corner`
        : `Model space reaches ${far} from the origin, and its whole picture is written in the drawing's own coordinates. ${why}. Look at a closer view of the part you need, which is written from its own corner`,
      bounds: { min: [min[0] ?? 0, min[1] ?? 0], max: [max[0] ?? 0, max[1] ?? 0] },
    },
  ];
}

/**
 * Whether a copy of tsdraft writes a view of model space from its own corner, which a copy from
 * before it does not: it draws a view of an empty drawing of its own and reads where the picture
 * starts. It reads nothing of the build's drawing, and a throw is taken as yes, so it never warns
 * where it cannot tell and never fails a build.
 */
export function writesViewsNearOrigin(library: Library): boolean {
  try {
    const empty: Drawing = {
      format: 0,
      units: "ft",
      dxf: "R2018",
      layers: [{ name: "0", color: 7 }],
      entities: [],
    };

    return /viewBox="0 /.test(String(library.toSVG(empty, { view: [1, 1, 2, 2] })));
  } catch {
    return true;
  }
}

/** Adds the kind, layer and box of the entity a diagnostic is about. */
export function aboutEntity(
  library: Library,
  drawing: Drawing,
  referenced: GivenXrefs,
  found: Diagnostic,
): BuildDiagnostic {
  const d = withPath(found);

  const layout =
    d.layout === undefined ? undefined : drawing.layouts?.find((l) => l.name === d.layout);

  if (d.viewport !== undefined) {
    // A viewport's box is its rectangle on the sheet.
    const rectangle = layout && viewportBox(library, drawing, layout, d.viewport)?.rectangle;

    return rectangle ? { ...d, bounds: rectangle } : d;
  }

  // An entity of a block is counted in its block, and its box is in the block's coordinates.
  // One of a layout is counted on its layout, and its box is on the sheet.
  const entities =
    d.block !== undefined
      ? (drawing.blocks?.find((b) => b.name === d.block)?.entities ?? [])
      : d.layout !== undefined
        ? (layout?.entities ?? [])
        : drawing.entities;

  const entity = d.entity === undefined ? undefined : entities[d.entity];

  if (!entity || entity === LEFT_OUT) return d;
  // toSVG works out the box, so it agrees with the drawing's extents and the picture. An entity
  // on a layer that is off, frozen or not plotted still has a box.
  const one = { ...drawing, layers: shownLayers(drawing), entities: [entity] };
  const { min, max } = framed(library.toSVG(one, { margin: 0, xrefs: referenced }));
  const bounds: Box = { min, max };

  return { ...d, kind: entity.kind, layer: entity.layer, bounds };
}

/**
 * What `inspectText` warns of in the drawing's text as it plots, each with the kind of the
 * entity that draws the text. A warning brings its own box. It is never the reason a build
 * fails: a drawing made by hand that it cannot read has no such warnings.
 */
export function textWarnings(
  library: Library,
  drawing: Drawing,
  referenced: GivenXrefs,
  drawNoPlot: boolean,
  checked: Omit<TextOptions, "drawNoPlot" | "xrefs"> = {},
): BuildDiagnostic[] {
  try {
    const { over, leaderLayers, ...rest } = checked;
    const options: TextOptions = { drawNoPlot, xrefs: referenced, ...rest };
    // A copy of tsdraft from before `over` or `leaderLayers` never reads them: each given is read
    // through a getter, so one it never asks for is said to be unchecked.
    const unread = new Map<string, string>();

    for (const [name, value, flag] of [
      ["over", over, "--over"],
      ["leaderLayers", leaderLayers, "--leader-layers"],
    ] as const) {
      if (value === undefined) continue;
      unread.set(name, flag);

      Object.defineProperty(options, name, {
        enumerable: true,
        get: () => {
          unread.delete(name);

          return value;
        },
      });
    }

    const found = library.inspectText?.(drawing, options) ?? [];

    const unchecked = [...unread.values()].map((flag): BuildDiagnostic => ({
      rule: "text-check-capped",
      severity: "warning",
      message: `The copy of tsdraft this drawing imports reads no ${flag}, so the text was not held to it. Update it`,
    }));

    const warnings = found.map(withKind(drawing));

    return [...warnings, ...unchecked];
  } catch (thrown) {
    // With checks asked for, a check that could not run says so.
    if (Object.keys(checked).length === 0) return [];
    const reason = thrown instanceof Error ? thrown.message : String(thrown);

    return [
      {
        rule: "text-check-capped",
        severity: "warning",
        message: `inspectText stopped with an error, so the text was not checked: ${reason}`,
      },
    ];
  }
}

/**
 * What `--ratio`, `--over`, `--over-skip` and `--leader-layers` give `inspectText`, with the file
 * drawn over read with geometry by the command's own copy of tsdraft, or the one warning that
 * says why the text was not held to them: a ratio the library refuses, or a file it cannot read.
 */
export async function textCheckOptions(
  drawing: Drawing,
  check: TextCheck | undefined,
): Promise<
  { readonly options: Omit<TextOptions, "drawNoPlot" | "xrefs"> } | { problem: BuildDiagnostic }
> {
  if (check === undefined) return { options: {} };
  // SAFETY: the command's own copy of tsdraft has each function Library names.
  const library = (await import("tsdraft")) as CoreLibrary;

  try {
    const scale =
      check.ratio === undefined ? undefined : { ratio: check.ratio, units: drawing.units };

    const over =
      check.over === undefined
        ? undefined
        : {
            read: await library.readDXF(readFileSync(check.over), { geometry: true }),
            ...(check.overSkip !== undefined && { skipLayers: check.overSkip }),
          };

    return {
      options: {
        ...(scale !== undefined && { scale }),
        ...(over !== undefined && { over }),
        ...(check.leaderLayers !== undefined && { leaderLayers: check.leaderLayers }),
      },
    };
  } catch (thrown) {
    const reason = thrown instanceof Error ? thrown.message : String(thrown);

    return {
      problem: {
        rule: "text-check-capped",
        severity: "warning",
        message: `The text was not checked, since --over could not be read: ${reason}`,
      },
    };
  }
}

/**
 * What `inspectDimensions` warns of in what the drawing's dimensions measure, each with the kind
 * of the dimension, on the same terms as `textWarnings`.
 */
export function dimensionWarnings(
  library: Library,
  drawing: Drawing,
  referenced: GivenXrefs,
  drawNoPlot: boolean,
): BuildDiagnostic[] {
  try {
    const found = library.inspectDimensions?.(drawing, { drawNoPlot, xrefs: referenced }) ?? [];

    return found.map(withKind(drawing));
  } catch {
    return [];
  }
}

/**
 * What `checkIntent` warns of where the drawing does not hold to the file's export `intent`,
 * each with the kind of the entity it names. A warning brings its own box. It is never the
 * reason a build fails. A copy of tsdraft from before `checkIntent`, or a throw from it, gives
 * one warning that the intent was not checked.
 */
export function intentWarnings(
  library: Library,
  drawing: Drawing,
  intent: Intent,
): BuildDiagnostic[] {
  if (library.checkIntent === undefined) {
    return [
      {
        rule: "intent-unchecked",
        severity: "warning",
        message:
          "The copy of tsdraft this drawing imports has no checkIntent, so the export `intent` was not checked. Update it",
      },
    ];
  }

  try {
    return library.checkIntent(drawing, intent).map((warning) => {
      const kind =
        warning.entity === undefined ? undefined : drawing.entities?.[warning.entity]?.kind;

      return withPath(kind === undefined ? warning : { ...warning, kind });
    });
  } catch (thrown) {
    const reason = thrown instanceof Error ? thrown.message : String(thrown);

    return [
      {
        rule: "intent-unchecked",
        severity: "warning",
        message: `checkIntent stopped with an error, so the export \`intent\` was not checked: ${reason}`,
      },
    ];
  }
}
