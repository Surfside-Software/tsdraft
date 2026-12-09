import { randomUUID } from "node:crypto";
import { closeSync, openSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

/**
 * Writes a file whole: to a new file of its own beside it, then renamed over it. A link at the path
 * is replaced, never followed, and a write that fails leaves the path as it was and no file of its
 * own. The file of its own is hidden and ends in `.tmp`, so no sweep of a folder's pictures takes
 * it for one.
 */
export function writeWhole(path: string, data: string | Uint8Array, mode?: number): void {
  const temporary = join(dirname(path), `.${basename(path)}.${randomUUID().slice(0, 8)}.tmp`);

  // A name another write already holds is refused by `wx`, and that file is not this write's to
  // remove.
  const fd = openSync(temporary, "wx", mode);

  try {
    try {
      writeFileSync(fd, data);
    } finally {
      closeSync(fd);
    }

    renameSync(temporary, path);
  } catch (error) {
    try {
      rmSync(temporary, { force: true });
    } catch {
      // The write's own error says what went wrong.
    }

    throw error;
  }
}
