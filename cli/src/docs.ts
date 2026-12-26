// The installed guide and the tables this package's build wrote from the builder.
// A topic selects a heading. It is never a file to open or a module to load.
import { readFileSync, statSync } from "node:fs";
import { isJsonObject, isNumber, isString, type Json } from "./guards.ts";

const slug = (name: string) =>
  name
    .toLowerCase()
    .replaceAll("'", "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function sections(text: string) {
  return text
    .split(/(?=^## )/m)
    .filter((part) => part.startsWith("## "))
    .map((part) => ({
      title: part.slice(3, part.indexOf("\n")),
      text: part.trimEnd() + "\n",
    }));
}

const title = "## Text sizes on a full-size sheet";

/** The ordinary note in the built-in standard at each of its scales. */
async function noteSizes(): Promise<string> {
  // Other topics read only the installed guide and reference.
  const { BUILT_IN_STANDARD, fromPaper } = await import("tsdraft");
  const ratios = Object.values(BUILT_IN_STANDARD.scales).map((s) => s.ratio);

  return [
    title,
    "",
    "For a 3/32 in note, use these heights in model space. A larger ratio needs taller letters.",
    "Run tsdraft docs text-sizes report.json with the full JSON from render for your drawing's minimum heights.",
    "",
    "| Ratio | Inches | Feet | Millimetres |",
    "| ---: | ---: | ---: | ---: |",
    ...ratios
      .sort((a, b) => a - b)
      .map((ratio) => {
        const heights = (["in", "ft", "mm"] as const).map((units) =>
          fromPaper(3 / 32, "in", { ratio, units }),
        );

        return `| ${ratio} | ${heights.join(" | ")} |`;
      }),
    "",
  ].join("\n");
}

const positive = (n: Json | undefined): n is number => isNumber(n) && Number.isFinite(n) && n > 0;

/** Read only the size table of an explicit render report. Never import the drawing. */
export function sizesFromReport(file: string): string | undefined {
  try {
    if (!statSync(file).isFile()) return undefined;
    const state: Json = JSON.parse(readFileSync(file, "utf8"));

    if (!isJsonObject(state) || !isJsonObject(state.drawing)) return undefined;
    const { units, textSizes, standard } = state.drawing;

    if (
      (standard !== null && (!isJsonObject(standard) || standard.checked !== true)) ||
      !isString(units) ||
      !["in", "ft", "mm", "cm", "m"].includes(units) ||
      !isJsonObject(textSizes)
    )
      return undefined;
    const { minimum, paperUnits, model, issueSize, issuedMinimum } = textSizes;

    if (!positive(minimum) || (paperUnits !== "in" && paperUnits !== "mm") || !Array.isArray(model))
      return undefined;
    const rows: string[] = [];

    for (const row of model) {
      if (!isJsonObject(row) || !positive(row.ratio) || !positive(row.height)) return undefined;
      rows.push(`| ${row.ratio} | ${row.height} |`);
    }

    const label = standard === null ? "Recommended minimum" : "Standard minimum";

    if (issueSize !== undefined || issuedMinimum !== undefined) {
      if (issueSize !== "full" && issueSize !== "half") return undefined;

      if (issuedMinimum !== (issueSize === "half" ? minimum / 2 : minimum)) return undefined;
    }

    return [
      title,
      "",
      `${label} on paper is ${minimum} ${paperUnits} at full size. A role may have its own minimum.`,
      ...(issueSize === "half"
        ? [
            `At half size that prints at ${issuedMinimum} ${paperUnits}. The model heights stay the same.`,
          ]
        : []),
      "",
      ...(rows.length === 0
        ? ["No model scale. Add a viewport or give render --ratio."]
        : [`| Ratio | Model height (${units}) |`, "| ---: | ---: |", ...rows]),
      "",
    ].join("\n");
  } catch {
    return undefined;
  }
}

/** A guide section, a builder call or the list of both. An unknown topic has no answer. */
export async function docs(topic?: string): Promise<string | undefined> {
  if (topic?.toLowerCase() === "text-sizes") return noteSizes();

  if (topic?.toLowerCase() === "command")
    return readFileSync(new URL("../../docs/command.md", import.meta.url), "utf8");
  const guide = readFileSync(new URL("../../docs/guide.md", import.meta.url), "utf8");

  if (topic?.toLowerCase() === "guide") return guide;
  const pages = sections(guide);

  const calls = sections(readFileSync(new URL("../../dist/builder.md", import.meta.url), "utf8"));

  if (topic === undefined) {
    return [
      "Run tsdraft docs <topic> for one section or call, or tsdraft docs guide for the whole guide.",
      "Run tsdraft docs command for the full command reference.",
      "",
      "Guide sections",
      ...pages.map((p) => "  " + slug(p.title)),
      "",
      "Model heights by scale",
      "  text-sizes",
      "",
      "Builder calls for R2018",
      ...calls.map((c) => "  " + c.title.split("(")[0]),
      "",
    ].join("\n");
  }

  const key = slug(topic);
  const page = pages.find((p) => slug(p.title) === key);

  if (page) return page.text;

  return calls.find((c) => {
    const name = c.title.split("(")[0]!;

    return key === slug(name) || key === slug(name.replace(/^(?:d|sheet)\./, ""));
  })?.text;
}
