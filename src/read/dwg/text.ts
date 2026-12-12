// Decode `\M+NXXXX` once, from left to right. Unicode escape handling for older versions happens
// separately in `./reader.ts`.

interface Decoder {
  decode(bytes: Uint8Array): string;
}

/** The decoder of each code page `\M+NXXXX` names by its digit N, or none where there is none. */
const MULTIBYTE: (Decoder | null | undefined)[] = [];
const LABELS = ["", "shift_jis", "big5", "euc-kr", "", "gbk"];

/** The character `\M+NXXXX` stands for, or undefined when it stands for none. */
function multibyte(page: number, hex: string): string | undefined {
  const code = Number.parseInt(hex, 16);
  const [high, low] = [code >> 8, code & 0xff];

  if (code === 0) return undefined;

  if (high === 0 && low < 0x80) return String.fromCharCode(low);
  let decoder = MULTIBYTE[page];

  if (decoder === undefined) {
    try {
      decoder = LABELS[page] ? new TextDecoder(LABELS[page], { fatal: true }) : null;
    } catch {
      decoder = null;
    }

    MULTIBYTE[page] = decoder;
  }

  if (decoder === null) return undefined;

  try {
    const text = decoder.decode(new Uint8Array(high === 0 ? [low] : [high, low]));

    return [...text].length === 1 ? text : undefined;
  } catch {
    return undefined;
  }
}

/** The text represented by a DWG string. */
export function heldText(stored: string): string {
  if (!/\\[Mm]\+/.test(stored)) return stored;

  return stored.replace(
    /\\[Mm]\+([1-5])([0-9A-Fa-f]{4})/g,
    (whole, page: string, bytes: string) => multibyte(Number(page), bytes) ?? whole,
  );
}
