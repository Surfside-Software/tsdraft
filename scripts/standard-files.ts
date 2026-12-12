// Writes the files the package ships beside its library from the source: standard.json, the
// built-in standard with its title block inline, standard.schema.json, from the table of a
// standard's fields, and src/version.ts, from package.json. The two plugin manifests, server
// command and skill use that version too.
//
//   pnpm standard:files
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isObjectOrArray, isString, type Json } from "../src/guards.ts";
import { BUILT_IN_STANDARD } from "../src/index.ts";
import { standardSchema } from "../src/standard/shape.ts";

const root = join(import.meta.dirname, "..");

/** The package's version, as package.json gives it. */
export function packageVersion(): string {
  const pkg: Json = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

  if (!isObjectOrArray(pkg) || !("version" in pkg) || !isString(pkg.version)) {
    throw new Error("package.json gives no version");
  }

  return pkg.version;
}

/** The URL of the schema of the tsdraft of `version`, which a document's `$schema` names. */
export const schemaUrl = (version: string): string =>
  `https://cdn.jsdelivr.net/npm/tsdraft@${version}/standard.schema.json`;

/** standard.json: the built-in standard as a document, without its hash and chain. */
export function builtInDocument(version: string) {
  const { hash: _, chain: __, ...document } = BUILT_IN_STANDARD;

  return { $schema: schemaUrl(version), ...document };
}

/** src/version.ts. */
export function versionSource(version: string): string {
  return [
    "// Written by scripts/standard-files.ts from package.json. Run `pnpm standard:files` after a",
    "// change to the version.",
    "",
    "/** The version of this copy of tsdraft. */",
    `export const VERSION = ${JSON.stringify(version)};`,
    "",
  ].join("\n");
}

/** Both clients install this folder. Keep their server and each new drawing on the same version. */
export function stampPlugin(folder: string, version: string): void {
  for (const file of ["plugin.json", ".claude-plugin/plugin.json"]) {
    const path = join(folder, file);
    const source = readFileSync(path, "utf8");
    const manifest: Json = JSON.parse(source);

    if (!isObjectOrArray(manifest) || !("version" in manifest) || !isString(manifest.version)) {
      throw new Error(`${file} gives no plugin version`);
    }

    const from = `"version": ${JSON.stringify(manifest.version)}`;
    const to = `"version": ${JSON.stringify(version)}`;

    if (!source.includes(from)) throw new Error(`format ${file} before stamping it`);
    writeFileSync(
      path,
      source.replace(from, () => to),
    );
  }

  const skills = readdirSync(join(folder, "skills"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join("skills", entry.name, "SKILL.md"));

  for (const file of ["mcp.json", ...skills]) {
    const path = join(folder, file);
    const content = readFileSync(path, "utf8");
    const pin = /tsdraft@\d+\.\d+\.\d+(?:-[\w.-]+)?/g;

    if (!content.match(pin)) throw new Error(`${file} has no tsdraft version`);

    writeFileSync(
      path,
      content.replaceAll(pin, () => `tsdraft@${version}`),
    );
  }
}

if (import.meta.main) {
  const version = packageVersion();

  const json = {
    "standard.json": builtInDocument(version),
    "standard.schema.json": standardSchema(version),
  };

  for (const [name, value] of Object.entries(json)) {
    writeFileSync(join(root, name), `${JSON.stringify(value, null, 2)}\n`);
  }

  writeFileSync(join(root, "src", "version.ts"), versionSource(version));
  stampPlugin(join(root, "plugins", "tsdraft"), version);
  // The formatter lays the JSON out, so `pnpm fmt:check` passes on the files as written.
  execFileSync(join(root, "node_modules", ".bin", "oxfmt"), Object.keys(json), {
    cwd: root,
    stdio: "inherit",
  });
}
