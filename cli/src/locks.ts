import { readdirSync } from "node:fs";
import { basename, dirname, extname } from "node:path";

/** The locks beside a file: its name with `.dwl` or `.dwl2` for its extension, in any case. */
export function locks(path: string): string[] {
  const stem = basename(path, extname(path)).toLowerCase();

  try {
    return readdirSync(dirname(path)).filter((name) =>
      [`${stem}.dwl`, `${stem}.dwl2`].includes(name.toLowerCase()),
    );
  } catch {
    return [];
  }
}
