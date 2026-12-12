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
import type { TextCheck } from "./worker.ts";
import type { WriteOptions } from "./write.ts";

// A drawing file is TypeScript, which Node runs by stripping its types: from 22.18, or 23.6.
const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);

if (major < 22 || (major === 22 && minor < 18) || (major === 23 && minor < 6)) {
  process.stderr.write(
    `tsdraft needs Node 22.18 or later to run a drawing file. This is Node ${process.versions.node}.\n`,
  );
  process.exit(1);
}

const HELP = `Usage:
  tsdraft render <file> [--out <dir>] [--width <px>] [--timeout <ms>] [--pdf]
                        [--drawing-json] [--dxf <path>] [--draw-no-plot]
                        [--view <x0,y0,x1,y1> [--layout <name>]]
                        [--brief] [--check]
                        [--ratio <n>] [--over <file.dxf> [--over-skip <layers>]]
                        [--leader-layers <layers>]
  tsdraft dev <file> [--port <n>] [--timeout <ms>] [--draw-no-plot]
  For a DXF, a DWG or an edit file, either takes [--reader <package or folder>]
  tsdraft shows <drawing file> [--sheet <layout> | --layout <layout>]
                [--near <x,y> [--within <d>]] [--xref <name>=<file>]... [--reader <package>]
  tsdraft write <edit file>... [--in-place] [--out <dir>] [--root <dir>]
                [--reader <package>] [--timeout <ms>]
  tsdraft docs [topic]
  tsdraft docs text-sizes [report.json]
  tsdraft mcp
  tsdraft feedback --kind <kind> --subject <subject> [--expected <text>]
                   [--actual <text>] [--workaround <text>]
  tsdraft feedback mode [on | off]
  tsdraft feedback list [--json]

A drawing file is a TypeScript module whose default export is a Drawing, or a
function that returns one. It may also be a DXF, or a DWG that a reader the
project installs reads: its pictures are the file as the leading CAD app shows
it, model space and each layout as it plots, read with geometry, and the JSON's
read-picture warnings say what they could not draw as the file holds it.

An edit file, whose default export is editDrawing(...), is drawn as the file it
edits will plot after the edit, with a second picture of what the edit changes:
what it does not reach faint, what it erases dashed in red, what it moves or
stretches dashed in amber where it was and drawn where it goes, and what it copies
or adds drawn where it goes. The JSON's edit
gives each statement with its call and its box, and lintEdit's errors exit 2. A
file whose SHA-256 is not the edit's is drawn as it is, with an edit-hash error.
An edit file that gives ratio, the scale model space plots at (240 for
1" = 20'), hears of each text and leader it adds or moves that comes within
1/32 in on paper of other text, a leader, linework or a symbol, and of two
leaders that cross by more than 1/64 in, as inspectReadText warns with a scale.
Without ratio it hears of no linework.

render  Builds the file once, writes <name>.svg and <name>.png to --out (default:
        an out folder beside the file), and prints the result as JSON. Exits 0
        when it built with no lint errors, 2 when lint reported errors, and 1
        when the build failed before lint could report or a picture could not be
        written. Without the optional PNG renderer it
        writes the SVG, gives the reason as outputs.pngError and exits as above.
        Read the pictures at the paths in outputs. A picture this run did not
        write is removed from the default out folder, and left alone in --out;
        a run with --view removes only an earlier view.
        A drawing with layouts also gets <name>.layout-<layout>.svg and .png for
        each, the sheet as it plots, listed in outputs.layouts. An edit file also
        gets <name>.changes.svg and .png, and <name>.layout-<layout>.changes.svg
        and .png, listed in outputs.changes, unless it gives an xref a new path.
        With --pdf it also plots the sheets: <name>.pdf, the set, a page for each
        layout in order, as outputs.pdf, and <name>.layout-<layout>.pdf for each
        sheet alone, as outputs.layouts[].pdf.
        With --drawing-json it also writes <name>.drawing.json, the whole drawing
        as toJSON writes it, which fromJSON reads back, as outputs.drawingJson.
shows   Reads a DXF, or a file of another format through its reader, and prints
        as JSON what it shows: with --sheet, the layout's paper and what each
        viewport that is on shows of model space, through inserts and xrefs, with
        each box on the paper; with --layout, the layout's paper alone; else model
        space. With --near, only what comes within --within of the point, nearest
        first. Each entity comes with its handle, the inserts it was reached
        through, its kind, layer, color, box and text. An xref is followed only
        where --xref gives its file. A file is read once for each hash of its bytes,
        and the read is kept in the project's node_modules/.cache/tsdraft.
dev     Serves a live preview on localhost that rebuilds on every save of the
        file or a file it imports. Also serves /state.json, which with
        ?after=<build> waits for a newer build, /drawing.svg, /drawing.png?width=,
        /drawing.pdf, the set, and /events. Add layout=<name> to a picture's URL
        for a layout's sheet, and for an edit file changes=1 for the picture of
        what it changes.

docs    Lists guide sections and builder calls. Give a topic such as setup or
        linearDimension to read it offline.

mcp     Serves the command as an MCP server on stdin and stdout, for an agent
        whose harness speaks MCP, such as \`claude mcp add tsdraft -- npx tsdraft mcp\`.
        Its tool render builds a file as render does and answers with a short
        brief of the build and the pictures as images; execute runs a JavaScript
        program over builds and reads, and answers with only what it returns.

feedback  Files a report of where tsdraft got in an agent's way, for its
        maintainer. Off unless the user turns it on with mode on, or
        TSDRAFT_FEEDBACK=on, which wins over the saved mode. With it on, only a
        report's id, kind, subject and tsdraft version leave the machine; its
        texts never do. --kind is bug, confusing, missing_capability,
        wrong_docs or other. --subject is a command, an MCP tool (render,
        execute), a part of the library (lint, toSVG, toDXF, standard, edit,
        read, measureText) or general. --expected, --actual and --workaround,
        at most 300 characters each, stay in the copy saved in
        TSDRAFT_FEEDBACK_DIR or tsdraft's state folder. DO_NOT_TRACK,
        TSDRAFT_TELEMETRY=0 and CI stop the send and keep the copy. A report is
        sent once, when it is filed, and what became of the send is recorded in
        its copy. list prints the saved reports.
        What is sent, and what never is: https://github.com/Surfside-Software/tsdraft/blob/main/docs/command.md#agent-feedback

write   Makes the edited copy of the file each edit file names, and prints the
        job as JSON. An edit file is a TypeScript module whose default export is
        editDrawing({ file, sha256, name }, ...). A copy goes to the source's
        path from the job's root under --out (default: an out folder beside the
        edit files), only once the checks of every job pass on it: read back,
        structure, before and after, lint and the changed sheets. The root is
        --root, or the deepest folder that holds every source and every sheet
        the edits name. A source whose SHA-256 is not the edit's is refused; a
        lock beside it is a warning, and an edit lintEdit gives an error for is
        refused. files[].diagnostics holds what lintEdit gives, errors first:
        each error of a refused edit, and the warnings of any, such as a font
        the pictures draw in another. A warning never changes the exit code. It
        never writes a source's own path but with --in-place. Exits 0 when every
        copy was written, and 2 when any was not, with the reason in
        files[].reason and the check of the source that refused it in
        files[].refusedBy. A .dwg needs an installed package that edits it, or
        --reader.
        With --in-place, it writes each copy into the firm's file itself, and
        every file of the job or none: a lock beside a source refuses it, and
        once all pass, each source's lock and SHA-256 are checked again, the
        source is renamed to <name>.bak, an older one removed first, and the
        copy takes its place. The pictures still go to --out.

--width    PNG width in pixels. Default 1600.
--view     With render, draws one rectangle and nothing else, as <name>.view.svg
           and .png, listed in outputs.view: from its lower-left corner x0,y0
           to its upper-right x1,y1, in drawing units of model space. Use it to
           read small text, and give it the bounds of a diagnostic. It limits
           only the pictures: --drawing-json and --dxf still write the whole
           drawing.
--layout   With --view, the rectangle is on this layout's sheet, in paper units.
--pdf      With render, plots the sheets to PDF as well, as listed above.
--drawing-json  With render, writes the drawing of a drawing file as JSON as
           well, as listed above, with every path and text it holds. The same
           drawing gives the same bytes. None is written, and one from an earlier
           run is removed, when the build reports an error, when the drawing
           holds a value that is not plain data or names a file by an absolute
           path or one outside the project, when its JSON does not read back as
           the same bytes, and for a DXF, a DWG or an edit file:
           outputs.drawingJsonError says why.
--dxf      With render, writes the drawing's DXF, as toDXF writes it, to this
           path, as outputs.dxf. When the build reports an error, none is
           written, the file at the path is removed, and outputs.dxfError says
           why; a build that fails leaves it alone. For an edit file of a DXF it
           writes the edited copy, as write makes it, with write's checks and
           refusals: it replaces only a copy a write or a render made there, and
           leaves the path alone when it writes none. For one of a DWG,
           dxfError gives the write command. A run that would exit 0 and writes
           no DXF exits 1. The path ends in .dxf.
--brief    With render, prints the brief that mcp's render answers with, in
           place of the whole JSON: ok, code, counts, the diagnostics counted by
           rule and the first of them, and the pictures, with paths from the
           working folder.
--check    With render, also runs the project's own TypeScript as tsc --noEmit
           while it builds, as the JSON's typescript. An option name the types
           lack, which the build drops, is a tsc error: a run that would exit 0
           then exits 2. It checks the whole project, in
           the nearest folder with a tsconfig.json from the drawing's up to its
           package.json's. Without TypeScript or a tsconfig.json there,
           typescript.error says why and the exit code is the build's.
--ratio    With render of a drawing file, the scale model space plots at, as
           fromPaper takes it: 480 for 1" = 40'. Its text warnings then hold
           model space's text to 1/32 in on paper clear of other text and of
           leaders, as inspectText warns with a scale. Without it, text warns
           only where it overlaps.
--over     With render of a drawing file, a DXF the drawing is drawn over and
           does not include, such as a survey. Its text and leaders warn where
           they come near the file's text, leaders, linework and symbols, the
           last two only with --ratio; the file's own against each other never.
           A warning's overHandle names the file's entity.
--over-skip  Layers of --over to leave out, comma-separated, such as contours.
--leader-layers  Layers of the drawing, comma-separated, whose lines and open
           polylines are leaders: each chain of them is one, whose note is the
           text nearest one of its ends. It then warns where it comes near any
           other text, or crosses another leader.
--draw-no-plot  Draws the layers that do not plot too. The pictures leave them
           out by default, as a plot does.
--reader   The package that reads a DWG, an edit file's among them, by its name in
           the project or the path to its folder. Without it, the project's
           packages, then those beside the running tsdraft; a refusal names
           where it looked.
--port     Default 4610. When it is taken and no port was given, a free one.
--timeout  How long a build may run. Default 10000, at most 2147483647. The
           build of a DXF or a DWG takes at least 150000, as long as its read
           may take.

Misuse prints this to stderr and exits 64, so stdout holds only JSON.

docs/guide.md in this package tells an agent how to work with tsdraft:
https://tsdraft.com/docs/guide
`;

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

/** A command used wrongly: it ends with the problem and the help on stderr, and exit code 64. */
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

  if (values.help) {
    process.stdout.write(HELP);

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

  if (!command || !["render", "dev", "shows", "write", "mcp", "feedback"].includes(command)) {
    usage("Give a command: render, dev, shows, write, docs, mcp or feedback.");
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
  process.stderr.write(`${error.message}\n\n${HELP}`);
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
