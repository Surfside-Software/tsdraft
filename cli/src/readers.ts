// Finds the packages that read drawing files: `--reader`'s alone, or the project's, then those the
// running tsdraft finds beside its own folder. No package.json is read but those on the walks up
// to the project and to the running tsdraft's own, their dependencies', and the one `--reader`
// names. Which tsdraft a reader loads is not checked. Where Node has the permission model, the
// reading process may read only the running tsdraft's folder, the reader's own and the reader's
// link to the running tsdraft.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isJsonObject, isObject, isString, type Json } from "./guards.ts";

/** The folder of the package this command belongs to, by its real path. */
export const OWN_FOLDER = realpathSync.native(fileURLToPath(new URL("../..", import.meta.url)));

/** A package that reads drawing files, as its package.json names them. */
export interface ReaderPackage {
  readonly name: string;
  readonly version: string;
  /** Its folder, by its real path. */
  readonly folder: string;
  /** The module that reads each extension, such as `.dwg`, by its real path. */
  readonly modules: Readonly<Record<string, string>>;
  /** The module that edits each extension, by its real path, where the package names one. */
  readonly editors?: Readonly<Record<string, string>>;
}

export interface Readers {
  /** The project the readers come from, by its real path, or `null` when there is none. */
  readonly project: string | null;
  /** Each dependency of the project that names a reader, or the one package `--reader` named. */
  readonly packages: readonly ReaderPackage[];
  /**
   * The packages the running tsdraft finds beside its own folder, which read an extension no
   * package of `packages` reads. Empty with `--reader`.
   */
  readonly beside: readonly ReaderPackage[];
  /** Each place looked, in order, which a message that finds no reader names. */
  readonly looked: readonly string[];
}

/** Why the command will not pick a reader. Its message says what to do. */
export class ReaderRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReaderRefusal";
  }
}

/** The fields of a package.json the command reads, each as the file gives it. */
interface Manifest {
  readonly name?: unknown;
  readonly version?: unknown;
  readonly dependencies?: unknown;
  readonly devDependencies?: unknown;
  readonly tsdraft?: Json | undefined;
}

function manifest(folder: string): Manifest | null {
  try {
    const value: Json = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));

    if (!isObject(value) || Array.isArray(value)) return null;

    return {
      name: "name" in value ? value.name : undefined,
      version: "version" in value ? value.version : undefined,
      dependencies: "dependencies" in value ? value.dependencies : undefined,
      devDependencies: "devDependencies" in value ? value.devDependencies : undefined,
      tsdraft: "tsdraft" in value ? value.tsdraft : undefined,
    };
  } catch {
    return null;
  }
}

const names = (manifest: Manifest, field: "dependencies" | "devDependencies"): string[] => {
  const value = manifest[field];

  return isObject(value) ? Object.keys(value) : [];
};

const dependencies = (manifest: Manifest): string[] => [
  ...new Set([...names(manifest, "dependencies"), ...names(manifest, "devDependencies")]),
];

/** A package name that stays one folder, or a scope and one folder, under `node_modules`. */
const PACKAGE_NAME = /^(?:@[\w~-][\w.~-]*\/)?[\w~-][\w.~-]*$/;

/**
 * The folder Node's lookup of `node_modules` finds a package in, starting at `from` and going
 * up, as found and not by its real path, or `null`.
 */
export function lookup(from: string, name: string): string | null {
  if (!PACKAGE_NAME.test(name)) return null;

  for (let dir = from; ; dir = dirname(dir)) {
    if (basename(dir) !== "node_modules") {
      const found = join(dir, "node_modules", name);

      if (existsSync(found)) return found;
    }

    if (dirname(dir) === dir) return null;
  }
}

const real = (path: string): string => {
  try {
    return realpathSync.native(path);
  } catch {
    return resolve(path);
  }
};

const inside = (path: string, folder: string): boolean => {
  const rest = relative(folder, path);

  return rest === "" || (rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest));
};

/** Where the walk for a project ended. */
interface Walk {
  /** The project, or `null`. */
  readonly project: string | null;
  /** The folder whose package.json lists tsdraft, the project or one whose tsdraft is another. */
  readonly listed: string | null;
  /** The copy of tsdraft `listed` resolves to when it is not the running one, or `null`. */
  readonly other: string | null;
}

/** The real path of each input, from the folder the command runs in. */
const realInputs = (cwd: string, inputs: readonly string[]): string[] =>
  inputs.map((input) => real(resolve(cwd, input)));

/** The walk up from `from` for a project, passing over each folder inside `within`. */
function walk(from: string, within: readonly string[]): Walk {
  for (let dir = real(from); ; dir = dirname(dir)) {
    const listed =
      !within.some((input) => inside(dir, input)) &&
      dependencies(manifest(dir) ?? {}).includes("tsdraft");

    if (listed) {
      const found = lookup(dir, "tsdraft");
      const copy = found === null ? null : real(found);

      return copy === OWN_FOLDER
        ? { project: dir, listed: dir, other: null }
        : { project: null, listed: dir, other: copy };
    }

    if (dirname(dir) === dir) return { project: null, listed: null, other: null };
  }
}

/**
 * The project: the nearest folder from `cwd` upward whose package.json lists `tsdraft` in
 * `dependencies` or `devDependencies`, and from which `tsdraft` resolves to this very package.
 * A folder that lists it and resolves another copy, or none, stops the walk with no project. A
 * folder inside an input path is passed over unread.
 */
export function findProject(cwd: string, inputs: readonly string[]): string | null {
  return walk(cwd, realInputs(cwd, inputs)).project;
}

/** The modules a package.json names under one field of `"tsdraft"`, each inside its folder. */
function modulesOf(folder: string, entries: Json | undefined): ReaderPackage["modules"] {
  const modules: Record<string, string> = {};

  if (!isJsonObject(entries)) return modules;

  for (const [extension, path] of Object.entries(entries)) {
    if (!extension.startsWith(".") || !isString(path) || isAbsolute(path)) continue;
    const module = real(resolve(folder, path));

    if (module !== folder && inside(module, folder)) modules[extension.toLowerCase()] = module;
  }

  return modules;
}

/** The package in a folder, when its package.json names a reader whose module is inside it. */
function readerPackage(folder: string): ReaderPackage | null {
  const found = manifest(folder);
  const own = found?.tsdraft;

  if (!found || !isJsonObject(own)) return null;
  const modules = modulesOf(folder, own["readers"]);

  if (Object.keys(modules).length === 0) return null;
  const { name, version } = found;

  return {
    name: isString(name) ? name : "",
    version: isString(version) ? version : "",
    folder,
    modules,
    editors: modulesOf(folder, own["editors"]),
  };
}

/**
 * The folder of a package the running tsdraft finds: where Node's lookup from its own folder
 * finds it, through links as Node follows them, or else the folder of that name beside its own,
 * as in a workspace. That one is taken only when its name is unscoped, its real path is a direct
 * child of the folder that holds the running tsdraft and outside the input paths, its
 * package.json has the name, and its tsdraft resolves to the running one: so a folder beside a
 * checkout that belongs to another build is not where this one looks. `null` when neither holds
 * it.
 */
function besideOwn(name: string, usable: (folder: string) => boolean): string | null {
  const found = lookup(OWN_FOLDER, name);

  if (found !== null) return real(found);

  // A scoped name is never a direct child of the folder.
  if (!PACKAGE_NAME.test(name) || name.startsWith("@")) return null;
  const parent = dirname(OWN_FOLDER);
  const path = join(parent, name);

  if (!existsSync(path)) return null;
  const folder = real(path);

  if (dirname(folder) !== parent || !usable(folder)) return null;
  const own = lookup(folder, "tsdraft");

  return manifest(folder)?.name === name && own !== null && real(own) === OWN_FOLDER
    ? folder
    : null;
}

/**
 * The readers for a run of the command in `cwd` on `inputs`: the dependencies of the project
 * that name a reader, or, with `reader`, that one package alone. `reader` is a package resolved
 * from the project, or a path to a package's folder. Throws a `ReaderRefusal` for a `reader`
 * that cannot be found or names no reader.
 */
export function findReaders(options: {
  readonly cwd: string;
  readonly inputs: readonly string[];
  readonly reader?: string | undefined;
}): Readers {
  const { cwd, inputs, reader } = options;
  // A folder among the input paths is a file of the run: no walk reads it, and no reader is in it.
  const within = realInputs(cwd, inputs);
  const { project, listed, other } = walk(cwd, within);

  if (reader !== undefined) {
    const path = reader.startsWith(".") || isAbsolute(reader);

    const folder = path
      ? resolve(cwd, reader)
      : project === null
        ? undefined
        : lookup(project, reader);

    if (folder === undefined) {
      throw new ReaderRefusal(
        `--reader ${reader}: a package name is looked up in the project, and no project here ` +
          `has this tsdraft installed. Give the path to the reader's folder instead`,
      );
    }

    if (folder === null || !existsSync(folder)) {
      throw new ReaderRefusal(`--reader ${reader}: no such package`);
    }

    const found = readerPackage(real(folder));

    if (!found) {
      throw new ReaderRefusal(
        `--reader ${reader}: its package.json names no reader, as ` +
          `"tsdraft": { "readers": { ".dwg": "./dist/read.js" } }`,
      );
    }

    return { project, packages: [found], beside: [], looked: [] };
  }

  const usable = (folder: string | null): folder is string =>
    folder !== null && !within.some((input) => inside(folder, input));

  const packages: ReaderPackage[] = [];
  const looked: string[] = [];

  if (project !== null) {
    looked.push(`the dependencies of the project ${project}`);

    for (const name of dependencies(manifest(project) ?? {})) {
      const found = name === "tsdraft" ? null : lookup(project, name);
      const folder = found === null ? null : real(found);

      if (!usable(folder)) continue;
      const reader = readerPackage(folder);

      if (reader) packages.push(reader);
    }
  } else if (listed !== null) {
    looked.push(
      `no project: ${listed} lists tsdraft and resolves ${other === null ? "no copy of it" : `another copy, ${other}`}, not this one, ${OWN_FOLDER}`,
    );
  } else looked.push(`no project: no folder from ${real(cwd)} up lists tsdraft`);

  // Then where the running tsdraft finds them: the names the folder that lists tsdraft gives,
  // and those of the project the running tsdraft itself is installed in.
  const own = walk(dirname(OWN_FOLDER), within).project;

  const names = new Set([
    ...(listed === null ? [] : dependencies(manifest(listed) ?? {})),
    ...(own === null ? [] : dependencies(manifest(own) ?? {})),
  ]);

  names.delete("tsdraft");
  const seen = new Set(packages.map((p) => p.folder));
  const beside: ReaderPackage[] = [];

  for (const name of names) {
    const folder = besideOwn(name, usable);

    if (!usable(folder) || seen.has(folder)) continue;
    seen.add(folder);
    const found = readerPackage(folder);

    if (found) beside.push(found);
  }

  looked.push(
    names.size === 0
      ? `beside this tsdraft, ${OWN_FOLDER}, no package, since no package.json names one to look for`
      : `beside this tsdraft, ${OWN_FOLDER}, for ${[...names].join(", ")}`,
  );

  return { project, packages, beside, looked };
}

/** How `--reader` takes a package here: by its name only from a project. */
const pick = (readers: Readers): string =>
  readers.project === null ? "--reader <folder>" : "--reader <package or folder>";

/**
 * The package that reads files of an extension, such as `.dwg`, or `null` when none does: the
 * project's, or else one the running tsdraft finds beside it. Throws a `ReaderRefusal` that
 * names them when two or more of one place do. For `.dxf` it is `null`: the core reads DXF, with
 * no reader.
 */
export function readerFor(readers: Readers, extension: string): ReaderPackage | null {
  const key = extension.toLowerCase();

  if (key === ".dxf") return null;

  for (const place of [readers.packages, readers.beside]) {
    const found = place.filter((reader) => key in reader.modules);

    if (found.length > 1) {
      const which =
        place === readers.packages
          ? found.map((p) => p.name).join(", ")
          : found.map((p) => `${p.name} at ${p.folder}`).join(", ");

      throw new ReaderRefusal(
        `${found.length} packages read ${key} files: ${which}. Pick one with ` +
          (place === readers.packages ? "--reader <package>" : pick(readers)),
      );
    }

    const [reader] = found;

    if (reader) return reader;
  }

  return null;
}

/** With --reader the named package is the only one considered for formats other than DXF. */
const namedReader = (readers: Readers) =>
  readers.looked.length === 0 ? readers.packages[0] : undefined;

/** File formats tsdraft can read without an installed reader. */
export const builtInReader = (extension: string): boolean => /^\.(dxf|dwg)$/i.test(extension);

/** Pick an installed reader or return null for a built-in one. Honor an explicit choice. */
export function readerOrRefuse(readers: Readers, extension: string): ReaderPackage | null {
  const reader = readerFor(readers, extension);

  if (
    reader === null &&
    (!builtInReader(extension) ||
      (extension.toLowerCase() !== ".dxf" && namedReader(readers) !== undefined))
  ) {
    throw new ReaderRefusal(noReader(readers, extension, "reads"));
  }

  return reader;
}

/**
 * The package that edits files of an extension, such as `.dwg`, or `null` when none does. The
 * reader of the extension is the one package asked, so the edit and its read come from one place.
 */
export function editorFor(readers: Readers, extension: string): ReaderPackage | null {
  const reader = readerFor(readers, extension);

  return reader?.editors !== undefined && extension.toLowerCase() in reader.editors ? reader : null;
}

/**
 * Whether the core edits files of an extension itself: a DWG that the core reads too, because no
 * installed package reads DWG files and `--reader` names none.
 */
export const builtInEditor = (readers: Readers, extension: string): boolean =>
  extension.toLowerCase() === ".dwg" &&
  namedReader(readers) === undefined &&
  readerFor(readers, extension) === null;

/** What a command says when no package reads, or edits, files of an extension: where it looked. */
export function noReader(readers: Readers, extension: string, does: "reads" | "edits"): string {
  const key = extension.toLowerCase();
  const reader = readerFor(readers, key);

  const named = namedReader(readers);

  if (named !== undefined) {
    return `--reader ${named.name || named.folder}: it ${does} no ${key} files`;
  }

  const found =
    reader === null
      ? `No installed package ${does} ${key} files`
      : `${reader.name || reader.folder}, which reads ${key} files, edits none`;

  return `${found}. Looked at ${readers.looked.join("; then ")}. Name the package with ${pick(readers)}`;
}
