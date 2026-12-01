// The skills `tsdraft mcp` serves through MCP's skills extension: how to use its tools, served
// with them. Each file is read once, the first time a client asks, and its digest and size are of
// the text served, so a file always has the ones its skill's manifest gives.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { JsonObject } from "./guards.ts";

export const SKILLS_EXTENSION = "io.modelcontextprotocol/skills";

/** Each skill's files by their paths in its folder, `SKILL.md` first. */
const SOURCES: readonly (readonly [string, readonly (readonly [string, URL])[]])[] = [
  [
    "draw",
    [
      ["SKILL.md", new URL("../assets/skills/draw/SKILL.md", import.meta.url)],
      ["references/GUIDE.md", new URL("../../docs/guide.md", import.meta.url)],
    ],
  ],
];

export interface SkillFile {
  readonly uri: string;
  readonly text: string;
  readonly size: number;
  readonly digest: string;
}

interface Skill {
  readonly uri: string;
  readonly frontmatter: JsonObject;
  readonly files: readonly SkillFile[];
}

let loaded: readonly Skill[] | undefined;

function skills(): readonly Skill[] {
  loaded ??= SOURCES.map(([name, sources]) => {
    const files = sources.map(([path, url]): SkillFile => {
      const text = readFileSync(url, "utf8");

      return {
        uri: `skill://${name}/${path}`,
        text,
        size: Buffer.byteLength(text),
        digest: `sha256:${createHash("sha256").update(text).digest("hex")}`,
      };
    });

    const [main] = files;
    const frontmatter = frontmatterOf(main?.text ?? "");

    // The extension requires it: a skill's name is the last part of its folder's path.
    if (frontmatter.name !== name) throw new Error(`The skill ${name} names itself otherwise`);

    return { uri: main?.uri ?? "", frontmatter, files };
  });

  return loaded;
}

/** Every skill's entry, as `skills/list` gives it. */
export function skillEntries(): JsonObject[] {
  return skills().map(entryOf);
}

/** The entry of the skill whose `SKILL.md` is at `uri`, as `skills/get` gives it. */
export function skillEntry(uri: string): JsonObject | undefined {
  const skill = skills().find((s) => s.uri === uri);

  return skill && entryOf(skill);
}

/** Every file of every skill. */
export function skillFiles(): SkillFile[] {
  return skills().flatMap((skill) => skill.files);
}

function entryOf(skill: Skill): JsonObject {
  return {
    uri: skill.uri,
    frontmatter: skill.frontmatter,
    resources: skill.files.map(({ uri, digest, size }) => ({ uri, digest, size })),
  };
}

/**
 * A `SKILL.md`'s frontmatter: each line `key: value` between its opening and closing `---`. A
 * skill here holds plain values only, which YAML reads as the text after the colon.
 */
function frontmatterOf(text: string): JsonObject {
  const lines = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1]?.split("\n");

  if (!lines) throw new Error("A SKILL.md has no frontmatter");

  return Object.fromEntries(
    lines.map((line) => {
      const colon = line.indexOf(": ");

      if (colon < 1) throw new Error(`A frontmatter line is no field: ${line}`);

      return [line.slice(0, colon), line.slice(colon + 2)];
    }),
  );
}
