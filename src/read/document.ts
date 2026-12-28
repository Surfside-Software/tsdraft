// The document of a DXF: where each record of the file is, in bytes, with its kind, its section,
// its handle, its owner and the handles it refers to, and where each header variable is. A
// record runs from its group 0 to the next, so the records copied in order give the file back.
// It holds offsets and no bytes of the file, and reads the bytes as they arrive.
import { handleText } from "./model.ts";

/** The most records, references, names and header variables a document lists. */
const MOST_RECORDS = 1 << 22;
const MOST_REFERENCES = 1 << 23;
const MOST_NAMES = 1 << 16;

/** How many bytes of a line are read: enough for a group code, a kind, a name or a handle. */
const HEAD = 64;

export interface DxfDocument {
  /** The file's length in bytes. */
  readonly bytes: number;
  /** How many records it lists. */
  readonly count: number;
  /**
   * Where each record starts, in bytes. They run back to back from 0 to `bytes`. Bytes before
   * the first group 0 are a record of no kind.
   */
  readonly starts: Float64Array;
  /** Each record's kind, from its group 0, and its section, as places in `names`. */
  readonly kinds: Uint16Array;
  readonly sections: Uint16Array;
  /** The kinds, sections and header variables' names, each once. */
  readonly names: readonly string[];
  /**
   * True when the file holds more records, references, names or header variables than a
   * document lists. Such a document lists the file's first part, and no edit takes it.
   */
  readonly capped: boolean;
  /** How long record `i` is, in bytes. */
  length(i: number): number;
  /** Record `i`'s handle, group 5 or 105 for a dimension style, as hexadecimal digits. */
  handle(i: number): string | undefined;
  /** The handle of record `i`'s owner: its first group 330 outside the groups 102 opens. */
  owner(i: number): string | undefined;
  /** Each handle record `i` refers to, with the group code that holds it, in the file's order. */
  references(i: number): { readonly code: number; readonly handle: string }[];
  /** Each header variable: its name, such as `$HANDSEED`, and where its groups are. */
  header(): { readonly name: string; readonly start: number; readonly length: number }[];
}

/** True for a group code whose value the DXF Reference gives as a handle of another object. */
export const refersBy = (code: number): boolean =>
  (code >= 320 && code <= 369) ||
  (code >= 390 && code <= 399) ||
  code === 480 ||
  code === 481 ||
  code === 1005;

/** A handle's two halves, or undefined for a value that is not 1 to 16 hexadecimal digits. */
function halves(value: string): [high: number, low: number] | undefined {
  if (!/^[0-9A-Fa-f]{1,16}$/.test(value)) return undefined;

  return [
    value.length > 8 ? Number.parseInt(value.slice(0, -8), 16) : 0,
    Number.parseInt(value.slice(-8), 16),
  ];
}

const hex = (high: number, low: number): string =>
  high === 0
    ? low.toString(16).toUpperCase()
    : high.toString(16).toUpperCase() + low.toString(16).toUpperCase().padStart(8, "0");

/** A typed array twice as long, of the kind `make` makes, holding what `array` holds. */
function grown<T extends Float64Array | Uint32Array | Uint16Array | Uint8Array>(
  array: T,
  make: new (length: number) => T,
): T {
  const next = new make(array.length * 2);
  next.set(array);

  return next;
}

export class DxfDocumentReader {
  #bytes = 0;
  /** The current line: where it starts, its first bytes, and whether it holds a value. */
  #lineStart = 0;
  readonly #head = new Uint8Array(HEAD);
  #length = 0;
  #value = false;
  #code = Number.NaN;
  #codeStart = 0;
  #ended = false;
  #capped = false;

  #count = 0;
  #starts = new Float64Array(1024);
  #kinds = new Uint16Array(1024);
  #sections = new Uint16Array(1024);
  /** Bit 1: a handle; bit 2: an owner. */
  #has = new Uint8Array(1024);
  #handles = new Uint32Array(2048);
  #owners = new Uint32Array(2048);
  #firstReference = new Uint32Array(1025);
  #referenceCount = 0;
  #referenceCodes = new Uint16Array(1024);
  #references = new Uint32Array(2048);
  /** The names, from the empty one, which is a record's kind and section where it has none. */
  readonly #names: string[] = [""];
  readonly #nameIndex = new Map<string, number>([["", 0]]);
  readonly #header: { name: string; start: number; length: number }[] = [];

  #section = 0;
  #sectionNext = false;
  #inGroup = false;

  /** Where the first record ends, once the next one has begun. */
  get firstEnd(): number | undefined {
    return this.#count > 1 ? this.#starts[1] : undefined;
  }

  /** Reads more of the file. */
  push(chunk: Uint8Array): void {
    let at = 0;

    while (at < chunk.length && !this.#ended && !this.#capped) {
      while (at < chunk.length && this.#length < HEAD && chunk[at] !== 10) {
        this.#head[this.#length++] = chunk[at++]!;
      }

      if (at === chunk.length) break;

      if (chunk[at] !== 10) {
        if (!this.#value && this.#dropPadding()) continue;
        at = chunk.indexOf(10, at);

        if (at < 0) break;
      }

      at++;
      this.#line(this.#bytes + at);
    }

    this.#bytes += chunk.length;
  }

  /** Ends the file and gives its document. */
  end(): DxfDocument {
    if (this.#length > 0) this.#line(this.#bytes);

    if (this.#count === 0) this.#record(0, "");
    this.#closeVariable(this.#bytes);
    this.#firstReference[this.#count] = this.#referenceCount;
    const count = this.#count;
    const starts = this.#starts.slice(0, count);
    const bytes = this.#bytes;
    const has = this.#has;
    const handles = this.#handles;
    const owners = this.#owners;
    const firstReference = this.#firstReference;
    const codes = this.#referenceCodes;
    const references = this.#references;
    const header = this.#header;

    return {
      bytes,
      count,
      starts,
      kinds: this.#kinds.slice(0, count),
      sections: this.#sections.slice(0, count),
      names: this.#names,
      capped: this.#capped,
      length: (i) => (i + 1 < count ? starts[i + 1]! : bytes) - starts[i]!,
      handle: (i) => ((has[i]! & 1) !== 0 ? hex(handles[2 * i]!, handles[2 * i + 1]!) : undefined),
      owner: (i) => ((has[i]! & 2) !== 0 ? hex(owners[2 * i]!, owners[2 * i + 1]!) : undefined),
      references: (i) => {
        const out: { code: number; handle: string }[] = [];

        for (let k = firstReference[i]!; k < firstReference[i + 1]!; k++) {
          out.push({ code: codes[k]!, handle: hex(references[2 * k]!, references[2 * k + 1]!) });
        }

        return out;
      },
      header: () => header.map((variable) => ({ ...variable })),
    };
  }

  /** A line ends before `next`, where the next line starts. */
  #line(next: number): void {
    if (this.#value) {
      this.#group(this.#code, this.#codeStart);
    } else {
      this.#code = this.#groupCode();
      this.#codeStart = this.#lineStart;
    }

    this.#value = !this.#value;
    this.#lineStart = next;
    this.#length = 0;
  }

  /** Make room for a padded code. Stopping at the first zero of 05 would start a record. */
  #dropPadding(): boolean {
    let start = this.#bom() ? 3 : 0;

    while (start < HEAD && /\s/.test(String.fromCharCode(this.#head[start]!))) start++;

    if (start === 0) return false;
    this.#head.copyWithin(0, start);
    this.#length -= start;

    return true;
  }

  /** Most codes are just digits and the line ending. */
  #groupCode(): number {
    const end = this.#head[this.#length - 1] === 13 ? this.#length - 1 : this.#length;

    if (end >= 1 && end <= 6) {
      let code = 0;

      for (let i = 0; i < end; i++) {
        const digit = this.#head[i]! - 48;

        if (digit < 0 || digit > 9) break;
        code = 10 * code + digit;

        if (i === end - 1) return code;
      }
    }

    const text = this.#lineText();

    return /^\s*-?\d{1,6}\s*$/.test(text) ? Number(text) : Number.NaN;
  }

  #bom(): boolean {
    const head = this.#head;

    return (
      this.#lineStart === 0 &&
      this.#length >= 3 &&
      head[0] === 0xef &&
      head[1] === 0xbb &&
      head[2] === 0xbf
    );
  }

  /** The first bytes of a line without the carriage return or a byte order mark at the start. */
  #lineText(): string {
    let text = "";

    for (let i = this.#bom() ? 3 : 0; i < this.#length; i++)
      text += String.fromCharCode(this.#head[i]!);

    return text.endsWith("\r") ? text.slice(0, -1) : text;
  }

  #name(value: string): number {
    let index = this.#nameIndex.get(value);

    if (index === undefined) {
      if (this.#names.length >= MOST_NAMES) {
        this.#capped = true;

        return 0;
      }

      index = this.#names.length;
      this.#names.push(value);
      this.#nameIndex.set(value, index);
    }

    return index;
  }

  #record(start: number, kind: string): void {
    if (this.#count >= MOST_RECORDS) {
      this.#capped = true;

      return;
    }

    if (this.#count === this.#starts.length) {
      this.#starts = grown(this.#starts, Float64Array);
      this.#kinds = grown(this.#kinds, Uint16Array);
      this.#sections = grown(this.#sections, Uint16Array);
      this.#has = grown(this.#has, Uint8Array);
      this.#handles = grown(this.#handles, Uint32Array);
      this.#owners = grown(this.#owners, Uint32Array);
      const first = new Uint32Array(this.#starts.length + 1);
      first.set(this.#firstReference);
      this.#firstReference = first;
    }

    const i = this.#count++;
    this.#starts[i] = start;
    this.#kinds[i] = this.#name(kind);
    this.#sections[i] = this.#section;
    this.#firstReference[i] = this.#referenceCount;
    this.#inGroup = false;
  }

  #closeVariable(end: number): void {
    const last = this.#header.at(-1);

    if (last && last.length < 0) last.length = end - last.start;
  }

  /** Most group values play no part in the index. Read just the ones that do. */
  #group(code: number, start: number): void {
    if (code === 0) {
      const value = this.#lineText();

      // Bytes before the first group 0 are a record of their own.
      if (this.#count === 0 && start > 0) this.#record(0, "");

      if (value === "ENDSEC") this.#closeVariable(start);
      this.#record(start, value);

      if (value === "SECTION") this.#sectionNext = true;
      else if (value === "ENDSEC") this.#section = this.#name("");
      else if (value.trim() === "EOF") this.#ended = true;

      return;
    }

    if (this.#count === 0 || Number.isNaN(code)) return;
    const i = this.#count - 1;

    if (this.#sectionNext && code === 2) {
      this.#sectionNext = false;
      this.#section = this.#name(this.#lineText().trim().toUpperCase());
      this.#sections[i] = this.#section;

      return;
    }

    const header = this.#names[this.#section] === "HEADER";

    if (header && code === 9) {
      this.#closeVariable(start);

      if (this.#header.length >= MOST_NAMES) this.#capped = true;
      else this.#header.push({ name: this.#lineText().trim(), start, length: -1 });

      return;
    }

    if (code === 102) {
      this.#inGroup = this.#lineText().trim().startsWith("{");

      return;
    }

    const kind = this.#names[this.#kinds[i]!];
    const own = !header && (kind === "DIMSTYLE" ? code === 105 : code === 5);

    if (own && (this.#has[i]! & 1) === 0) {
      const parts = halves(this.#lineText().trim());

      if (parts) {
        this.#has[i] = this.#has[i]! | 1;
        [this.#handles[2 * i], this.#handles[2 * i + 1]] = parts;
      }

      return;
    }

    if (!refersBy(code)) return;
    const handle = handleText(this.#lineText());
    const parts = handle === undefined ? undefined : halves(handle);

    if (!parts) return;

    if (code === 330 && !this.#inGroup && (this.#has[i]! & 2) === 0) {
      this.#has[i] = this.#has[i]! | 2;
      [this.#owners[2 * i], this.#owners[2 * i + 1]] = parts;
    }

    if (this.#referenceCount >= MOST_REFERENCES) {
      this.#capped = true;

      return;
    }

    if (this.#referenceCount === this.#referenceCodes.length) {
      this.#referenceCodes = grown(this.#referenceCodes, Uint16Array);
      this.#references = grown(this.#references, Uint32Array);
    }

    const k = this.#referenceCount++;
    this.#referenceCodes[k] = code;
    [this.#references[2 * k], this.#references[2 * k + 1]] = parts;
  }
}
