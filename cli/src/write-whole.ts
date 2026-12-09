import { randomUUID } from "node:crypto";
import {
  closeSync,
  fchmodSync,
  lstatSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";

/** The most bytes of a file's name, on the file systems the command writes to. */
const NAME_MAX = 255;

/**
 * Writes a file whole: to a new file of its own beside it, then renamed over it. A link at the path
 * is replaced, never followed, and a write that fails leaves the path as it was and no file of its
 * own. The file of its own is hidden and ends in `.tmp`, so no sweep of a folder's pictures takes
 * it for one. Without `mode`, a file it replaces keeps its mode.
 */
export function writeWhole(path: string, data: string | Uint8Array, mode?: number): void {
  const id = randomUUID().slice(0, 8);
  const name = basename(path);

  // The file of its own holds the name where there is room for it, so a name that fits fits here.
  const own =
    Buffer.byteLength(`.${name}.${id}.tmp`) <= NAME_MAX ? `.${name}.${id}.tmp` : `.${id}.tmp`;

  const temporary = join(dirname(path), own);
  let kept: number | undefined;

  if (mode === undefined) {
    try {
      const held = lstatSync(path);

      if (held.isFile()) kept = held.mode & 0o777;
    } catch {
      // No file there: a new one has the mode any new file has.
    }
  }

  // A name another write already holds is refused by `wx`, and that file is not this write's to
  // remove.
  const fd = openSync(temporary, "wx", mode);

  try {
    try {
      if (kept !== undefined) fchmodSync(fd, kept);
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
