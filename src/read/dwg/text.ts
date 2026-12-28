// Decode `\M+NXXXX` once, from left to right. Unicode escape handling for older versions happens
// separately in `./reader.ts`.

import { multibyteCharacters } from "../multibyte.ts";

/** The character `\M+NXXXX` stands for in a DWG. */
const multibyte = multibyteCharacters();

/** The text represented by a DWG string. */
export function heldText(stored: string): string {
  if (!/\\[Mm]\+/.test(stored)) return stored;

  return stored.replace(
    /\\[Mm]\+([1-5])([0-9A-Fa-f]{4})/g,
    (whole, page: string, bytes: string) => multibyte(Number(page), bytes) ?? whole,
  );
}
