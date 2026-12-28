/** The code page each digit N of `\M+NXXXX` names. */
const LABELS = ["", "shift_jis", "big5", "euc-kr", "", "gbk"];

/**
 * Gives what works out the character `\M+NXXXX` stands for, or undefined when it stands for none.
 * It keeps the decoder of each code page it was asked for, or that there is none.
 */
export function multibyteCharacters(): (page: number, hex: string) => string | undefined {
  const decoders: (InstanceType<typeof TextDecoder> | null | undefined)[] = [];

  return (page, hex) => {
    const code = Number.parseInt(hex, 16);
    const [high, low] = [code >> 8, code & 0xff];

    if (code === 0) return undefined;

    if (high === 0 && low < 0x80) return String.fromCharCode(low);
    let decoder = decoders[page];

    if (decoder === undefined) {
      try {
        decoder = LABELS[page] ? new TextDecoder(LABELS[page], { fatal: true }) : null;
      } catch {
        decoder = null;
      }

      decoders[page] = decoder;
    }

    if (decoder === null) return undefined;

    try {
      const text = decoder.decode(new Uint8Array(high === 0 ? [low] : [high, low]));

      return [...text].length === 1 ? text : undefined;
    } catch {
      return undefined;
    }
  };
}
