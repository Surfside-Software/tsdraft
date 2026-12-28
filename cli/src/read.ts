// Reads drawing files, each in a process of its own, `read-child.ts`, which ends when it has
// answered. A reader is code the user installed, and these limits hold its mistakes: the file's
// size, the process's heap, the time and CPU time, the size and shape of the answer, no core
// dump, and none of the command's environment but what `readerEnvironment` keeps. Where Node
// has its permission model, the process may not write files, start processes or start workers,
// and reads only tsdraft's package and the reader's.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, readFileSync, realpathSync } from "node:fs";
import { stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { pipeline, type Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { checkDrawingRead, READ_FORMAT, type DrawingRead, type ReadOptions } from "tsdraft";
import {
  isJsonObject,
  isNumber,
  isObject,
  isString,
  type Json,
  type JsonObject,
} from "./guards.ts";
import { builtInReader, lookup, OWN_FOLDER, type ReaderPackage } from "./readers.ts";
import { READ_TIMEOUT } from "./read-timeout.ts";

export { READ_TIMEOUT };

const childPath = realpathSync.native(
  fileURLToPath(
    new URL(
      import.meta.url.endsWith(".ts") ? "./read-child.ts" : "./read-child.js",
      import.meta.url,
    ),
  ),
);

const MB = 1024 * 1024;

/** The limits of a read. Each has its default. */
export interface ReadLimits {
  /** The largest file read, in bytes: 1 GB. */
  readonly maxFileBytes?: number;
  /** The heap of the reading process, in MB, as `--max-old-space-size`: 2048. */
  readonly maxMemoryMb?: number;
  /** How long a read may take, in milliseconds: 120 seconds. */
  readonly timeoutMs?: number;
  /** The largest answer, in bytes of JSON: 128 MB. */
  readonly maxAnswerBytes?: number;
}

/** Who read a file: a reader's package, or tsdraft itself for a built-in reader. */
export interface ReadBy {
  readonly name: string;
  readonly version: string;
}

/** What became of one file: its read, or why it was skipped. */
export type FileRead =
  | { readonly file: string; readonly reader: ReadBy; readonly read: DrawingRead }
  | { readonly file: string; readonly reader: ReadBy; readonly skipped: string };

/** How many reads run at once, across every caller. */
const AT_ONCE = 2;
let running = 0;
const waiting: (() => void)[] = [];

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  while (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  running++;

  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/**
 * The processes running now, ended should the command end first: on its exit, and on SIGINT and
 * SIGTERM, which then take their course. A process the command loses another way ends at its CPU
 * limit.
 */
const live = new Set<ChildProcess>();
let watching = false;

function endLive(): void {
  for (const child of live) child.kill("SIGKILL");
}

function onSignal(signal: NodeJS.Signals): void {
  endLive();
  process.off("SIGINT", onSignal).off("SIGTERM", onSignal);

  // Another listener, such as `tsdraft dev`'s, decides what the signal does.
  if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
}

function track(child: ChildProcess): void {
  if (live.size === 0) process.on("SIGINT", onSignal).on("SIGTERM", onSignal);
  live.add(child);
}

function untrack(child: ChildProcess): void {
  if (live.delete(child) && live.size === 0) {
    process.off("SIGINT", onSignal).off("SIGTERM", onSignal);
  }
}

// SAFETY: the command's own package.json, which gives its name and its version as strings.
const own = JSON.parse(readFileSync(join(OWN_FOLDER, "package.json"), "utf8")) as ReadBy;

/** The name and version a read reports, including one served from the cache. */
export function readBy(reader: ReaderPackage | null): ReadBy {
  const { name, version } = reader ?? own;

  return { name, version };
}

let prlimit: boolean | undefined;

/**
 * The flags that put the process under Node's permission model, found by feature: `--permission`,
 * or `--experimental-permission` before it, with read access to tsdraft's folder and the
 * reader's, and nothing else allowed. Empty where this Node has no permission model.
 */
function permission(reader: ReaderPackage | null): string[] {
  const flags = process.allowedNodeEnvironmentFlags;
  const on = ["--permission", "--experimental-permission"].find((flag) => flags.has(flag));

  if (!on || !flags.has("--allow-fs-read")) return [];
  const folders = [OWN_FOLDER];

  if (reader) {
    folders.push(reader.folder);
    // A reader that imports tsdraft reaches it through a link where pnpm installed it, and
    // Node's resolver reads the link before it follows it.
    const link = lookup(reader.folder, "tsdraft");

    if (link !== null && realpathSync.native(link) === OWN_FOLDER) folders.push(link);
  }

  return [on, ...folders.map((folder) => `--allow-fs-read=${folder}`)];
}

const size = (bytes: number): string =>
  bytes < MB ? `${bytes} bytes` : `${Math.round(bytes / MB)} MB`;

/** How the reason starts when the reader could not be loaded, before it read anything. */
export const NOT_LOADED = "the reader could not be loaded: ";

/**
 * Read a drawing with an installed package or, for `null`, the built-in DXF or DWG reader.
 * A file that exceeds a limit, makes the reader throw, ends the process or gives a malformed
 * answer is skipped with the reason. At most two reads run at once.
 */
export function readDrawingFile(
  file: string,
  reader: ReaderPackage | null,
  limits: ReadLimits = {},
  options: ReadOptions = {},
): Promise<FileRead> {
  const by = readBy(reader);
  const skip = (skipped: string): FileRead => ({ file, reader: by, skipped });

  const {
    maxFileBytes = 1024 * MB,
    maxMemoryMb = 2048,
    timeoutMs = READ_TIMEOUT,
    maxAnswerBytes = 128 * MB,
  } = limits;

  return inTurn(async () => {
    try {
      const found = await stat(file);
      const bytes = found.size;

      if (!found.isFile()) return skip("it is not a file");

      if (bytes > maxFileBytes) {
        return skip(`the file is ${size(bytes)}, over the limit of ${size(maxFileBytes)}`);
      }
    } catch (error) {
      // SAFETY: `stat` rejects with an Error of the file system.
      return skip(`the file cannot be read: ${(error as Error).message}`);
    }

    const module = reader?.modules[extension(file)];

    if (reader && !module) return skip(`${reader.name} does not read ${basename(file)}`);

    if (!reader && !builtInReader(extension(file))) {
      return skip(`no installed reader reads ${basename(file)}`);
    }

    const outcome = await run(file, module, permission(reader), options, {
      maxFileBytes,
      maxMemoryMb,
      timeoutMs,
      maxAnswerBytes,
    });

    return "read" in outcome ? { file, reader: by, read: outcome.read } : skip(outcome.skipped);
  });
}

/** Reads each file as `readDrawingFile` does, and gives each one's outcome in order. */
export function readDrawingFiles(
  files: readonly { readonly file: string; readonly reader: ReaderPackage | null }[],
  limits: ReadLimits = {},
  options: ReadOptions = {},
): Promise<FileRead[]> {
  return Promise.all(
    files.map(({ file, reader }) => readDrawingFile(file, reader, limits, options)),
  );
}

const PASSED = new Set(["PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "TZ", "LANG", "LANGUAGE"]);

/**
 * The variables a reading process starts with: `PATH` and `PATHEXT`, to find `prlimit`;
 * `SYSTEMROOT` and `WINDIR`, without which Node on Windows cannot start or hash; and `TZ`,
 * `LANG`, `LANGUAGE` and `LC_*`, so a date or a text is read in the user's time zone and locale
 * as before. Nothing else reaches a reader: no token, key or proxy, and no `NODE_OPTIONS`, which
 * would add its flags to the process's and could allow what is denied. Windows names a variable
 * in any case, so the names are compared in capitals.
 */
function readerEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const kept: NodeJS.ProcessEnv = {};

  for (const [name, value] of Object.entries(env)) {
    const key = name.toUpperCase();

    if (value !== undefined && (PASSED.has(key) || key.startsWith("LC_"))) kept[name] = value;
  }

  return kept;
}

/** A file's extension as `ReaderPackage.modules` keys it: `.dwg` for `A-101.DWG`. */
export const extension = (file: string): string =>
  /\.[^./\\]*$/.exec(file)?.[0].toLowerCase() ?? "";

function run(
  file: string,
  module: string | undefined,
  allow: readonly string[],
  options: ReadOptions,
  limits: Required<ReadLimits>,
): Promise<{ read: DrawingRead } | { skipped: string }> {
  const { maxFileBytes, maxMemoryMb, timeoutMs, maxAnswerBytes } = limits;
  prlimit ??= spawnSync("prlimit", ["--core=1:1", "true"], { stdio: "ignore" }).status === 0;

  const node = [
    `--max-old-space-size=${maxMemoryMb}`,
    ...allow,
    childPath,
    basename(file),
    JSON.stringify({
      geometry: options.geometry === true,
      ...(options.geometry === true && options.only !== undefined && { only: options.only }),
      ...(options.blocks !== undefined && { blocks: options.blocks }),
      // This command's core takes each MTEXT's `fieldText`, so every reader is asked for it.
      fieldText: true,
      ...(options.geometry === true && options.olePictures === true && { olePictures: true }),
      ...(options.geometry === true && options.oleObjects === true && { oleObjects: true }),
    }),
    ...(module ? [module] : []),
  ];

  const command = prlimit ? "prlimit" : process.execPath;
  // The kernel ends a process the command has lost at its CPU limit, as a busy reader never runs
  // the process's own check on its parent.
  // The soft limit sends SIGXCPU, which names the cause; the hard one, 5 s on, sends SIGKILL.
  const seconds = Math.ceil(timeoutMs / 1000) + 30;
  const cpu = `--cpu=${seconds}:${seconds + 5}`;
  const args = prlimit ? ["--core=1:1", cpu, "--", process.execPath, ...node] : node;
  const env = readerEnvironment(process.env);

  if (!watching) {
    watching = true;
    process.once("exit", endLive);
  }

  return new Promise((settle) => {
    const source = createReadStream(file);
    const child = spawn(command, args, { stdio: ["pipe", "ignore", "pipe", "pipe"], env });
    // SAFETY: the fourth of `stdio` is a pipe, which the parent reads.
    const [stdin, stderr, answers] = [child.stdin!, child.stderr!, child.stdio[3] as Readable];
    track(child);
    let settled = false;

    const done = (outcome: { read: DrawingRead } | { skipped: string }): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      untrack(child);
      child.kill("SIGKILL");
      source.destroy();
      settle(outcome);
    };

    const timer = setTimeout(
      () => done({ skipped: `the read took longer than ${timeoutMs / 1000} s, and was ended` }),
      timeoutMs,
    );

    // The file's bytes go to the process as they are read, counted and hashed on the way.
    const hash = createHash("sha256");
    let sent = 0;
    let whole = false;
    source.on("data", (chunk) => {
      sent += chunk.length;
      hash.update(chunk);

      if (sent > maxFileBytes) {
        done({ skipped: `the file grew over the limit of ${size(maxFileBytes)} as it was read` });
      }
    });
    source.on("end", () => (whole = true));
    source.on("error", (error) => done({ skipped: `the file cannot be read: ${error.message}` }));
    // A process that ends before it has read every byte closes its stdin: that is not an error.
    pipeline(source, stdin, () => {});

    let tail = "";
    stderr.setEncoding("utf8");
    stderr.on("data", (text: string) => (tail = (tail + text).slice(-4_000)));

    const chunks: Buffer[] = [];
    let answered = 0;
    answers.on("data", (chunk: Buffer) => {
      if (settled) return;
      answered += chunk.length;

      if (answered > maxAnswerBytes) {
        chunks.length = 0;
        done({ skipped: `the reader's answer is over the limit of ${size(maxAnswerBytes)}` });
      } else chunks.push(chunk);
    });
    answers.on("error", () => {});

    child.once("error", (error) =>
      done({ skipped: `the reading process could not start: ${error.message}` }),
    );
    child.once("close", (code, signal) => {
      if (settled) return;

      const malformed = (why: string) =>
        done({ skipped: `the reader's answer is malformed: ${why}` });

      if (answered === 0) return done({ skipped: ended(code, signal, tail, maxMemoryMb) });
      let answer: Json;

      try {
        // Nothing from here to the end of the check awaits, so answers are joined and parsed one
        // at a time across reads, and the chunks are let go once joined.
        // Every object comes back with no prototype, as `readDXF` gives its maps, so a layer
        // named `constructor` is a key like any other here too.
        answer = JSON.parse(Buffer.concat(chunks.splice(0), answered).toString("utf8"));
        bare(answer);
      } catch {
        // A process that was ended while it wrote its answer left half of it.
        return code === 0
          ? malformed("it is not JSON")
          : done({ skipped: ended(code, signal, tail, maxMemoryMb) });
      }

      if (!isObject(answer)) return malformed("it is not an object");
      const error = "error" in answer ? answer.error : undefined;

      if (isString(error)) {
        const loading = "loading" in answer ? answer.loading : undefined;

        return done({
          skipped: loading ? `${NOT_LOADED}${error}` : `the reader threw: ${error}`,
        });
      }

      const why = "malformed" in answer ? answer.malformed : undefined;

      if (isString(why)) return malformed(why);
      const offered = "read" in answer ? answer.read : undefined;
      const format = isJsonObject(offered) ? offered.format : undefined;

      if (isNumber(format) && format !== 0 && format !== READ_FORMAT) {
        return done({
          skipped: `the reader gives read format ${format}, and this tsdraft reads format ${READ_FORMAT}, and format 0 from older readers`,
        });
      }

      const older = isJsonObject(offered) && format === 0 ? offered : undefined;
      const mixed = older === undefined ? undefined : format1Field(older);

      if (mixed !== undefined) {
        return malformed(`it gives read format 0 and names ${mixed}, which is read format 1's`);
      }

      const given = older === undefined ? offered : fromFormat0(older);
      const problems = checkDrawingRead(given);

      if (problems.length > 0) return malformed(problems.slice(0, 3).join("; "));
      // SAFETY: checkDrawingRead found the fields of a DrawingRead in it, each of its type.
      const read: DrawingRead = given as JsonObject & DrawingRead;

      if (!whole) return malformed("it was given before the whole file was read");

      if (read.bytes !== sent || read.sha256 !== hash.digest("hex")) {
        return malformed("its size or SHA-256 is not the file's");
      }

      done({ read });
    });
  });
}

/**
 * A read in format 0, which readers built for an older tsdraft give, in the current format: a
 * linetype mark's `shape` is its `glyph`, and a text style's `shapes` is its `glyphFile`.
 */
export function fromFormat0(read: JsonObject): JsonObject {
  const { linetypes, textStyles } = read;

  return bareCopy({
    ...read,
    format: READ_FORMAT,
    ...(Array.isArray(linetypes) && {
      linetypes: linetypes.map((linetype) =>
        isJsonObject(linetype) && Array.isArray(linetype.marks)
          ? bareCopy({
              ...linetype,
              marks: linetype.marks.map((mark) => renamed(mark, "shape", "glyph")),
            })
          : linetype,
      ),
    }),
    ...(Array.isArray(textStyles) && {
      textStyles: textStyles.map((style) => renamed(style, "shapes", "glyphFile")),
    }),
  });
}

/**
 * The first field of read format 1 that a read which says format 0 holds: a linetype mark's
 * `glyph` or a text style's `glyphFile`. Undefined for a read that holds neither.
 */
function format1Field(read: JsonObject): string | undefined {
  const { linetypes, textStyles } = read;

  for (const linetype of Array.isArray(linetypes) ? linetypes : []) {
    const marks = isJsonObject(linetype) ? linetype.marks : undefined;

    for (const mark of Array.isArray(marks) ? marks : []) {
      if (isJsonObject(mark) && Object.hasOwn(mark, "glyph")) return "a linetype mark's glyph";
    }
  }

  for (const style of Array.isArray(textStyles) ? textStyles : []) {
    if (isJsonObject(style) && Object.hasOwn(style, "glyphFile")) {
      return "a text style's glyphFile";
    }
  }

  return undefined;
}

/** An object with its field `from` named `to`, or the value as it is when it has no `from`. */
function renamed(value: Json, from: string, to: string): Json {
  if (!isJsonObject(value) || !Object.hasOwn(value, from)) return value;
  const { [from]: field, ...rest } = value;

  return bareCopy(field === undefined ? rest : { ...rest, [to]: field });
}

/** A copy of an object with no prototype, as `bare` leaves each object of an answer. */
function bareCopy(fields: JsonObject): JsonObject {
  const copy: JsonObject = Object.create(null);

  return Object.assign(copy, fields);
}

/**
 * Takes the prototype from each object of a parsed answer, in place. A reviver that made new
 * objects would put each in V8's slow mode, and parse about ten times slower.
 */
export function bare(value: Json): void {
  const stack: object[] = isObject(value) ? [value] : [];

  for (let item = stack.pop(); item !== undefined; item = stack.pop()) {
    if (Array.isArray(item)) {
      for (const each of item) if (isObject(each)) stack.push(each);
      continue;
    }

    Object.setPrototypeOf(item, null);

    for (const each of Object.values(item)) {
      if (isObject(each)) stack.push(each);
    }
  }
}

/** Why a process ended with no answer. */
function ended(
  code: number | null,
  signal: NodeJS.Signals | null,
  stderr: string,
  maxMemoryMb: number,
): string {
  if (/heap out of memory/.test(stderr)) {
    return `the reading process ran out of memory, over its heap of ${maxMemoryMb} MB`;
  }

  if (signal === "SIGXCPU") {
    return `the reading process used its limit of CPU time, the timeout and 30 seconds, before it answered`;
  }

  const last = stderr.trim().split("\n").at(-1)?.slice(0, 300);

  return (
    `the reading process ended ${signal ? `with ${signal}` : `with exit code ${code}`} ` +
    `before it answered${last ? `: ${last}` : ""}`
  );
}
