// How the command finds and reads the drawings a read file's xrefs stand for. The pictures and an
// edit file's function are given the same reads, so notes placed in an edit keep clear of what the
// pictures draw.
import { extname } from "node:path";
import type { DrawingRead, ReadOptions, XrefReads } from "tsdraft";
import { isString } from "./guards.ts";
import type { ReadLimits } from "./read.ts";
import type { ReadCache } from "./read-cache.ts";
import { READ_TIMEOUT } from "./read-timeout.ts";
import type { ReaderPackage } from "./readers.ts";
import { isFileItself, xrefFile } from "./xref-file.ts";

/** The most xrefs of a read file whose drawings a build reads. */
export const XREFS_READ = 32;

/**
 * The most drawings down a chain of xrefs is read, the host's own xrefs the first: the library's
 * `XREF_DEPTH`, how far the pictures and `placeCallouts` follow one. The worker loads no copy of
 * the library for itself, so it is held here too.
 */
export const XREFS_DEEP = 16;

/** What an edit's function of fewer than three parameters, by `length`, is told of the xrefs. */
const NOT_TAKEN =
  "xrefs: name all three parameters of the edit function, with no defaults, to be given the xrefs";

/**
 * The xrefs given to an edit's function the command reads none for: any look into them throws,
 * so one with a default or a rest parameter in its first three is told why it has none,
 * rather than `drawCallouts` asking for reads the command never gave it.
 */
export const XREFS_NOT_TAKEN: XrefReads = new Proxy(Object.freeze({}), {
  get: () => {
    throw new Error(NOT_TAKEN);
  },
  has: () => {
    throw new Error(NOT_TAKEN);
  },
  ownKeys: () => {
    throw new Error(NOT_TAKEN);
  },
  getOwnPropertyDescriptor: () => {
    throw new Error(NOT_TAKEN);
  },
});

/** An xref's read with what else its picture takes, and the reads of every xref, by name. */
export type XrefGiven<T> = T & { readonly xrefs: Record<string, XrefGiven<T>> };

/** An xref whose path finds a file the command may read. */
export interface XrefFound {
  readonly name: string;
  /** Its name as `keyOf` compares names. */
  readonly key: string;
  /** The file its path finds. */
  readonly found: string;
  /** 0 for one of the host's own, 1 for one an xref of the host holds, and so on down. */
  readonly depth: number;
}

/**
 * The reads of `file`'s xrefs, from `read`, the file's read, and of theirs: each found from the
 * path the file that holds it gives, from that file's folder, or else by its name in that folder,
 * as CAD programs look; a DXF or a DWG, never `file` itself; one for each name, as `keyOf`
 * compares names, the first found. `readOne` reads each, or gives undefined for one with no read.
 * Every read is given with all of them, so an xref finds its own attachments by name. `passed` is
 * told each place looked where no file was, so that one appearing there is seen.
 */
export async function walkXrefs<T extends { readonly read: DrawingRead }>(
  file: string,
  read: DrawingRead,
  keyOf: (name: string) => string,
  readOne: (xref: XrefFound) => Promise<T | undefined>,
  passed: (at: string) => void,
): Promise<Record<string, XrefGiven<T>>> {
  const xrefs: Record<string, XrefGiven<T>> = Object.create(null);
  const named = new Set<string>();

  let level: { readonly list: DrawingRead["xrefs"]; readonly from: string }[] = [
    { list: read.xrefs, from: file },
  ];

  for (let depth = 0; depth < XREFS_DEEP && level.length > 0; depth++) {
    const next: typeof level = [];

    for (const { list, from } of level) {
      for (const xref of list) {
        // An xref's overlays are not loaded where it is, as the pictures draw none of them.
        if (depth > 0 && xref.overlay) continue;
        const key = keyOf(xref.name);

        if (named.has(key)) continue;
        const found = xrefFile(from, xref.path, passed);

        if (found === undefined || !/\.(dxf|dwg)$/i.test(found) || isFileItself(found, file)) {
          continue;
        }

        const got = await readOne({ name: xref.name, key, found, depth });

        if (got === undefined) continue;
        named.add(key);
        xrefs[xref.name] = { ...got, xrefs };
        next.push({ list: got.read.xrefs, from: found });
      }
    }

    level = next;
  }

  return xrefs;
}

/** A read through the cache, with the options given. */
export type CachedRead = (
  options: ReadOptions,
) => Promise<{ readonly read: DrawingRead } | { readonly skipped: string }>;

/** What of the core the reads of xrefs need. */
export interface XrefLibrary {
  readonly layerKey: (name: string) => string;
  readonly MOST_OWN_BLOCKS: number;
}

/**
 * A read with `blocks` kept apart, read again with the blocks its kept entities draw that came past
 * the limit kept apart too, as a dimension's picture in a large detail file, so its pictures draw
 * what it keeps. At most `MOST_OWN_BLOCKS` in all.
 */
export async function readShown(
  library: Pick<XrefLibrary, "MOST_OWN_BLOCKS">,
  read: CachedRead,
  options: ReadOptions,
  blocks: readonly string[] = [],
): Promise<{ readonly read: DrawingRead } | { readonly skipped: string }> {
  const shown = { ...options, olePictures: true };
  const first = await read(blocks.length > 0 ? { ...shown, blocks } : shown);

  if (!("read" in first)) return first;
  const more = pastBlocks(first.read).filter((h) => !blocks.includes(h));

  if (more.length === 0) return first;

  return read({ ...shown, blocks: [...blocks, ...more].slice(0, library.MOST_OWN_BLOCKS) });
}

/** The handles of the blocks the read's spaces draw that the read left past its limit. */
function pastBlocks(read: DrawingRead): string[] {
  const past = new Map<string, string>();
  const byName = new Map<string, string>();

  for (const b of read.blocks) {
    if (!isString(b.handle) || (b.other["past the limit"] ?? 0) === 0) continue;
    past.set(b.handle, b.handle);
    byName.set(b.name, b.handle);
  }

  if (past.size === 0) return [];
  const out = new Set<string>();

  for (const list of [read.model.entities, ...read.layouts.map((l) => l.entities)])
    for (const e of list ?? []) {
      const h =
        e.kind === "insert"
          ? byName.get(e.block)
          : "blockHandle" in e && isString(e.blockHandle)
            ? past.get(e.blockHandle)
            : undefined;

      if (h !== undefined) out.add(h);
    }

  return [...out];
}

/** Why an xref is skipped when its reads reach the deadline they share. */
export const XREF_OUT_OF_TIME = "ran out of the edit's time for xref reads";

/**
 * Where the reads of an edit's xrefs end: its own end less the reserve for the edit and its
 * checks, 30 s or a quarter of its time, whichever is more.
 */
export function xrefDeadline(deadline: number, timeoutMs: number): number {
  return deadline - Math.max(30_000, timeoutMs / 4);
}

/** What reads the xrefs: the cache, and the reader of an extension, which throws `refusal` for none. */
export interface XrefReaders {
  readonly cache: Pick<ReadCache, "read">;
  /** The limits of each read, `readDrawingFile`'s by default. */
  readonly limits?: ReadLimits;
  /** The end the reads share, as `Date.now` gives it: each gets no longer than what is left. */
  readonly deadline?: number;
  /** Told of each xref skipped because the shared deadline left its read no time. */
  readonly outOfTime?: (xref: XrefFound) => void;
  readonly readerOf: (extension: string) => ReaderPackage | null;
  readonly ReaderRefusal: abstract new (message: string) => Error;
}

/**
 * The reads of `file`'s xrefs for an edit file's function: those the pictures of a render draw
 * for the source, found and read as `walkXrefs` and the render's own reads do. An xref that finds
 * no file, or whose file is not read, has no read. `seen` is told each file read, and each place
 * looked where no file was.
 */
export function editXrefs(
  library: XrefLibrary,
  file: string,
  read: DrawingRead,
  readers: XrefReaders,
  seen: (path: string) => void = () => {},
): Promise<Record<string, XrefGiven<{ readonly read: DrawingRead }>>> {
  let reads = 0;

  return walkXrefs(
    file,
    read,
    library.layerKey,
    async (xref) => {
      const { found } = xref;

      if (reads >= XREFS_READ) return undefined;
      seen(found);
      let reader;

      try {
        reader = readers.readerOf(extname(found));
      } catch (error) {
        if (error instanceof readers.ReaderRefusal) return undefined;
        throw error;
      }

      reads++;

      const read = async (options: ReadOptions) => {
        let limits = readers.limits;
        let shared = false;

        if (readers.deadline !== undefined) {
          const left = readers.deadline - Date.now();
          const most = limits?.timeoutMs ?? READ_TIMEOUT;
          const timeoutMs = Math.min(most, left);

          if (timeoutMs <= 0) {
            readers.outOfTime?.(xref);

            return { skipped: XREF_OUT_OF_TIME };
          }

          shared = left <= most;
          limits = { ...limits, timeoutMs };
        }

        const got = await readers.cache.read(found, reader, limits, options);

        if (shared && "skipped" in got && got.skipped.startsWith("the read took longer than")) {
          readers.outOfTime?.(xref);

          return { skipped: XREF_OUT_OF_TIME };
        }

        return got;
      };

      const got = await readShown(library, read, { geometry: true });

      return "read" in got ? { read: got.read } : undefined;
    },
    seen,
  );
}
