// `check` in a program of `tsdraft mcp`'s `execute`, and `render --check`: the project's own
// TypeScript compiler, run as `tsc --noEmit`, with what it reports as data. It runs in the server,
// so that the end of the program, its cancel or its deadline ends the compiler too.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { isObject, isString } from "./guards.ts";

/** How long `check` lets the compiler run unless the program says otherwise. */
export const CHECK_TIMEOUT = 60_000;

/** The end of what the compiler printed, given when it reported nothing `check` can read. */
const OUTPUT_LIMIT = 2_000;

export interface CheckDiagnostic {
  /** The file, from the server's folder, as the compiler names it. None for the project itself. */
  readonly file?: string;
  readonly line?: number;
  readonly column?: number;
  readonly severity: string;
  /** Such as `TS2345`. */
  readonly code: string;
  /** Its whole message, each line of a chain on a line of its own. */
  readonly message: string;
}

export interface Checked {
  /** Whether the compiler reported no error. */
  readonly ok: boolean;
  /** The version of TypeScript that checked. */
  readonly typescript: string;
  readonly diagnostics: readonly CheckDiagnostic[];
}

export interface CheckOptions {
  readonly timeout: number;
  readonly signal: AbortSignal;
}

/** How the compiler ended, and all it printed. */
interface Ran {
  readonly code: number;
  readonly output: string;
}

/** The most the compiler may print. */
const OUTPUT_MAX = 64 * 1024 * 1024;

/**
 * Each compiler running, by how to end it. TypeScript's launcher may start the compiler as a
 * process of its own, so it runs in a group of its own, which ends whole, and when the server
 * exits, whatever the path to the exit.
 */
const running = new Set<() => void>();

/** Ends every compiler running, as before the process ends on a signal. */
export function endChecks(): void {
  for (const end of running) end();
}

process.on("exit", endChecks);

/** Runs the compiler of the project in `cwd` as `tsc --noEmit`, with the tsconfig.json there. */
export async function check(cwd: string, options: CheckOptions): Promise<Checked> {
  const { version, tsc } = typescriptOf(cwd);
  // The project named, so that the compiler never takes a tsconfig.json from a folder above.
  const args = [tsc, "--noEmit", "--pretty", "false", "--project", cwd];

  const { code, output } = await new Promise<Ran>((done, fail) => {
    if (options.signal.aborted) return fail(new Error("check was cancelled"));
    const windows = process.platform === "win32";
    const child = spawn(process.execPath, args, { cwd, detached: !windows, stdio: "pipe" });
    let output = "";
    let why: string | null = null;
    let settled = false;
    let exited = false;

    const settle = (ran: Ran | Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      running.delete(cancel);
      options.signal.removeEventListener("abort", cancel);

      if (ran instanceof Error) fail(ran);
      else done(ran);
    };

    const end = (reason: string) => {
      why ??= reason;

      try {
        // On Windows the launcher starts the compiler as a process of its own, which the tree
        // kill takes too, and at once, so that it also serves the exit handler.
        if (windows && child.pid !== undefined) {
          spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
        }

        if (!windows && child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
        // The launcher at least, even where the tree kill could not run.
        else child.kill("SIGKILL");
      } catch {
        // It has ended already.
      }

      // Its process has gone already: what it started may hold the pipes, so answer now.
      if (exited) settle(new Error(why));
    };

    const cancel = () => end("check was cancelled");
    // First, so that a process that could not start fails the check, never the server.
    child.once("error", (error) => {
      end(`tsc did not run: ${error.message}`);
      settle(new Error(why ?? error.message));
    });

    running.add(cancel);
    options.signal.addEventListener("abort", cancel, { once: true });

    const timer = setTimeout(
      () => end(`tsc ran for longer than ${options.timeout} ms and was ended`),
      options.timeout,
    );

    for (const stream of [child.stdout, child.stderr]) {
      stream?.setEncoding("utf8");

      stream?.on("data", (chunk: string) => {
        output += chunk;

        if (output.length > OUTPUT_MAX) end(`tsc printed more than ${OUTPUT_MAX} characters`);
      });
    }

    // A check that was ended answers once its process has gone, without waiting for pipes that
    // something it started may still hold.
    // So does one that a signal ended, after its group, which may hold the pipes, is ended too.
    child.once("exit", (_code, signal) => {
      exited = true;

      if (why !== null) settle(new Error(why));
      else if (signal !== null) end("tsc was ended by a signal");
    });

    child.once("close", (exitCode) => {
      if (why !== null) settle(new Error(why));
      else if (exitCode === null) settle(new Error("tsc was ended by a signal"));
      else settle({ code: exitCode, output });
    });
  });

  const diagnostics = diagnosticsOf(output);

  // A failure the compiler reports as no diagnostic, such as its help when it finds no
  // tsconfig.json, is the call's error rather than an empty list.
  if (code !== 0 && diagnostics.length === 0) {
    const tail = output.trim().slice(-OUTPUT_LIMIT);

    throw new Error(
      `tsc ended with code ${code} and reported no diagnostic. What it printed: ${tail}`,
    );
  }

  return {
    ok: code === 0 && !diagnostics.some((d) => d.severity === "error"),
    typescript: version,
    diagnostics,
  };
}

/** A TypeScript a project installed. */
interface Typescript {
  readonly version: string;
  /** The path of its `tsc`, which Node runs. */
  readonly tsc: string;
}

/** The TypeScript the project in `from` installed. */
function typescriptOf(from: string): Typescript {
  let manifest: string;

  try {
    manifest = createRequire(join(from, "package.json")).resolve("typescript/package.json");
  } catch {
    throw new Error(
      `check runs the project's own TypeScript, and none is installed from ${from}: install typescript and @types/node, as the guide's "Setup" says`,
    );
  }

  const json: unknown = JSON.parse(readFileSync(manifest, "utf8"));
  const version = isObject(json) && "version" in json ? json.version : null;
  const bin = isObject(json) && "bin" in json ? json.bin : null;
  const path = isObject(bin) && "tsc" in bin && isString(bin.tsc) ? bin.tsc : null;

  if (!isString(version) || path === null) {
    throw new Error(`The TypeScript at ${dirname(manifest)} names no tsc`);
  }

  return { version, tsc: resolve(dirname(manifest), path) };
}

const LOCATED = /^(.+)\((\d+),(\d+)\): (error|warning|message) (TS\d+): (.*)$/;
const GLOBAL = /^(error|warning|message) (TS\d+): (.*)$/;

/** The diagnostics of `tsc --pretty false`: one a line, a chain's further lines indented. */
export function diagnosticsOf(output: string): CheckDiagnostic[] {
  const found: CheckDiagnostic[] = [];

  for (const line of output.split(/\r?\n/)) {
    const at = LOCATED.exec(line);
    const global = at ? null : GLOBAL.exec(line);
    const last = found.at(-1);

    if (at) {
      found.push({
        file: at[1] ?? "",
        line: Number(at[2]),
        column: Number(at[3]),
        severity: at[4] ?? "error",
        code: at[5] ?? "",
        message: at[6] ?? "",
      });
    } else if (global) {
      found.push({
        severity: global[1] ?? "error",
        code: global[2] ?? "",
        message: global[3] ?? "",
      });
    } else if (last && /^\s+\S/.test(line)) {
      found[found.length - 1] = { ...last, message: `${last.message}\n${line.trim()}` };
    }
  }

  return found;
}
