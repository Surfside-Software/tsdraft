// The real paths the command compares files and folders by.
import { realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";

/** The real path of a file, or its path as given, made absolute, where it has none. */
export const realOf = (path: string): string => {
  try {
    return realpathSync.native(path);
  } catch {
    return resolve(path);
  }
};

/** Whether `path` is `folder` or in it. */
export const inside = (path: string, folder: string): boolean => {
  const rest = relative(folder, path);

  return rest === "" || (rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest));
};
