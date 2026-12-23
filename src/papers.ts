// The paper a layout may have, and the plot style tables its page setup may name. This is the
// one list of each: `lint`, the writers and `toSVG` all read it.
import type { PaperUnit } from "./paper.ts";

/** What tsdraft knows of a paper size. */
export interface PaperInfo {
  /** The name the leading CAD app stores for the size in a page setup for `DWG To PDF.pc3`. */
  readonly media: string;
  /** The unit of the size, and of everything drawn on a layout of this paper. */
  readonly units: PaperUnit;
  /** The width across the layout in paper units. */
  readonly width: number;
  readonly height: number;
  /**
   * The medium as the plotter holds it, which the page setup stores: its width and height, and
   * the plot's rotation on it, as DXF group 73 holds it. 0 plots the layout as it is, on a medium
   * as wide as the layout. 1 turns it a quarter turn onto a medium held upright, as the leading CAD
   * app's own landscape page setup on that medium does, and the PDF shows
   * the page turned back, landscape.
   */
  readonly medium: {
    readonly width: number;
    readonly height: number;
    readonly rotation: 0 | 1;
  };
  /**
   * The part of the sheet the plotter prints on, as its lower-left and upper-right corners
   * from the sheet's lower-left corner: `[left, bottom, right, top]`. A full-bleed size prints
   * to every edge.
   */
  readonly printable: readonly [left: number, bottom: number, right: number, top: number];
}

// The names a reader can recover from a page setup. A plotter may substitute another size
// if the media name is not exact. Some sizes have only an upright medium, so their landscape
// layouts turn the plot a quarter turn.
const sizes = {
  "ARCH A": paper("in", "ARCH_full_bleed_A_(12.00_x_9.00_Inches)", 12, 9),
  "ARCH B": paper("in", "ARCH_full_bleed_B_(18.00_x_12.00_Inches)", 18, 12),
  "ARCH C": paper("in", "ARCH_full_bleed_C_(24.00_x_18.00_Inches)", 24, 18),
  "ARCH D": paper("in", "ARCH_full_bleed_D_(36.00_x_24.00_Inches)", 36, 24),
  "ARCH E": paper("in", "ARCH_full_bleed_E_(36.00_x_48.00_Inches)", 48, 36, 1),
  "ANSI A": paper("in", "ANSI_full_bleed_A_(11.00_x_8.50_Inches)", 11, 8.5),
  "ANSI B": paper("in", "ANSI_full_bleed_B_(17.00_x_11.00_Inches)", 17, 11),
  "ANSI C": paper("in", "ANSI_full_bleed_C_(22.00_x_17.00_Inches)", 22, 17),
  "ANSI D": paper("in", "ANSI_full_bleed_D_(34.00_x_22.00_Inches)", 34, 22),
  "ARCH A portrait": paper("in", "ARCH_full_bleed_A_(9.00_x_12.00_Inches)", 9, 12),
  "ARCH B portrait": paper("in", "ARCH_full_bleed_B_(12.00_x_18.00_Inches)", 12, 18),
  "ARCH C portrait": paper("in", "ARCH_full_bleed_C_(18.00_x_24.00_Inches)", 18, 24),
  "ARCH D portrait": paper("in", "ARCH_full_bleed_D_(24.00_x_36.00_Inches)", 24, 36),
  "ARCH E portrait": paper("in", "ARCH_full_bleed_E_(36.00_x_48.00_Inches)", 36, 48),
  "ANSI A portrait": paper("in", "ANSI_full_bleed_A_(8.50_x_11.00_Inches)", 8.5, 11),
  "ANSI B portrait": paper("in", "ANSI_full_bleed_B_(11.00_x_17.00_Inches)", 11, 17),
  "ANSI C portrait": paper("in", "ANSI_full_bleed_C_(17.00_x_22.00_Inches)", 17, 22),
  "ANSI D portrait": paper("in", "ANSI_full_bleed_D_(22.00_x_34.00_Inches)", 22, 34),
  "ARCH E1": paper("in", "ARCH_full_bleed_E1_(30.00_x_42.00_Inches)", 42, 30, 1),
  "ARCH E1 portrait": paper("in", "ARCH_full_bleed_E1_(30.00_x_42.00_Inches)", 30, 42),
  "ANSI E": paper("in", "ANSI_full_bleed_E_(34.00_x_44.00_Inches)", 44, 34, 1),
  "ANSI E portrait": paper("in", "ANSI_full_bleed_E_(34.00_x_44.00_Inches)", 34, 44),
  "ANSI F": paper("in", "ANSI_full_bleed_F_(28.00_x_40.00_Inches)", 40, 28, 1),
  "ANSI F portrait": paper("in", "ANSI_full_bleed_F_(28.00_x_40.00_Inches)", 28, 40),
  "ISO A0": paper("mm", "ISO_full_bleed_A0_(841.00_x_1189.00_MM)", 1189, 841, 1),
  "ISO A0 portrait": paper("mm", "ISO_full_bleed_A0_(841.00_x_1189.00_MM)", 841, 1189),
  "ISO A1": paper("mm", "ISO_full_bleed_A1_(841.00_x_594.00_MM)", 841, 594),
  "ISO A1 portrait": paper("mm", "ISO_full_bleed_A1_(594.00_x_841.00_MM)", 594, 841),
  "ISO A2": paper("mm", "ISO_full_bleed_A2_(594.00_x_420.00_MM)", 594, 420),
  "ISO A2 portrait": paper("mm", "ISO_full_bleed_A2_(420.00_x_594.00_MM)", 420, 594),
  "ISO A3": paper("mm", "ISO_full_bleed_A3_(420.00_x_297.00_MM)", 420, 297),
  "ISO A3 portrait": paper("mm", "ISO_full_bleed_A3_(297.00_x_420.00_MM)", 297, 420),
  "ISO A4": paper("mm", "ISO_full_bleed_A4_(297.00_x_210.00_MM)", 297, 210),
  "ISO A4 portrait": paper("mm", "ISO_full_bleed_A4_(210.00_x_297.00_MM)", 210, 297),
  "ISO A5": paper("mm", "ISO_full_bleed_A5_(210.00_x_148.00_MM)", 210, 148),
  "ISO A5 portrait": paper("mm", "ISO_full_bleed_A5_(148.00_x_210.00_MM)", 148, 210),
} as const satisfies Readonly<Record<string, PaperInfo>>;

/**
 * Full-bleed papers for the leading CAD app's `DWG To PDF.pc3`. The base names give landscape
 * sheets. Append ` portrait` for upright sheets. Common printer names share the same paper
 * as their ANSI or ISO equivalents, which come first so readers return the standard name.
 */
export const PAPERS = {
  ...sizes,
  Letter: sizes["ANSI A"],
  "Letter portrait": sizes["ANSI A portrait"],
  Tabloid: sizes["ANSI B"],
  "Tabloid portrait": sizes["ANSI B portrait"],
  Ledger: sizes["ANSI B"],
  "Ledger portrait": sizes["ANSI B portrait"],
  A0: sizes["ISO A0"],
  "A0 portrait": sizes["ISO A0 portrait"],
  A1: sizes["ISO A1"],
  "A1 portrait": sizes["ISO A1 portrait"],
  A2: sizes["ISO A2"],
  "A2 portrait": sizes["ISO A2 portrait"],
  A3: sizes["ISO A3"],
  "A3 portrait": sizes["ISO A3 portrait"],
  A4: sizes["ISO A4"],
  "A4 portrait": sizes["ISO A4 portrait"],
  A5: sizes["ISO A5"],
  "A5 portrait": sizes["ISO A5 portrait"],
} as const;

/** A layout of the given size, on a medium the plot turns `rotation` onto. */
function paper<U extends PaperUnit, M extends string, W extends number, H extends number>(
  units: U,
  media: M,
  width: W,
  height: H,
  rotation: 0 | 1 = 0,
) {
  const medium =
    rotation === 0 ? { width, height, rotation } : { width: height, height: width, rotation };

  return { media, units, width, height, medium, printable: [0, 0, width, height] } as const;
}

/** The name of a paper a layout may have. */
export type Paper = keyof typeof PAPERS;

/** What tsdraft knows of a paper, or undefined for a name that is not in `PAPERS`. */
export function paperInfo(name: string): PaperInfo | undefined {
  return isPaper(name) ? PAPERS[name] : undefined;
}

function isPaper(name: string): name is Paper {
  return Object.hasOwn(PAPERS, name);
}

/**
 * The plot style tables a layout's page setup may name, which are color-dependent tables that
 * the leading CAD app installs. `monochrome.ctb` plots every color in black, `acad.ctb` each in its
 * own color, `Grayscale.ctb` each in a gray of its own, and `DWF Virtual Pens.ctb` each in the
 * color of its pen. Each but `DWF Virtual Pens.ctb` plots a line at the lineweight it has; that one
 * plots every line 0.254 mm wide.
 */
export const PLOT_STYLE_TABLES = [
  "monochrome.ctb",
  "acad.ctb",
  "Grayscale.ctb",
  "DWF Virtual Pens.ctb",
] as const;

/** The name of a plot style table a layout may have. */
export type PlotStyleTable = (typeof PLOT_STYLE_TABLES)[number];

/** The plot style table of a layout that names none. */
export const DEFAULT_PLOT_STYLE_TABLE: PlotStyleTable = "monochrome.ctb";

/** The plotter of every layout's page setup, by the name of its configuration file. */
export const PLOTTER = "DWG To PDF.pc3";

const MM_PER_INCH = 25.4;

/**
 * A paper length in millimetres as the leading CAD app holds it in a page setup: the nearest number
 * that fits in four bytes, which for 36 inches is 914.4000244140625.
 */
export function paperMillimetres(length: number, units: PaperUnit): number {
  return Math.fround(units === "in" ? length * MM_PER_INCH : length);
}

/**
 * The strip the plotter keeps clear at each edge of the medium, `[left, bottom, right, top]` in
 * the paper's units, as the page setup holds them: in the medium's own orientation. A plot
 * turned onto a medium held upright puts the layout's bottom edge on the medium's left and the
 * layout's left edge at the medium's top.
 */
export function mediumMargins(
  paper: PaperInfo,
): readonly [left: number, bottom: number, right: number, top: number] {
  const [left, bottom, right, top] = paper.printable;
  const margins = [left, bottom, paper.width - right, paper.height - top] as const;

  if (paper.medium.rotation === 0) return margins;

  return [margins[1], margins[2], margins[3], margins[0]];
}

/** A length a page setup holds in millimetres, in the paper's units. */
export function fromMillimetres(length: number, units: PaperUnit): number {
  return units === "in" ? length / MM_PER_INCH : length;
}
