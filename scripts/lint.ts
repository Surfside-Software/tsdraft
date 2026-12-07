// The lint of every package and the root. It runs oxlint and fails on every problem oxlint
// reports, warnings included, and on every comment that turns a rule off, except the old ones
// that lint-baseline.json, beside the package.json of the directory it runs in, still lists. That
// file only shrinks: it fails too when it allows more of a problem than there is.
//
//   node ../tsdraft/scripts/lint.ts [paths]
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { delimiter, resolve } from "node:path";
import { isKeyed, isNumber, isString, type Json } from "../src/guards.ts";

const BASELINE = "lint-baseline.json";

/** What a disable comment counts as in the baseline. */
const DISABLE = "disable comment";

// One after a quote is text, as in a test of this file.
const DISABLE_COMMENT = /(?<!["'`])(?:\/\/|\/\*)\s*(?:oxlint|eslint)-disable/;

const SOURCE = /\.[cm]?[jt]sx?$/;

/** One problem: its file, from the directory lint runs in, its kind and where it is. */
interface Problem {
  readonly file: string;
  readonly kind: string;
  readonly text: string;
}

const key = (file: string, kind: string): string => `${file}\0${kind}`;

/** A problem as oxlint's JSON reports it. */
interface Diagnostic {
  readonly filename: string;
  readonly code?: unknown;
  readonly message?: unknown;
  readonly help?: unknown;
  readonly labels?: unknown;
}

function isDiagnostic(value: unknown): value is Diagnostic {
  return isKeyed(value) && isString(value.filename);
}

/** The problems oxlint reports in `paths`. */
function oxlint(paths: readonly string[]): Problem[] {
  const bin = resolve("node_modules", ".bin");

  const run = spawnSync("oxlint", ["--format=json", ...paths], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` },
    maxBuffer: 256 * 1024 * 1024,
  });

  const report: Json = run.status === 0 || run.status === 1 ? JSON.parse(run.stdout) : null;

  const diagnostics =
    isKeyed(report) && Array.isArray(report.diagnostics) ? report.diagnostics : undefined;

  if (diagnostics === undefined || !diagnostics.every(isDiagnostic)) {
    throw new Error(`oxlint failed (${run.status ?? run.signal}):\n${run.stderr}${run.stdout}`);
  }

  return diagnostics.map((d) => {
    const kind = isString(d.code) ? d.code : "oxlint";
    const label = Array.isArray(d.labels) ? d.labels[0] : undefined;
    const span = isKeyed(label) && isKeyed(label.span) ? label.span : {};
    const where = `${isNumber(span.line) ? span.line : 0}:${isNumber(span.column) ? span.column : 0}`;
    const message = isString(d.message) ? d.message : "";
    const help = isString(d.help) ? ` ${d.help}` : "";

    return { file: d.filename, kind, text: `${d.filename}:${where}: ${kind}: ${message}${help}` };
  });
}

/** Every comment in `paths` that turns a lint rule off, in the files git tracks or would. */
function disableComments(paths: readonly string[]): Problem[] {
  const files = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...paths],
    { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  );

  return files
    .split("\0")
    .filter((file) => SOURCE.test(file) && existsSync(file))
    .flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((text, i) =>
          DISABLE_COMMENT.test(text)
            ? [{ file, kind: DISABLE, text: `${file}:${i + 1}: ${DISABLE}: ${text.trim()}` }]
            : [],
        ),
    );
}

/** How many of each problem lint-baseline.json allows, by file and kind. */
function baseline(): Map<string, number> {
  const allowed = new Map<string, number>();

  if (!existsSync(BASELINE)) return allowed;
  const parsed: unknown = JSON.parse(readFileSync(BASELINE, "utf8"));

  if (!isKeyed(parsed)) throw new Error(`${BASELINE} is not an object`);

  for (const [file, kinds] of Object.entries(parsed)) {
    if (!isKeyed(kinds)) throw new Error(`${BASELINE}: "${file}" is not an object`);

    for (const [kind, count] of Object.entries(kinds)) {
      if (!isNumber(count)) throw new Error(`${BASELINE}: "${file}" "${kind}" is not a number`);
      allowed.set(key(file, kind), count);
    }
  }

  return allowed;
}

const paths = process.argv.slice(2);

const problems = [...oxlint(paths), ...disableComments(paths)].toSorted((a, b) =>
  a.text.localeCompare(b.text, "en", { numeric: true }),
);

const allowed = baseline();
const found = new Map<string, Problem[]>();

for (const p of problems) {
  const list = found.get(key(p.file, p.kind)) ?? [];

  list.push(p);
  found.set(key(p.file, p.kind), list);
}

const out: string[] = [];
let failedLint = false;
let failedDisable = false;

for (const [k, list] of found) {
  const most = allowed.get(k) ?? 0;

  if (list.length <= most) continue;
  out.push(...list.map((p) => p.text));

  if (most > 0) out.push(`  (${BASELINE} allows ${most} of these ${list.length})`);

  if (list[0]?.kind === DISABLE) failedDisable = true;
  else failedLint = true;
}

for (const [k, most] of allowed) {
  const [file, kind] = k.split("\0");
  const left = found.get(k)?.length ?? 0;

  if (left >= most) continue;
  out.push(
    `${BASELINE} allows ${most} "${kind}" in ${file}, and ${left} are left: ` +
      (left === 0 ? "delete the entry." : `lower it to ${left}.`),
  );
}

if (failedLint) {
  out.push(
    "",
    `Fix each problem above: warnings fail too. Never add to ${BASELINE}, which lists old problems only.`,
  );
}

if (failedDisable) {
  out.push(
    "",
    "Delete each disable comment above and change the code so the rule holds. Where a rule cannot hold for a",
    "whole file, such as one that decodes outside input, turn it off for that file in an `overrides` entry of",
    `.oxlintrc.json, which says why in review. Never add to ${BASELINE}, which lists old ones only.`,
  );
}

if (out.length > 0) {
  console.error(out.join("\n"));
  process.exitCode = 1;
} else {
  const old = [...allowed.values()].reduce((sum, n) => sum + n, 0);

  console.log(`Lint passed${old > 0 ? `, with ${old} old problems that ${BASELINE} lists` : ""}.`);
}
