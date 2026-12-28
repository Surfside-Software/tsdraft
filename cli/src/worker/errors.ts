// Locates errors and diagnostic calls in the drawing's code and records missing imports.
import { readFileSync } from "node:fs";
import { isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { CallSite, Diagnostic } from "tsdraft";
import type { BuildDiagnostic, BuildError } from "../state.ts";
import { isBigint, isString } from "../guards.ts";
import type { FileVersion } from "./protocol.ts";
import { tracked } from "./imports.ts";

/** The fields of a thrown value that the worker reads, as the file gives each. */
interface ThrownFields {
  readonly name?: unknown;
  readonly code?: unknown;
  readonly url?: unknown;
  readonly diagnostics?: unknown;
}

/**
 * This command's own code and the library beside it, built and as source, which are never the
 * user's code.
 */
const ownCode = ["../", "../../../dist/", "../../../src/"].map((folder) =>
  fileURLToPath(new URL(folder, import.meta.url)),
);

/** Gives the file of a diagnostic's `call` as a path, as `error.file` is: Node's stack has a URL. */
export function withPath<D extends Pick<Diagnostic, "call">>(d: D): D {
  return d.call ? { ...d, call: { ...d.call, file: toPath(d.call.file) } } : d;
}

/**
 * The diagnostics of a `DrawingError`, as `toDXF` and the builder throw. Matched by shape:
 * tsdraft may be another copy.
 */
export function drawingErrorDiagnostics(
  cause: unknown,
  stack: string,
  root: string,
): BuildDiagnostic[] {
  if (!(cause instanceof Error) || cause.name !== "DrawingError") return [];
  const { diagnostics }: ThrownFields = cause;

  if (!Array.isArray(diagnostics)) return [];

  const problems: Diagnostic[] = diagnostics.map(withPath);
  const problem = problems[0];

  // A builder refusal has one diagnostic. Match its call on the stack because a lint
  // error can name a call made long before the throw.
  if (problems.length !== 1 || !problem?.call) return problems;
  const { call } = problem;
  const frames = stackFrames(stack.split("\n"));

  const index = frames.findIndex(
    (f) => f.file === call.file && f.line === call.line && f.column === call.column,
  );

  if (index < 0) return problems;
  const caller = frames.find((f, i) => i > index && inProject(f.file, root));

  return caller ? [{ ...problem, caller }] : problems;
}

/** The file an import named that does not exist, so its creation can be watched. */
export function missingFile(cause: unknown): FileVersion[] {
  if (!(cause instanceof Error)) return [];
  const thrown: ThrownFields = cause;

  if (thrown.code !== "ERR_MODULE_NOT_FOUND") return [];
  const { url } = thrown;
  const named = /^Cannot find module '([^']+)'/.exec(cause.message)?.[1];

  const path =
    isString(url) && url.startsWith("file:") ? fileURLToPath(url) : named && toPath(named);

  return path && isAbsolute(path) && tracked(path) ? [[path, null]] : [];
}

/** Whether the file is the user's code, to place an error in. */
function inProject(path: string, root: string): boolean {
  return (
    path.startsWith(root + sep) && tracked(path) && !ownCode.some((dir) => path.startsWith(dir))
  );
}

function stackFrames(lines: readonly string[]): CallSite[] {
  return lines.flatMap((l) => {
    const m = /^\s+at .*?\(?((?:file:\/\/)?\/[^\s()]+):(\d+):(\d+)\)?$/.exec(l);

    return m ? [{ file: toPath(m[1]!), line: Number(m[2]), column: Number(m[3]) }] : [];
  });
}

/** An error about the default export, placed at the `export default` line when there is one. */
export function atExport(file: string, message: string): BuildError {
  let line: number | null = null;

  try {
    const index = readFileSync(file, "utf8")
      .split("\n")
      .findIndex((l) => /\bexport\s+default\b/.test(l));

    if (index >= 0) line = index + 1;
  } catch {
    // Unreadable now; the message still says what to fix.
  }

  return { name: "Error", message, code: null, file, line, column: null, stack: "" };
}

/** A drawing can throw anything, even a circular object or one whose getters throw. */
function thrownValue(cause: unknown): string {
  if (isString(cause)) return cause;

  try {
    return JSON.stringify(cause) ?? "undefined";
  } catch {
    return isBigint(cause) ? `${cause}n` : "a value that cannot be written as JSON";
  }
}

/** Turns whatever the file threw into a `BuildError` that points at the user's code. */
export function describe(cause: unknown, root: string): BuildError {
  if (!(cause instanceof Error)) {
    return {
      name: "Error",
      message: `The file threw ${thrownValue(cause)}`,
      code: null,
      ...nowhere,
      stack: "",
    };
  }

  const stack = cause.stack ?? "";
  const thrown: ThrownFields = cause;
  const { code } = thrown;

  // Node reads a .ts file as CommonJS when the project's package.json says so, as `npm init`'s does.
  const commonjs =
    cause instanceof SyntaxError &&
    cause.message.startsWith("Cannot use import statement outside a module");

  return {
    name: cause.name,
    message: commonjs
      ? `${cause.message}. Set "type": "module" in the project's package.json, or name the file .mts`
      : cause.message,
    code: isString(code) ? code : null,
    ...locate(cause, stack, root),
    stack,
  };
}

const nowhere = { file: null, line: null, column: null };

function locate(
  error: Error,
  stack: string,
  root: string,
): Pick<BuildError, "file" | "line" | "column"> {
  const lines = stack.split("\n");
  // A syntax error starts its stack with "path:line", the source around it and a caret line.
  const head = /^((?:file:\/\/)?[^\s]+):(\d+)$/.exec(lines[0] ?? "");

  if (head) {
    const caret = lines.findIndex((l) => /^\s*\^+\s*$/.test(l));

    return {
      file: toPath(head[1]!),
      line: Number(head[2]),
      column: caret > 0 ? lines[caret]!.indexOf("^") + 1 : null,
    };
  }

  // The innermost frame of the user's code. tsdraft's frames lie outside the project or in
  // `ownCode`, as this worker's do, so a throw inside either lands on the call that led to it.
  const frame = stackFrames(lines).find((f) => inProject(f.file, root));

  if (frame) return frame;
  // "Cannot find module '/x/y.ts' imported from /x/drawing.ts" names the importer.
  const importer = / imported from (\S+)$/.exec(error.message);

  if (importer) return { file: toPath(importer[1]!), line: null, column: null };

  return nowhere;
}

export function toPath(location: string): string {
  return location.startsWith("file://") ? fileURLToPath(location) : location;
}
