// A reader skims the docs, so each page keeps its prose short: a paragraph of at most 45
// words and 3 sentences, a list item of at most 30 words, and a sentence or a table cell of
// at most 25. Code blocks, headings and HTML are not prose and are left out.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const docs = fileURLToPath(new URL("../docs", import.meta.url));

const limits = { paragraph: 45, item: 30, sentence: 25, cell: 25, sentences: 3 } as const;

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** The sentences of a block, with code spans, link targets and abbreviations kept whole. */
function sentences(text: string): string[] {
  const plain = text
    .replace(/`[^`]*`/g, "CODE")
    .replace(/\]\([^)]*\)/g, "]")
    .replace(/\b(e\.g|i\.e|etc|vs|no)\./g, "$1");

  return plain.split(/(?<=[.!?])\s+(?=[A-Z`*([])/).filter((s) => words(s) > 0);
}

/** Each part of a page that is over a limit, with the start of its text. */
function overLimits(page: string): string[] {
  const found: string[] = [];

  const over = (kind: string, count: number, text: string) =>
    found.push(`${kind} of ${count}: ${text.trim().slice(0, 70)}`);

  for (const block of page.replace(/```[\s\S]*?```/g, "").split(/\n\s*\n/)) {
    const trimmed = block.trim();

    if (!trimmed || /^[#<>]/.test(trimmed)) continue;

    if (trimmed.startsWith("|")) {
      const cells = trimmed.split("\n").flatMap((row) => row.trim().slice(1, -1).split("|"));

      for (const cell of cells) {
        if (words(cell) > limits.cell) over("table cell", words(cell), cell);
      }

      continue;
    }

    for (const part of block.split(/\n(?=\s*(?:[-*]|\d+\.)\s)/)) {
      const item = /^\s*(?:[-*]|\d+\.)\s/.test(part);
      const parts = sentences(part.split(/\s+/).join(" "));

      if (item) {
        if (words(part) > limits.item) over("list item", words(part), part);
      } else {
        if (words(part) > limits.paragraph) over("paragraph", words(part), part);

        if (parts.length > limits.sentences) over("sentences", parts.length, part);
      }

      for (const sentence of parts) {
        if (words(sentence) > limits.sentence) over("sentence", words(sentence), sentence);
      }
    }
  }

  return found;
}

test("the docs keep paragraphs, list items, sentences and table cells short", () => {
  const pages = readdirSync(docs).filter((name) => name.endsWith(".md"));

  assert.ok(pages.length > 20, "The docs folder has its pages");

  const found = pages.flatMap((name) =>
    overLimits(readFileSync(join(docs, name), "utf8")).map((line) => `${name}: ${line}`),
  );

  assert.deepEqual(found, [], "Split these into shorter paragraphs, lists or tables");
});

test("the check finds a long paragraph, list item, sentence and table cell", () => {
  const long = (n: number) => Array.from({ length: n }, () => "word").join(" ");

  const page = [
    `${long(46)}.`,
    "One. Two. Three. Four.",
    `- ${long(30)}`,
    `${long(26)}.`,
    `| ${long(26)} | short |`,
    "```ts\n" + long(100) + "\n```",
  ].join("\n\n");

  assert.deepEqual(
    overLimits(page).map((line) => line.split(":")[0]),
    [
      "paragraph of 46",
      "sentence of 46",
      "sentences of 4",
      "list item of 31",
      "sentence of 31",
      "sentence of 26",
      "table cell of 26",
    ],
  );
});
