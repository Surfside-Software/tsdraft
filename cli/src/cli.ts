#!/usr/bin/env node
// The tsdraft command. `render` builds a drawing file once and prints a BuildState as JSON;
// `dev` serves a live preview that rebuilds on every save.
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { brief } from "./brief.ts";
import { Builder } from "./build.ts";
import { readerGone, TIMER_MAX } from "./guards.ts";
import { dxfPathProblem, render } from "./render.ts";
import type { TextCheck } from "./worker/protocol.ts";
import type { WriteOptions } from "./write.ts";

// A drawing file is TypeScript, which Node runs by stripping its types: from 22.18, or 23.6.
const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);

if (major < 22 || (major === 22 && minor < 18) || (major === 23 && minor < 6)) {
  process.stderr.write(
    `tsdraft needs Node 22.18 or later to run a drawing file. This is Node ${process.versions.node}.\n`,
  );
  process.exit(1);
}

const HELP = `Usage: tsdraft <command> [options]

Create, inspect and edit CAD drawings with TypeScript.

  render     Export a drawing and print a JSON report
  dev        Preview a drawing as you edit it
  shows      List entities in a drawing or sheet
  write      Apply edits to drawing files
  docs       Read the guide and reference offline
  mcp        Start the MCP server
  feedback   Manage feedback reports and sharing

Run tsdraft <command> --help for options, e.g. tsdraft render --help.
`;

const COMMAND_HELP = {
  render: `Usage: tsdraft render <file> [options]

Write SVG and PNG files and print a JSON report.
Example: tsdraft render plan.ts --pdf --brief

  --out <dir>              Output folder (default: out beside the file)
  --width <px>             PNG width (default: 1600)
  --pdf                    Plot layouts to PDF
  --drawing-json           Save the drawing as JSON
  --dxf <path>             Export to a .dxf file
  --view <x0,y0,x1,y1>     Draw only this rectangle
  --layout <name>          Use sheet coordinates for --view
  --draw-no-plot           Include non-plotting layers
  --brief                  Print a shorter report
  --check                  Run the project's TypeScript checker
  --ratio <n>              Check text at plot scale 1:n
  --over <file.dxf>        Check text against an underlying DXF
  --over-skip <layers>     Ignore these DXF layers (comma-separated)
  --leader-layers <layers> Treat lines on these layers as leaders (comma-separated)
  --reader <package|dir>   Choose a DWG reader
  --timeout <ms>           Build time limit (default: 10000)`,
  dev: `Usage: tsdraft dev <file> [options]

Start a local preview that updates on save.
Example: tsdraft dev plan.ts --port 5000

  --port <n>              Listen on this port (default: 4610 or a free port)
  --draw-no-plot          Include non-plotting layers
  --reader <package|dir>  Choose a DWG reader
  --timeout <ms>          Build time limit (default: 10000)`,
  shows: `Usage: tsdraft shows <file> [options]

List entities as JSON. By default, search model space.
Example: tsdraft shows plan.dxf --near 10,20 --within 5

  --sheet <name>          Search the sheet including its viewports
  --layout <name>         Search paper space only, instead of --sheet
  --near <x,y>            Sort by distance from this point
  --within <d>            Limit the search radius around --near
  --xref <name>=<file>    Follow this external reference (repeatable)
  --reader <package|dir>  Choose a DWG reader`,
  write: `Usage: tsdraft write <edit.ts>... [options]

Check edits, write copies and print the results as JSON.
Example: tsdraft write edits.ts --out revised

  --out <dir>             Output folder (default: out beside the edits)
  --root <dir>            Preserve paths relative to this folder
  --in-place              Replace originals and overwrite prior .bak backups
  --reader <package|dir>  Choose a DWG editor
  --timeout <ms>          Build time limit (default: 10000)`,
  docs: `Usage: tsdraft docs [topic]

List topics or read one offline.

  tsdraft docs setup                Get started
  tsdraft docs line                 Look up a builder call
  tsdraft docs guide                Read the entire guide
  tsdraft docs command              Read the full command reference
  tsdraft docs text-sizes [report.json]  Look up text heights by scale`,
  mcp: `Usage: tsdraft mcp

Serve the render and execute tools over standard input and output.
Example: claude mcp add tsdraft -- npx tsdraft mcp`,
  feedback: `Usage: tsdraft feedback --kind <kind> --subject <subject> [options]
       tsdraft feedback mode [on|off]
       tsdraft feedback list [--json]

Sharing is off by default. When enabled, only the report ID, kind, subject
and tsdraft version are sent. Free text stays local.
Example: tsdraft feedback --kind bug --subject render

  --kind <kind>        bug, confusing, missing_capability, wrong_docs or other
  --subject <subject>  A command, tool, library feature or general
  --expected <text>    What you expected (up to 300 characters)
  --actual <text>      What happened (up to 300 characters)
  --workaround <text>  How you worked around it (up to 300 characters)`,
};

function isCommand(name: string): name is keyof typeof COMMAND_HELP {
  return Object.hasOwn(COMMAND_HELP, name);
}

// `tsdraft mcp` gives `process.stdout.write` to stderr, so the end waits on the streams' own.
// Each stream's first failure is kept from the start, before anything is written, so that a
// failed write to one, such as a warning to a closed stderr, never ends the command before it
// has written the other.
const printed = (stream: NodeJS.WriteStream): Printed => {
  const kept: Printed = {
    stream,
    write: stream.write.bind(stream),
    failure: undefined,
    keep: (error) => (kept.failure ??= error),
  };

  stream.on("error", kept.keep);

  return kept;
};

const ERR = printed(process.stderr);
const STREAMS = [printed(process.stdout), ERR];

interface Printed {
  readonly stream: NodeJS.WriteStream;
  readonly write: NodeJS.WriteStream["write"];
  failure: Error | undefined;
  readonly keep: (error: Error) => void;
}

/** The flags of render, dev and shows that write takes none of. */
const WRITE_NOT = [
  "width",
  "port",
  "draw-no-plot",
  "pdf",
  "view",
  "layout",
  "sheet",
  "near",
  "within",
  "xref",
] as const;

/** The flags of render, dev and write that shows takes none of. */
const SHOWS_NOT = ["out", "width", "port", "timeout", "draw-no-plot", "pdf", "view"] as const;

/** The exit code for a command used wrongly, as in sysexits.h. */
const USAGE = 64;

/** The highest port a TCP server listens on. */
const PORT_MOST = 65_535;

/** The plot ratios the library takes, as `PLOT_RATIOS` gives them. */
const PLOT_RATIO_LEAST = 0.01;
const PLOT_RATIO_MOST = 1_000_000;

/** A command used wrongly: it ends with the problem and a help hint on stderr, and exit code 64. */
class Misuse extends Error {}

function usage(problem: string): never {
  throw new Misuse(problem);
}

// A rectangle or a point often starts with a negative number, which parseArgs takes for an option
// unless it is written --view=-1,...: join --view or --near and a value that starts with a number
// into one argument.
const JOINED = new Set(["--view", "--near"]);

const args = process.argv
  .slice(2)
  .flatMap((arg, i, all) =>
    JOINED.has(arg) && /^-?[\d.]/.test(all[i + 1] ?? "")
      ? []
      : JOINED.has(all[i - 1] ?? "") && /^-?[\d.]/.test(arg)
        ? [`${all[i - 1]}=${arg}`]
        : [arg],
  );

async function main(): Promise<number | undefined> {
  let parsed;

  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        out: { type: "string" },
        width: { type: "string" },
        port: { type: "string" },
        timeout: { type: "string" },
        "draw-no-plot": { type: "boolean" },
        pdf: { type: "boolean" },
        "drawing-json": { type: "boolean" },
        dxf: { type: "string" },
        ratio: { type: "string" },
        over: { type: "string" },
        "over-skip": { type: "string" },
        "leader-layers": { type: "string" },
        brief: { type: "boolean" },
        check: { type: "boolean" },
        view: { type: "string" },
        layout: { type: "string" },
        sheet: { type: "string" },
        near: { type: "string" },
        within: { type: "string" },
        xref: { type: "string", multiple: true },
        root: { type: "string" },
        "in-place": { type: "boolean" },
        reader: { type: "string" },
        kind: { type: "string" },
        subject: { type: "string" },
        expected: { type: "string" },
        actual: { type: "string" },
        workaround: { type: "string" },
        json: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    // SAFETY: parseArgs refuses an argument with a TypeError that says why.
    usage((error as Error).message);
  }

  const { positionals, values } = parsed;

  const [command, target] = positionals;

  if (args.length === 0 || (values.help && command === undefined)) {
    process.stdout.write(HELP);

    return 0;
  }

  if (command === undefined) usage("Give a command.");

  if (!isCommand(command)) usage(`Unknown command ${JSON.stringify(command)}.`);

  if (values.help) {
    process.stdout.write(COMMAND_HELP[command] + "\n");

    return 0;
  }

  if (command === "docs") {
    const sizes = target?.toLowerCase() === "text-sizes";

    if (positionals.length > (sizes ? 3 : 2) || Object.keys(values).length)
      usage("Give one topic to tsdraft docs, or leave it out to list the topics.");

    const { docs, sizesFromReport } = await import("./docs.ts");
    const file = positionals[2];
    const answer = file === undefined ? docs(target) : sizesFromReport(file);

    if (file !== undefined && answer === undefined)
      usage(
        "tsdraft docs text-sizes needs a full render report with drawing.textSizes. Run tsdraft render plan.ts > report.json.",
      );

    if (answer === undefined)
      usage(`No topic ${JSON.stringify(target)}. Run tsdraft docs to list the topics.`);
    process.stdout.write(answer);

    return 0;
  }

  const FEEDBACK_FLAGS = ["kind", "subject", "expected", "actual", "workaround", "json"] as const;

  if (command === "feedback") {
    const other = Object.keys(values).find((flag) => !FEEDBACK_FLAGS.some((f) => f === flag));

    if (other !== undefined) usage(`--${other} does not go with feedback.`);

    const [action, value, ...more] = positionals.slice(1);

    const reportFlag = ["kind", "subject", "expected", "actual", "workaround"].find((flag) =>
      Object.hasOwn(values, flag),
    );

    if (action !== undefined && reportFlag !== undefined) {
      usage(`--${reportFlag} goes with a report: tsdraft feedback --kind … --subject ….`);
    }

    if (values.json !== undefined && action !== "list") usage("--json goes with list.");

    // The mode alone is read here: with feedback off, nothing more of it is loaded.
    const { configFile, feedbackMode, MODES, OFF_MESSAGE, setFeedbackMode } =
      await import("./feedback-mode.ts");

    if (action === "mode") {
      if (more.length > 0) usage("Give one mode: on or off.");
      const mode = value === undefined ? undefined : MODES.find((m) => m === value);

      if (value !== undefined && mode === undefined) {
        usage(`A mode is on or off, not ${JSON.stringify(value)}.`);
      }

      const file = mode === undefined ? configFile() : setFeedbackMode(mode);
      const now = feedbackMode();
      const overridden = mode !== undefined && now.mode !== mode;

      process.stdout.write(
        `${JSON.stringify(
          {
            ...now,
            file,
            ...(overridden && {
              note: `TSDRAFT_FEEDBACK is set, and it wins: the mode in effect is ${now.mode}.`,
            }),
          },
          null,
          2,
        )}\n`,
      );

      return 0;
    }

    if (action !== undefined && action !== "list") {
      usage(`feedback has no ${JSON.stringify(action)}: give a report, mode or list.`);
    }

    const setting = feedbackMode();

    // A report needs feedback on; the saved copies may be listed at any time.
    if (action === undefined && setting.mode === "off") {
      process.stderr.write(`${setting.problem ?? OFF_MESSAGE}\n`);

      return 1;
    }

    const { feedbackCommand, FeedbackUsage } = await import("./feedback.ts");

    let code;

    try {
      code = await feedbackCommand(positionals.slice(1), values);
    } catch (error) {
      if (error instanceof FeedbackUsage) usage(error.message);
      throw error;
    }

    return code;
  }

  for (const flag of FEEDBACK_FLAGS) {
    if (values[flag] !== undefined) usage(`--${flag} goes with feedback.`);
  }

  if (values["drawing-json"] && command !== "render") usage("--drawing-json goes with render.");

  if (values.dxf !== undefined && command !== "render") usage("--dxf goes with render.");

  if (values.brief && command !== "render") usage("--brief goes with render.");

  if (values.check && command !== "render") usage("--check goes with render.");

  for (const flag of ["ratio", "over", "over-skip", "leader-layers"] as const) {
    if (values[flag] !== undefined && command !== "render") usage(`--${flag} goes with render.`);
  }

  if (values["over-skip"] !== undefined && values.over === undefined) {
    usage("--over-skip goes with --over.");
  }

  if (values.over !== undefined && !/\.dxf$/i.test(values.over)) {
    usage(`--over takes a DXF, not ${JSON.stringify(values.over)}.`);
  }

  if (command === "mcp") {
    if (positionals.length > 1 || Object.keys(values).length > 0) usage("mcp takes nothing more.");
    const { serve } = await import("./mcp.ts");
    await serve();

    return 0;
  }

  if (command === "write") {
    const edits = positionals.slice(1);

    if (edits.length === 0) usage("Give an edit file.");

    for (const flag of WRITE_NOT) {
      if (values[flag] !== undefined) usage(`--${flag} does not go with write.`);
    }

    const { findReaders, ReaderRefusal } = await import("./readers.ts");
    const { writeEdits } = await import("./write.ts");
    let readers;

    try {
      readers = findReaders({ cwd: process.cwd(), inputs: edits, reader: values.reader });
    } catch (error) {
      if (!(error instanceof ReaderRefusal)) throw error;
      usage(error.message);
    }

    const timeout = milliseconds(values.timeout);

    const options: WriteOptions = {
      readers,
      out: values.out,
      root: values.root,
      inPlace: values["in-place"],
      reader: values.reader,
      cwd: process.cwd(),
    };

    if (timeout !== undefined) options.limits = { timeoutMs: timeout };

    const job = await writeEdits(
      edits.map((edit) => realpath(resolve(edit))),
      options,
    );

    process.stdout.write(`${JSON.stringify(job, null, 2)}\n`);

    return job.files.every((f) => f.written) ? 0 : 2;
  }

  if (values.root !== undefined) usage("--root goes with write.");

  if (values["in-place"]) usage("--in-place goes with write.");

  if (!target) usage("Give a drawing file.");

  if (command === "shows") {
    if (positionals.length > 2) {
      usage(`shows takes one drawing file, not ${positionals.slice(1).join(", ")}.`);
    }

    for (const flag of SHOWS_NOT) {
      if (values[flag] !== undefined) usage(`--${flag} does not go with shows.`);
    }

    if (values.sheet !== undefined && values.layout !== undefined) {
      usage("--sheet asks about a whole sheet, and --layout about its paper alone: give one.");
    }

    if (values.within !== undefined && values.near === undefined)
      usage("--within goes with --near.");
    const xrefs: Record<string, string> = {};

    for (const given of values.xref ?? []) {
      const at = given.indexOf("=");

      if (at <= 0 || at === given.length - 1) usage(`--xref ${given}: give <name>=<file>.`);
      xrefs[given.slice(0, at)] = resolve(given.slice(at + 1));
    }

    const near = values.near === undefined ? undefined : point(values.near);
    const { shows } = await import("./shows.ts");
    const { ReaderRefusal } = await import("./readers.ts");

    const answered = await shows({
      file: resolve(target),
      xrefs,
      ...(values.sheet !== undefined && { sheet: values.sheet }),
      ...(values.layout !== undefined && { layout: values.layout }),
      ...(near !== undefined && { near }),
      ...(values.within !== undefined && { within: distance(values.within) }),
      ...(values.reader !== undefined && { reader: values.reader }),
    }).catch((cause: unknown) => {
      if (cause instanceof ReaderRefusal) usage(cause.message);
      throw cause;
    });

    process.stdout.write(`${JSON.stringify(answered.json, null, 2)}\n`);

    return answered.code;
  }

  for (const flag of ["sheet", "near", "within", "xref"] as const) {
    if (values[flag] !== undefined) usage(`--${flag} goes with shows.`);
  }

  // Node reports real paths in stacks and to the import hooks, so the build works with the real
  // path of the file, and so of its project, to place errors and watch imports through a symlink.
  const file = realpath(resolve(target));

  if (values.dxf !== undefined) {
    const problem = dxfPathProblem(file, values.dxf, values.over);

    if (problem !== undefined) usage(`${problem}.`);
  }

  const timeout = milliseconds(values.timeout) ?? 10_000;

  if (positionals.length > 2) {
    usage(`${command} takes one drawing file, not ${positionals.slice(1).join(", ")}.`);
  }

  if (values.port !== undefined && command !== "dev") usage("--port goes with dev.");

  for (const flag of ["out", "width"] as const) {
    if (values[flag] !== undefined && command === "dev") usage(`--${flag} does not go with dev.`);
  }

  if (values.view !== undefined && command !== "render") usage("--view goes with render.");

  if (values.layout !== undefined && values.view === undefined) usage("--layout goes with --view.");

  if (values.pdf && command !== "render") usage("--pdf goes with render.");

  if (values.pdf && values.view !== undefined)
    usage("--pdf plots whole sheets, and --view draws one rectangle.");

  if (values.pdf && values["draw-no-plot"]) {
    usage(
      "--pdf plots the sheets as they plot, and --draw-no-plot draws layers a plot leaves out.",
    );
  }

  if (command === "dev") {
    const port = number(values.port, "--port");

    if (port !== undefined && port > PORT_MOST) {
      usage(`--port must be at most ${PORT_MOST}, not ${JSON.stringify(values.port)}`);
    }

    const { dev } = await import("./dev.ts");

    // `dev` serves until it is stopped and never ends through `exit`, so from here a failed write
    // is its own. A misuse above still ends through `exit`.
    for (const { stream, keep } of STREAMS) stream.off("error", keep);
    await dev(file, {
      port,
      timeout,
      drawNoPlot: values["draw-no-plot"] === true,
      ...(values.reader !== undefined && { reader: values.reader }),
    });
  } else {
    const width = number(values.width, "--width") ?? 1600;
    const view = values.view === undefined ? undefined : rectangle(values.view);

    const textCheck = textCheckOf(values);

    const builder = new Builder({
      timeout,
      warm: false,
      ...(textCheck !== undefined && { textCheck }),
      drawNoPlot: values["draw-no-plot"] === true,
      drawingJson: values["drawing-json"] === true,
      dxf: values.dxf !== undefined,
      ...(values.reader !== undefined && { reader: values.reader }),
      view:
        view &&
        (values.layout === undefined ? { box: view } : { box: view, layout: values.layout }),
    });

    // A signal ends the command without its exit handler, so the compiler, in a process group
    // of its own, is ended first, and the signal then ends the command as it would have.
    if (values.check) {
      const { endChecks } = await import("./check.ts");

      for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
        process.once(signal, () => {
          endChecks();
          process.kill(process.pid, signal);
        });
      }
    }

    const { state, code } = await render(file, {
      builder,
      closeBuilder: true,
      width,
      pdf: values.pdf === true,
      drawingJson: values["drawing-json"] === true,
      ...(values.dxf !== undefined && { dxf: values.dxf }),
      ...(values.reader !== undefined && { reader: values.reader }),
      check: values.check === true,
      ...(values.out !== undefined && { out: values.out }),
      ...(view !== undefined && { view }),
    });

    const printed = values.brief ? brief(state, code, process.cwd()) : state;
    process.stdout.write(`${JSON.stringify(printed, null, 2)}\n`);

    return code;
  }

  return undefined;
}

let code: number | undefined;

try {
  code = await main();
} catch (error) {
  if (!(error instanceof Misuse)) throw error;
  const command = args[0];
  const name = command && isCommand(command) ? `tsdraft ${command}` : "tsdraft";
  process.stderr.write(`${error.message}\nRun ${name} --help for usage.\n`);
  code = USAGE;
}

if (code !== undefined) await exit(code);

/**
 * Ends the command once what it printed has left it. A pipe takes 64 KB at once and the rest
 * waits in the process, which `process.exit` alone would drop. A reader that has gone, `EPIPE`,
 * takes nothing more, and the command ends all the same. Any other failed write to stdout, which
 * carries the answer, such as a full disk, ends it with the error on stderr and exit code 1. A
 * failed write to stderr alone keeps the command's own code: it carries only words beside the
 * answer, such as a misuse's help. A stream the command wrote nothing to is never written to here.
 */
async function exit(status: number): Promise<never> {
  // A write that fails reports it on a later turn.
  await new Promise((done) => setImmediate(done));

  const [out, err] = await Promise.all(STREAMS.map(flushed));

  if (out !== undefined && !readerGone(out)) {
    const message = `tsdraft: stdout could not be written: ${out.message}\n`;

    if (err === undefined) await new Promise((done) => ERR.write(message, done));
    process.exit(1);
  }

  process.exit(status);
}

/** The first failure of what the command wrote to a stream, once all of it has left. */
function flushed(printed: Printed): Promise<Error | undefined> {
  const { stream, write } = printed;

  if (printed.failure ?? stream.errored) return Promise.resolve(printed.failure ?? stream.errored!);

  if (stream.writableLength === 0) return Promise.resolve(undefined);

  // What waits is written in order, so an empty write's callback comes once all of it has left.
  return new Promise((done) => {
    stream.once("error", done);
    write("", "utf8", (error) => done(error ?? stream.errored ?? undefined));
  });
}

function realpath(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    // Missing: the build reports it.
    return path;
  }
}

/** The rectangle `--view` names: four numbers with commas between, the second corner above the first. */
function rectangle(value: string): [number, number, number, number] {
  const parts = value.split(",").map((part) => (part.trim() === "" ? NaN : Number(part)));
  const [x0 = NaN, y0 = NaN, x1 = NaN, y1 = NaN] = parts;

  if (parts.length !== 4 || !parts.every(Number.isFinite) || !(x1 > x0 && y1 > y0)) {
    usage(
      `--view must be x0,y0,x1,y1, the lower-left and the upper-right corner of a rectangle, not ${JSON.stringify(value)}`,
    );
  }

  return [x0, y0, x1, y1];
}

/** The point `--near` names: two numbers with a comma between. */
function point(value: string): [number, number] {
  const parts = value.split(",").map((part) => (part.trim() === "" ? NaN : Number(part)));

  if (parts.length !== 2 || !parts.every(Number.isFinite)) {
    usage(`--near must be x,y, not ${JSON.stringify(value)}`);
  }

  return [parts[0]!, parts[1]!];
}

/** What `--ratio`, `--over`, `--over-skip` and `--leader-layers` give the text warnings. */
function textCheckOf(values: {
  readonly ratio?: string | undefined;
  readonly over?: string | undefined;
  readonly "over-skip"?: string | undefined;
  readonly "leader-layers"?: string | undefined;
}): TextCheck | undefined {
  const ratio = values.ratio === undefined ? undefined : Number(values.ratio);

  if (ratio !== undefined && !(ratio >= PLOT_RATIO_LEAST && ratio <= PLOT_RATIO_MOST)) {
    usage(
      `--ratio must be a number from ${PLOT_RATIO_LEAST} to ${PLOT_RATIO_MOST}, not ${JSON.stringify(values.ratio)}`,
    );
  }

  const layers = (value: string | undefined) =>
    value
      ?.split(",")
      .map((name) => name.trim())
      .filter((name) => name !== "");

  const overSkip = layers(values["over-skip"]);
  const leaderLayers = layers(values["leader-layers"]);

  const check: TextCheck = {
    ...(ratio !== undefined && { ratio }),
    ...(values.over !== undefined && { over: resolve(values.over) }),
    ...(overSkip !== undefined && { overSkip }),
    ...(leaderLayers !== undefined && { leaderLayers }),
  };

  return Object.keys(check).length === 0 ? undefined : check;
}

function distance(value: string): number {
  const n = Number(value);

  if (!Number.isFinite(n) || n < 0)
    usage(`--within must be a distance of 0 or more, not ${JSON.stringify(value)}`);

  return n;
}

function number(value: string | undefined, flag: string): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);

  if (!Number.isInteger(n) || n <= 0) {
    usage(`${flag} must be a positive whole number, not ${JSON.stringify(value)}`);
  }

  return n;
}

function milliseconds(value: string | undefined): number | undefined {
  const n = number(value, "--timeout");

  if (n !== undefined && n > TIMER_MAX)
    usage(`--timeout must be at most ${TIMER_MAX}, not ${JSON.stringify(value)}`);

  return n;
}
