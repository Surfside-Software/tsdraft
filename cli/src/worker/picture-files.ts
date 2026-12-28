// Reads and tracks the shapes, raster images and PDF pages used in pictures.
import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import type { Drawing, DrawingRead } from "tsdraft";
import type { BuildDiagnostic } from "../state.ts";
import { fileVersion } from "../version.ts";
import { isFunction, isNumber, isObject, isString } from "../guards.ts";
import { type ShxFiles, OLDER_SHX, type Library, type CoreLibrary } from "./library.ts";
import { track } from "./imports.ts";

/** The fields of a linetype and of its marks that the worker reads, as the drawing gives each. */
export interface LinetypeFields {
  readonly marks?: unknown;
}

export interface MarkFields {
  readonly file?: unknown;
}

/** The fields of an image or underlay that the worker reads, as the drawing gives each. */
interface PictureEntityFields {
  readonly kind?: unknown;
  readonly path?: unknown;
  readonly pixels?: unknown;
  readonly page?: unknown;
  readonly pageSize?: unknown;
}

/** A page or its PNG can change at either its named path or the target of a link. */
function readPageFile(at: string): Uint8Array | null {
  track(at, fileVersion(at));

  try {
    const real = realpathSync(at);

    if (real !== at) track(real, fileVersion(real));
  } catch {
    // A missing file has no file behind it.
  }

  return readNamed(at);
}

/** A relative PDF path starts at the drawing that places the page, including an attachment. */
export function pageSizesOf(
  library: CoreLibrary,
  file: string,
  read: DrawingRead,
  diagnostics: BuildDiagnostic[],
) {
  const pageSizes: Record<string, Record<string, readonly [number, number]>> = Object.create(null);
  const pdfs = new Map<string, Uint8Array | null>();
  const measured = new Set<string>();

  const spaces = [
    read.model.entities,
    ...read.layouts.map((l) => l.entities),
    ...read.blocks.map((b) => b.entities),
  ];

  for (const list of spaces) {
    for (const e of list ?? []) {
      if (e.kind !== "underlay" || e.hidden || isAbsolute(e.path) || /^[A-Za-z]:/.test(e.path))
        continue;
      // Each page of a PDF is measured once, however many underlays show it.
      const sized = JSON.stringify([e.page, e.path]);

      if (measured.has(sized)) continue;
      measured.add(sized);
      const at = join(dirname(file), e.path.replaceAll("\\", "/"));
      let pdf = pdfs.get(at);

      if (pdf === undefined) pdfs.set(at, (pdf = readPageFile(at)));

      const size = pdf === null ? undefined : library.pdfPageSize(pdf, e.page);

      if (size !== undefined) (pageSizes[e.path] ??= Object.create(null))[e.page] = size;
      else
        diagnostics.push({
          rule: "underlay",
          severity: "warning",
          message: `The picture shows a missing reference because it could not read page ${e.page} of ${at}`,
        });
    }
  }

  return { pageSizes, pdfs };
}

/** The most bytes a shape file is read to, and the shape files of a drawing all told. */
const SHX_FILE_BYTES = 4_000_000;
const SHX_BYTES = 64 << 20;

/**
 * How a copy of tsdraft names shape files: the key it finds a file by, the field of a mark that
 * holds its shape's number, and whether it takes the files as `OLDER_SHX.option`, as a copy from
 * before the SHX names does.
 */
interface ShxNames {
  readonly key: (file: string) => string;
  readonly glyph: string;
  readonly older: boolean;
}

/** How the library names shape files, or undefined for a copy of tsdraft from before shapes. */
function shxNamesOf(library: Library): ShxNames | undefined {
  const key = library.shxFileKey;

  if (isFunction(key)) return { key, glyph: "glyph", older: false };
  const older = library[OLDER_SHX.key];

  return isFunction(older) ? { key: older, glyph: OLDER_SHX.glyph, older: true } : undefined;
}

/**
 * The shape files a drawing's linetypes name, by the name a mark gives, each read once from the
 * folder of the drawing's file, where its name is found as the library's key of a shape file
 * finds it. Each is tracked where it is or would be, so `tsdraft dev` builds again when one is
 * copied there or changes. A file not there, or too long, is left out, and `lint` warns of its
 * shapes. Empty for a copy of tsdraft from before shapes.
 */
export function shxFilesOf(library: Library, drawing: Drawing, file: string): ShxFiles {
  const named = shxNamesOf(library);

  if (named === undefined) return {};
  const { key, glyph } = named;
  const names: string[] = [];

  for (const linetype of Array.isArray(drawing.linetypes) ? drawing.linetypes : []) {
    // A drawing made by hand may hold anything in its lists.
    const given: LinetypeFields | null | undefined = linetype;
    const marks = given?.marks;

    for (const m of Array.isArray(marks) ? marks : []) {
      const mark: MarkFields | null | undefined = m;
      const named = mark?.file;

      if (isObject(mark) && glyph in mark && isString(named)) names.push(named);
    }
  }

  if (names.length === 0) return {};
  const folder = dirname(file);
  // The folder's shape files, each by its key, folded once.
  const found = new Map<string, string>();

  try {
    for (const entry of readdirSync(folder))
      if (/\.shx$/i.test(entry) && !found.has(key(entry))) found.set(key(entry), entry);
  } catch {
    // A folder that cannot be read has no shape files.
  }

  // A record of no prototype, so a file named `__proto__` is a name like any other.
  const files: Record<string, Uint8Array> = Object.create(null);
  // Each spelling a mark gives has an entry, and each file is read once.
  const bytesOf = new Map<string, Uint8Array | undefined>();
  const given = new Set<string>();
  let total = 0;

  for (const name of names) {
    if (given.has(key(name))) continue;
    given.add(key(name));
    const base = name.replaceAll("\\", "/").split("/").at(-1) ?? "";
    const k = key(base);

    if (base === "") continue;

    if (!bytesOf.has(k)) {
      const entry = found.get(k);
      const at = join(folder, entry ?? (/\.shx$/i.test(base) ? base : `${base}.shx`));
      track(at, fileVersion(at));
      let bytes: Uint8Array | undefined;

      if (entry !== undefined) {
        try {
          const stats = statSync(at);
          const size = stats.size;

          // A pipe or a device has no size, and could hold the build forever.
          if (stats.isFile() && size <= SHX_FILE_BYTES && total + size <= SHX_BYTES) {
            total += size;
            bytes = new Uint8Array(readFileSync(at));
          }
        } catch {
          // A file that cannot be read is left out.
        }
      }

      bytesOf.set(k, bytes);
    }

    const bytes = bytesOf.get(k);

    if (bytes !== undefined) files[name] = bytes;
  }

  return named.older ? { [OLDER_SHX.option]: files } : { shx: files };
}

/** The files of a drawing's images, by path, and what is wrong with them. */
interface RasterFiles {
  readonly images: Record<string, Uint8Array> | undefined;
  readonly diagnostics: BuildDiagnostic[];
}

/** The most bytes the files of a drawing's images are read to, all told. */
const RASTER_BYTES = 1 << 30;

/**
 * The bytes of a file a drawing names, or null when there is none. One that is not a plain file,
 * such as a pipe or a device, or is over `RASTER_BYTES`, is not read: it could hold a build
 * forever or fill its memory.
 */
function readNamed(at: string): Uint8Array | null {
  try {
    const found = statSync(at);

    return found.isFile() && found.size <= RASTER_BYTES ? new Uint8Array(readFileSync(at)) : null;
  } catch {
    return null;
  }
}

/**
 * The files of a drawing's images, by each image's path as the drawing gives it, read from the
 * folder of the drawing's file, with what is wrong with each: one that is not there, is not a PNG
 * or a JPEG, or has other pixels than its image gives it, which the picture then draws as its
 * frame and its path, as the leading CAD app draws an image whose file it cannot find. Each is
 * tracked, so `tsdraft dev` builds again when one changes. `budget` counts the bytes read for
 * every drawing of the build, and once it is spent nothing more is read. `xref` names the xref
 * the drawing stands for. Undefined for a copy of tsdraft from before images.
 */
export function rasterFiles(
  library: Library,
  drawing: Drawing,
  file: string,
  budget: { total: number },
  xref?: string,
): RasterFiles {
  if (!isFunction(library.rasterSize)) return { images: undefined, diagnostics: [] };

  const images: Record<string, Uint8Array> = Object.create(null);

  if (budget.total > RASTER_BYTES) return { images, diagnostics: [] };
  const of = xref === undefined ? "" : ` of the xref ${JSON.stringify(xref)}`;
  const diagnostics: BuildDiagnostic[] = [];
  const seen = new Set<string>();

  const lists: unknown[] = [
    drawing.entities,
    ...(Array.isArray(drawing.layouts) ? drawing.layouts.map((l) => l?.entities) : []),
    ...(Array.isArray(drawing.blocks) ? drawing.blocks.map((b) => b?.entities) : []),
  ];

  for (const list of lists) {
    if (!Array.isArray(list)) continue;

    for (const e of list) {
      const entity: unknown = e;

      if (!isObject(entity)) continue;
      const fields: PictureEntityFields = entity;

      if (fields.kind !== "image") continue;
      const { path, pixels } = fields;

      if (!isString(path) || seen.has(path) || isAbsolute(path) || /^[A-Za-z]:/.test(path)) {
        continue;
      }

      seen.add(path);
      const at = join(dirname(file), path.replaceAll("\\", "/"));
      // A link is watched beside the file it leads to, whose change it does not see.
      track(at, fileVersion(at));

      try {
        const real = realpathSync(at);

        if (real !== at) track(real, fileVersion(real));
      } catch {
        // A missing file has no file behind it.
      }

      const bytes = readNamed(at);

      if (bytes === null) {
        diagnostics.push({
          rule: "image",
          severity: "warning",
          message: `The file of the image ${JSON.stringify(path)}${of} is not at ${at}, so the pictures draw its frame and its path, as the leading CAD app draws an image whose file it cannot find`,
        });
        continue;
      }

      budget.total += bytes.length;

      if (budget.total > RASTER_BYTES) {
        diagnostics.push({
          rule: "image",
          severity: "warning",
          message: `The files of the drawing's images come to more than ${RASTER_BYTES} bytes, so the pictures draw the image ${JSON.stringify(path)}${of} and those after it as frames`,
        });

        return { images, diagnostics };
      }

      const size = library.rasterSize(bytes);

      if (size === undefined) {
        diagnostics.push({
          rule: "image",
          severity: "warning",
          message: `The file of the image ${JSON.stringify(path)}${of} is not a PNG or a JPEG the pictures can draw, so they draw its frame and its path`,
        });
        continue;
      }

      if (!Array.isArray(pixels) || pixels[0] !== size[0] || pixels[1] !== size[1]) {
        diagnostics.push({
          rule: "image",
          severity: "error",
          message: `The file of the image ${JSON.stringify(path)}${of} is ${size[0]} by ${size[1]} pixels, and the drawing gives it ${JSON.stringify(pixels)}: the leading CAD app would plot it at the wrong size. Give it the file's pixels, which rasterSize reads`,
        });
        continue;
      }

      images[path] = bytes;
    }
  }

  return { images, diagnostics };
}

/** The pictures of a drawing's underlays' pages, by path and then page, and what is wrong. */
interface PageFiles {
  readonly underlays: Record<string, Record<string, Uint8Array>> | undefined;
  readonly diagnostics: BuildDiagnostic[];
}

/**
 * The pictures of the pages a drawing's underlays show, by each underlay's path as the drawing
 * gives it, then by its page: `<file>.page<N>.png` beside the PDF, which `pdftocairo` draws, read
 * from the folder of the drawing's file, with what is wrong with each. A page with no picture is
 * drawn as the leading CAD app draws an underlay whose file it cannot find, and the warning gives
 * the command that draws one. Where the library reads a PDF's page sizes, an underlay whose
 * `pageSize` is not its page's is an error. Each file is tracked, so `tsdraft dev` builds again
 * when one changes. Undefined for a copy of tsdraft from before underlays.
 */
export function pageFiles(
  library: Library,
  drawing: Drawing,
  file: string,
  budget: { total: number },
  pdfs = new Map<string, Uint8Array | null>(),
): PageFiles {
  if (library.underlayCorners === undefined || !isFunction(library.rasterSize))
    return { underlays: undefined, diagnostics: [] };
  // Objects of no prototype, so a path or page such as `__proto__` is a key like any other.
  const underlays: Record<string, Record<string, Uint8Array>> = Object.create(null);
  const diagnostics: BuildDiagnostic[] = [];

  const lists: unknown[] = [
    drawing.entities,
    ...(Array.isArray(drawing.layouts) ? drawing.layouts.map((l) => l?.entities) : []),
    ...(Array.isArray(drawing.blocks) ? drawing.blocks.map((b) => b?.entities) : []),
  ];

  /** Each page's files, read once: its PDF's size of it, and its picture's pixels. */
  const pagesRead = new Map<
    string,
    {
      pdfAt: string;
      /** The page's size in the PDF; undefined where it cannot be read, null with no PDF. */
      size: readonly [number, number] | undefined | null;
      /** Whether the PDF is read but has no such page. */
      absent: boolean;
      picture: Uint8Array | null;
      pixels: readonly [number, number] | undefined;
      command: string;
    }
  >();

  /** The pages a placement was refused for: the pictures draw none of their placements. */
  const refused: [path: string, page: string][] = [];
  /** Whether pdfPageSize reads each PDF's first page: if so, a page it cannot read is absent. */
  const firstPages = new Map<Uint8Array, boolean>();
  const said = new Set<string>();

  const say = (severity: "warning" | "error", message: string): void => {
    if (said.has(message)) return;
    said.add(message);
    diagnostics.push({ rule: "underlay", severity, message });
  };

  for (const list of lists) {
    if (!Array.isArray(list)) continue;

    for (const e of list) {
      const entity: unknown = e;

      if (!isObject(entity)) continue;
      const fields: PictureEntityFields = entity;

      if (fields.kind !== "underlay") continue;
      const { path, page: given, pageSize } = fields;
      const page = given === undefined ? "1" : given;

      if (!isString(path) || !isString(page)) continue;

      if (isAbsolute(path) || /^[A-Za-z]:/.test(path)) continue;
      const key = `${page}|${path}`;
      let files = pagesRead.get(key);

      if (files === undefined) {
        if (budget.total > RASTER_BYTES) continue;
        const pdfAt = join(dirname(file), path.replaceAll("\\", "/"));
        let pdf = pdfs.get(pdfAt);

        if (pdf === undefined) pdfs.set(pdfAt, (pdf = readPageFile(pdfAt)));
        const sizeOf = isFunction(library.pdfPageSize) ? library.pdfPageSize : undefined;
        const size = pdf === null ? null : sizeOf?.(pdf, page);
        let readable = pdf === null ? undefined : firstPages.get(pdf);

        if (pdf !== null && readable === undefined) {
          firstPages.set(pdf, (readable = sizeOf?.(pdf, 1) !== undefined));
        }

        const absent = size === undefined && readable === true;
        const pictureAt = `${pdfAt}.page${page}.png`;
        const picture = pdf === null || absent ? null : readPageFile(pictureAt);

        if (picture !== null) budget.total += picture.length;

        const pixels =
          picture === null || picture[0] !== 0x89 ? undefined : library.rasterSize(picture);

        const command = `pdftocairo -png -transp -cropbox -r 150 -f ${page} -l ${page} -singlefile ${JSON.stringify(pdfAt)} ${JSON.stringify(`${pdfAt}.page${page}`)}`;
        pagesRead.set(key, (files = { pdfAt, size, absent, picture, pixels, command }));
      }

      const { pdfAt, size, absent, picture, pixels, command } = files;
      const pictureAt = `${pdfAt}.page${page}.png`;

      if (size === null) {
        say(
          "warning",
          `The file of the underlay ${JSON.stringify(path)} is not at ${pdfAt}, so the pictures write that it is missing, as the leading CAD app does`,
        );
        continue;
      }

      if (absent) {
        say(
          "warning",
          `The file of the underlay ${JSON.stringify(path)} has no page ${page}, so the pictures write that it is missing`,
        );
        continue;
      }

      const [w, h]: readonly unknown[] = Array.isArray(pageSize) ? pageSize : [];

      if (size === undefined && isFunction(library.pdfPageSize)) {
        say(
          "warning",
          `The file of the underlay ${JSON.stringify(path)} has no page ${page} that pdfPageSize can read, so its size is not checked`,
        );
      } else if (
        size !== undefined &&
        (!isNumber(w) ||
          !isNumber(h) ||
          !(Math.abs(w - size[0]) <= 1e-6 * Math.max(1, size[0])) ||
          !(Math.abs(h - size[1]) <= 1e-6 * Math.max(1, size[1])))
      ) {
        say(
          "error",
          `Page ${page} of the underlay ${JSON.stringify(path)} is ${size[0]} by ${size[1]} inches, and the drawing gives it ${JSON.stringify(pageSize)}: the leading CAD app would place it at another size. Give it the page's size, which pdfPageSize reads. Until then the pictures write that the file of each underlay of the page is missing`,
        );
        refused.push([path, page]);
        continue;
      }

      if (picture === null) {
        say(
          "warning",
          `Page ${page} of the underlay ${JSON.stringify(path)} has no picture at ${pictureAt}, so the pictures write that its file is missing. Draw one with: ${command}`,
        );
        continue;
      }

      if (pixels === undefined) {
        say(
          "warning",
          `The picture ${pictureAt} of page ${page} of the underlay ${JSON.stringify(path)} is not a PNG the pictures can draw, so they write that its file is missing. Draw one with: ${command}`,
        );
        continue;
      }

      // Some one resolution draws both sides of the page within a pixel of the picture's.
      const [px, py] = pixels;

      if (
        isNumber(w) &&
        isNumber(h) &&
        w > 0 &&
        h > 0 &&
        !(Math.max((px - 1) / w, (py - 1) / h) <= Math.min((px + 1) / w, (py + 1) / h))
      ) {
        say(
          "error",
          `The picture ${pictureAt} is ${px} by ${py} pixels, and page ${page} of the underlay ${JSON.stringify(path)} is ${w} by ${h} inches: the picture must have the page's shape. Draw it from the page's crop box with: ${command}. Until then the pictures write that the file of each underlay of the page is missing`,
        );
        refused.push([path, page]);
        continue;
      }

      const byPage: Record<string, Uint8Array> = (underlays[path] ??= Object.create(null));
      byPage[page] = picture;
    }
  }

  for (const [path, page] of refused) delete underlays[path]?.[page];

  return { underlays, diagnostics };
}
