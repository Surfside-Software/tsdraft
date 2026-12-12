// An edit can name a table from another machine. Only match its file name
// against actual project files, never follow the directory in the drawing.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import type { ReadLayout } from "tsdraft";

const MAX_FILE = 1_048_576;

/** A table beside the source wins, then one in the project root. Elsewhere
 * require a unique match. An empty value tells lint that a file exists but
 * could not be used. That matters for a replacement of a known table. */
export function projectPlotStyles(
  root: string,
  source: string,
  layouts: readonly Pick<ReadLayout, "plotStyleTable">[],
  used: (path: string) => void,
): Readonly<Record<string, Uint8Array>> {
  const files: Record<string, Uint8Array> = Object.create(null);
  const wanted = new Set<string>();

  for (const layout of layouts) {
    const name = layout.plotStyleTable?.split(/[\\/]/).pop();

    if (name && /\.ctb$/i.test(name)) wanted.add(name.toLowerCase());
  }

  if (!wanted.size) return files;
  const project = resolve(root);
  const beside = dirname(resolve(source));
  const matches = new Map<string, { path: string; rank: number; ambiguous: boolean }>();
  const visited = new Set<string>();
  let remaining = 4096;

  const visit = (folder: string, depth: number): void => {
    if (remaining <= 0 || depth > 4 || visited.has(folder)) return;
    visited.add(folder);
    const rank = folder === beside ? 0 : folder === project ? 1 : 2;

    try {
      const entries = readdirSync(folder, { withFileTypes: true });
      const children: string[] = [];

      for (const e of entries) {
        if (--remaining < 0) break;

        if (e.isDirectory() && e.name !== "node_modules" && !e.name.startsWith(".")) {
          children.push(join(folder, e.name));
          continue;
        }

        const key = e.name.toLowerCase();

        if (!e.isFile() || !wanted.has(key)) continue;
        const path = join(folder, e.name);
        const old = matches.get(key);

        if (!old || rank < old.rank) matches.set(key, { path, rank, ambiguous: false });
        else if (rank === old.rank && old.path !== path) old.ambiguous = true;
      }

      for (const child of children) {
        if (remaining <= 0) break;
        visit(child, depth + 1);
      }
    } catch {
      // A directory the project cannot read supplies no files.
    }
  };

  // A source may sit deep in a job. Look below its own folder even when
  // the project walk would stop before reaching its Plot Styles directory.
  if (beside.startsWith(project + sep)) visit(beside, 0);
  visit(project, 0);
  let room = 16 * MAX_FILE;

  for (const [name, { path, ambiguous, rank }] of matches) {
    files[name] = new Uint8Array();

    if (ambiguous || (rank === 2 && remaining < 0)) continue;
    used(path);

    try {
      const size = statSync(path).size;

      if (size > MAX_FILE || size > room) continue;
      room -= size;
      files[name] = readFileSync(path);
    } catch {
      // The file could not be read. Leave the explicit unknown in place.
    }
  }

  return files;
}
