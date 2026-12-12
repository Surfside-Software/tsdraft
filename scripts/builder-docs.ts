// The installed command needs only the generated pages. Ask the pinned compiler at
// build time so an inherited option or a comment changes the reference with the API.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  API,
  SignatureKind,
  SymbolFlags,
  TypeFlags,
  type Symbol,
  type Type,
} from "typescript/unstable/sync";
import type { DrawingBuilder, DrawingOptions, Sheet, Standard } from "../src/index.ts";
import { OPTION_KEYS } from "../src/builder-options.ts";
import { DRAWN } from "../src/standard/drawn.ts";

// Instantiating a signature with and without a standard resolves conditional options.
// Infer the parameter tuple to get useful types such as number in place of Positive<H>.
type Calls<T> = { [K in keyof T]: T[K] extends (...args: infer A) => void ? A : never };

export type Builder = DrawingBuilder;

export type Paper = Sheet;

export type Plain = Calls<Builder>;

export type Styled = Calls<DrawingBuilder<"R2018", number, Standard>>;

export type PlainPaper = Calls<Paper>;

export type StyledPaper = Calls<Sheet<Standard>>;

export type Start = DrawingOptions;

export type StyledStart = DrawingOptions<"R2018", number, Standard>;

const root = resolve(import.meta.dirname, "..");
const api = new API();

try {
  const snapshot = api.updateSnapshot({ openProjects: [resolve(root, "tsconfig.json")] });
  const project = snapshot.getProjects()[0]!;
  const { checker } = project;
  const source = project.program.getSourceFile(import.meta.filename)!;
  const exported = [...checker.getSymbolAtLocation(source)!.getExports().values()];

  const named = (name: string) =>
    checker.getDeclaredTypeOfSymbol(exported.find((s) => s.name === name)!);

  const type = (symbol: Symbol) => checker.getTypeOfSymbol(symbol)!;
  const property = (t: Type, name: string) => checker.getPropertyOfType(t, name);
  const parts = (t: Type) => (t.isUnionType() ? t.getTypes() : [t]);
  const calls = (t: Type) => checker.getSignaturesOfType(t, SignatureKind.Call);
  const described = (s: Symbol) => checker.getDocumentationCommentOfSymbol(s);
  const pages: string[] = [];
  const checked = new Set<string>();

  // A forbidden key has its explanation as the only string it could take. An
  // option of just one variant can be `never` in the other variants.
  const refusals = new Set<string>(Object.values(DRAWN));

  const unavailable = (t: Type) =>
    !!(t.flags & TypeFlags.Never) || (t.isStringLiteralType() && refusals.has(t.value));

  function fields(t: Type | undefined) {
    const result = new Map<string, { required: boolean; description: string }>();

    if (!t) return result;

    // layer() accepts a function in place of options. A hatch or attribute, for
    // example, takes one of several shapes. Include keys from every shape.
    const variants = parts(checker.getNonNullableType(t)!).filter(
      (v) => !unavailable(v) && !v.isStringLiteralType() && !calls(v).length,
    );

    const counts = new Map<string, number>();

    for (const variant of variants) {
      for (const key of checker.getPropertiesOfType(variant)) {
        const value = checker.getNonNullableType(type(key))!;

        if (unavailable(value)) continue;
        const { name } = key;

        if (!(key.flags & SymbolFlags.Optional)) counts.set(name, (counts.get(name) ?? 0) + 1);
        const before = result.get(name)?.description;
        const description = described(key).replace(/\s+/g, " ").trim();
        const choices = parts(value);

        const values =
          choices.length > 1 &&
          choices.length <= 6 &&
          choices.every((c) => c.isStringLiteralType() && !unavailable(c)) &&
          choices.some((c) => c.isStringLiteralType() && !description.includes(`"${c.value}"`))
            ? choices.map((c) => `\`${checker.typeToString(c, source)}\``).join(", ")
            : "";

        const meaning =
          [description, values].filter(Boolean).join(" ") ||
          `\`${checker.typeToString(value, source)}\``;

        result.set(name, {
          required: counts.get(name) === variants.length,
          description: before && before !== meaning ? `${before} ${meaning}` : meaning,
        });
      }
    }

    return result;
  }

  function page(signature: string, description: string, plain?: Type, styled?: Type) {
    const a = fields(plain);
    const b = fields(styled);
    const names = new Set([...a.keys(), ...b.keys()]);
    // A title block can also take a firm's own field names. Its check reads
    // those from the standard. Every other option list must match the types.
    const call = signature.slice(0, signature.indexOf("(")).replace(/^(d|sheet)\./, "");

    if (names.size && call !== "titleBlock") {
      const keys: Readonly<Record<string, readonly string[]>> = OPTION_KEYS;
      assert.deepEqual(new Set(keys[call]), names, `Update ${call} in src/builder-options.ts`);
      checked.add(call);
    }

    const lines = [`## ${signature}`];

    if (description) lines.push("", description);

    if (names.size) {
      lines.push(
        "",
        "| Option | Without a standard | With a standard | Meaning |",
        "| --- | --- | --- | --- |",
      );

      const use = (entry: { required: boolean } | undefined) =>
        !entry ? "—" : entry.required ? "required" : "allowed";

      for (const name of names) {
        const left = a.get(name);
        const right = b.get(name);

        const meaning =
          left && right && left.description !== right.description
            ? `${left.description} **With a standard** ${right.description}`
            : (left?.description ?? right!.description);

        lines.push(
          `| \`${name}\` | ${use(left)} | ${use(right)} | ${meaning.replaceAll("|", "\\|")} |`,
        );
      }
    }

    pages.push(lines.join("\n"));
  }

  const drawing = project.program.getSourceFile(resolve(root, "src/drawing.ts"))!;
  const definitions = checker.getSymbolAtLocation(drawing)!.getExports();

  page(
    "createDrawing(options?)",
    described([...definitions.values()].find((s) => s.name === "createDrawing")!),
    named("Start"),
    named("StyledStart"),
  );

  for (const [owner, prefix, group] of [
    ["Builder", "d", ""],
    ["Paper", "sheet", "Paper"],
  ] as const) {
    for (const method of checker.getPropertiesOfType(named(owner))) {
      const { name } = method;

      if (name.includes("#")) continue;
      const signature = calls(type(method))[0];

      if (!signature) continue;
      const args = signature.getParameters();

      const index = args.findIndex((p) =>
        ["linetype", "style", "options", "view", "args", "fields"].includes(p.name),
      );

      const parameters = (mode: string) => {
        const tuple = type(property(named(mode + group), name)!);

        // layout(name, draw) or layout(name, options, draw).
        return parts(tuple).find((t) => name !== "layout" || property(t, "2"))!;
      };

      const plain = parameters("Plain");

      const options = (tuple: Type) => {
        if (index < 0) return;
        const arg = property(tuple, String(index));

        return arg && type(arg);
      };

      const params = args.map((p, i) => {
        if (name === "layout" && p.name === "args") return "options?, draw";

        if (name === "titleBlock") return "fields?";

        const parameter = property(plain, String(i));

        return p.name + (parameter && parameter.flags & SymbolFlags.Optional ? "?" : "");
      });

      page(
        `${prefix}.${name}(${params.join(", ")})`,
        described(method),
        options(plain),
        options(parameters("Styled")),
      );
    }
  }

  assert.deepEqual(checked, new Set(Object.keys(OPTION_KEYS)));
  writeFileSync(resolve(root, "dist/builder.md"), pages.join("\n\n") + "\n");
} finally {
  api.close();
}
