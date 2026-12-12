// The installed guide and the tables this package's build wrote from the builder.
// A topic selects a heading. It is never a file to open or a module to load.
import { readFileSync } from "node:fs";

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

/** A guide section, a builder call or the list of both. An unknown topic has no answer. */
export function docs(topic?: string): string | undefined {
  const guide = readFileSync(new URL("../../docs/guide.md", import.meta.url), "utf8");

  if (topic?.toLowerCase() === "guide") return guide;
  const pages = sections(guide);

  const calls = sections(readFileSync(new URL("../../dist/builder.md", import.meta.url), "utf8"));

  if (topic === undefined) {
    return [
      "Run tsdraft docs <topic> for one section or call, or tsdraft docs guide for the whole guide.",
      "",
      "Guide sections",
      ...pages.map((p) => "  " + slug(p.title)),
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
