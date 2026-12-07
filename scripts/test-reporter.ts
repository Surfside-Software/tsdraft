// The reporter of every `node --test` that `pnpm verify` runs, in each package and at the root.
// A pass prints one line of counts. A failure prints a line that starts `not ok`, with the test's
// file, line and full name, then its error. At the end come the last lines each failing file
// printed and the failures' names again, so the end of a long log still names them.
//
//   node --test --test-reporter=../tsdraft/scripts/test-reporter.ts "test/**/*.test.ts"
//
// Node's own reporters print too much without a terminal: `tap`, the default there, writes a block
// for each test, `spec` a line for each, and `dot` a line for every 20.
import { relative, resolve } from "node:path";
import type { TestEvent } from "node:test/reporters";
import { inspect } from "node:util";
import { isString } from "../src/guards.ts";

const COUNTS = new Set(["tests", "suites", "pass", "fail", "cancelled", "skipped", "todo"]);

/** The names of the tests open in each file, outermost first, by the file's absolute path. */
const open = new Map<string, string[]>();

/** What each file printed, by its absolute path, in case it fails. */
const printed = new Map<string, string[]>();

/** Where each failure is and its name, by its file's absolute path. */
const failed = new Map<string, string[]>();

/** How many of the last lines a failing file printed to show. */
const PRINTED_LINES = 40;

const at = (file: string | undefined): string => (file === undefined ? "" : resolve(file));

/** An error or other thrown value as text, with what caused it. */
function text(cause: unknown): string {
  if (isString(cause)) return cause;

  if (!(cause instanceof Error)) return inspect(cause, { depth: 6 });
  const own = cause.stack ?? `${cause.name}: ${cause.message}`;

  return cause.cause === undefined ? own : `${own}\nCaused by ${text(cause.cause)}`;
}

/** The error a test threw, from the one the runner wraps it in, without Node's own frames. */
function described(error: Error): string {
  const thrown = "code" in error && error.code === "ERR_TEST_FAILURE" ? error.cause : error;

  return text(thrown)
    .split("\n")
    .flatMap((line) => (/^\s+at (?:.* \()?node:/.test(line) ? [] : [`  ${line}`]))
    .join("\n");
}

/** Whether a failure only repeats its subtests', each reported already. */
const repeated = (error: Error): boolean =>
  "failureType" in error && error.failureType === "subtestsFailed";

export default async function* report(source: AsyncIterable<TestEvent>): AsyncGenerator<string> {
  const counts = new Map<string, number>();
  let seconds = 0;

  for await (const event of source) {
    switch (event.type) {
      case "test:start": {
        const names = open.get(at(event.data.file)) ?? [];

        names.length = event.data.nesting;
        names.push(event.data.name);
        open.set(at(event.data.file), names);
        break;
      }

      case "test:fail": {
        const { data } = event;

        if (repeated(data.details.error)) break;
        const file = at(data.file);
        const names = [...(open.get(file) ?? []).slice(0, data.nesting), data.name];

        const where =
          data.file === undefined ? "" : `${relative(".", file)}:${data.line}:${data.column} `;

        const heading = `${where}${names.join(" > ")}`;

        failed.set(file, [...(failed.get(file) ?? []), heading]);
        yield `not ok ${heading}\n${described(data.details.error)}\n\n`;
        break;
      }

      case "test:stdout":
      case "test:stderr": {
        const file = at(event.data.file);
        const lines = printed.get(file) ?? [];

        lines.push(event.data.message);
        printed.set(file, lines);
        break;
      }

      case "test:diagnostic": {
        const [name, value] = event.data.message.split(" ");

        if (event.data.file === undefined && name !== undefined && COUNTS.has(name)) {
          counts.set(name, Number(value));
        } else if (event.data.file === undefined && name === "duration_ms") {
          seconds = Number(value) / 1000;
        } else if (event.data.level !== "info") {
          yield `${event.data.message}\n`;
        }

        break;
      }

      default:
        break;
    }
  }

  for (const file of failed.keys()) {
    const lines = (printed.get(file) ?? []).join("").trimEnd().split("\n");

    if (lines.join("") === "") continue;
    const cut = lines.length > PRINTED_LINES ? ` (its last ${PRINTED_LINES} lines)` : "";

    yield `What ${relative(".", file)} printed${cut}:\n${lines.slice(-PRINTED_LINES).join("\n")}\n\n`;
  }

  if (failed.size > 0)
    yield `Failed:\n${[...failed.values()]
      .flat()
      .map((h) => `  ${h}\n`)
      .join("")}`;

  const parts = [...counts].flatMap(([name, count]) =>
    count > 0 || name === "pass" || name === "fail" ? [`${name} ${count}`] : [],
  );

  yield `${parts.join(", ")} (${seconds.toFixed(1)} s)\n`;
}
