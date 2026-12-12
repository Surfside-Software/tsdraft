// Decodes the fixed sections of an AC1032 DWG: the header variables, the class list and the
// template, each held to the size it states.
import { crc16 } from "./checksum.ts";
import { CLASS_FIELDS, CLASSES_HEAD_FIELDS } from "./class-schema.ts";
import { HEADER_FIELDS } from "./header-schema.ts";
import { R2007, R2010, R2018, type Rec } from "./schema.ts";
import { BitReader, Malformed } from "./bits.ts";
import {
  decodeFields,
  GROWTH_WORDS,
  RECORD_WORDS,
  type DecodeBudget,
  type ReadStreams,
} from "./decode.ts";

export interface StreamLayout {
  /** Bit position where the data stream starts. */
  dataStart: number;
  /** Bit position just after the last data bit the schema consumed. */
  dataEnd: number;
  /** Bit position of the string stream, or -1. */
  textStart: number;
  textEnd: number;
  /** Bit position the schema read the string stream up to. */
  textRead: number;
  /** Bit position of the "has strings" flag. */
  flagBit: number;
  handleStart: number;
  handleEnd: number;
  /** End of the record in bits. */
  end: number;
}

/** What a format does with a record's text: its version, and the code page of 8-bit text. */
export interface TextFormat {
  readonly version: number;
  /** Set for the formats before R2007, which hold text in bytes in the data stream. */
  readonly decode8?: (bytes: Uint8Array) => string;
  /** The code page of that text, at 0x13 of the file header (spec 3.2.5). */
  readonly codePage?: number;
}

export const FORMAT_2018: TextFormat = { version: R2018 };

/** A record's three streams, and where each lies in it. */
export interface OpenedStreams {
  s: ReadStreams;
  layout: StreamLayout;
}

/**
 * Splits a record into its three streams (spec 20.1). `dataStart` is where plain data begins,
 * `handleStart` where the handle stream begins, and from R2007 the string flag is the bit before
 * it; before R2007 a record's text is in its data stream. Throws `Malformed` when the streams the
 * record states do not fit inside it.
 */
export function openStreams(
  data: Uint8Array,
  dataStart: number,
  handleStart: number,
  end: number,
  format: TextFormat = FORMAT_2018,
): OpenedStreams {
  if (!(dataStart < handleStart && handleStart <= end && end <= data.length * 8))
    throw new Malformed("the record's streams do not fit inside it");

  if (format.version < R2007) {
    const inline = new BitReader(data, dataStart, handleStart);

    return {
      s: {
        data: inline,
        text: inline,
        handles: new BitReader(data, handleStart, end),
        version: format.version,
        ...(format.decode8 && { decode8: format.decode8 }),
      },
      layout: {
        dataStart,
        dataEnd: 0,
        textStart: -1,
        textEnd: -1,
        textRead: -1,
        flagBit: handleStart,
        handleStart,
        handleEnd: 0,
        end,
      },
    };
  }

  const flagBit = handleStart - 1;
  const flag = new BitReader(data, flagBit, handleStart).bit();
  let textStart = -1;
  let textEnd = -1;
  let text: BitReader | undefined;

  if (flag) {
    let p = flagBit - 16;

    if (p < dataStart) throw new Malformed("the string stream's size is outside the record");
    let size = new BitReader(data, p, flagBit).rs();

    if (size & 0x8000) {
      p -= 16;

      if (p < dataStart) throw new Malformed("the string stream's size is outside the record");
      const hi = new BitReader(data, p, p + 16).rs();
      size = (size & 0x7fff) | (hi << 15);
    }

    textEnd = p;
    textStart = p - size;

    if (textStart < dataStart) throw new Malformed("the string stream starts before the data");
    text = new BitReader(data, textStart, textEnd);
  }

  const s: ReadStreams = {
    data: new BitReader(data, dataStart, flag ? textStart : flagBit),
    text,
    handles: new BitReader(data, handleStart, end),
    version: format.version,
  };

  return {
    s,
    layout: {
      dataStart,
      dataEnd: 0,
      textStart,
      textEnd,
      textRead: -1,
      flagBit,
      handleStart,
      handleEnd: 0,
      end,
    },
  };
}

export function finishLayout(s: ReadStreams, layout: StreamLayout): StreamLayout {
  layout.dataEnd = s.data.pos;
  layout.handleEnd = s.handles.pos;
  layout.textRead = s.text ? s.text.pos : -1;

  return layout;
}

/** What a section's frame depends on: the format, and the file's maintenance version. */
export interface SectionFormat extends TextFormat {
  /** Byte 0x0B of the file header (spec 4.1). */
  readonly maintenance: number;
}

export const SECTIONS_2018: SectionFormat = { ...FORMAT_2018, maintenance: 0 };

/**
 * The size fields that start the header and the class list, held to the section's bytes: the
 * size, from R2010 with a maintenance version past 3 a long that is the size's high half,
 * and from R2007 the size of the data in bits (spec chapters 9 and 10). Before R2007 the data,
 * its text and its handles are one stream, which runs to the end of the size.
 */
function framed(
  data: Uint8Array,
  sentinel: readonly number[],
  what: string,
  format: SectionFormat,
  budget: DecodeBudget | undefined,
) {
  if (data.length < 24 + 2 + 16) throw new Malformed(`${what}: too short`);

  for (let i = 0; i < 16; i++)
    if (data[i] !== sentinel[i]) throw new Malformed(`${what}: bad start sentinel`);
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const high = format.version >= R2018 || (format.version >= R2010 && format.maintenance > 3);
  const sizeHigh = high ? dv.getUint32(20, true) : 0;
  const size = dv.getUint32(16, true) + sizeHigh * 2 ** 32;
  const start = high ? 24 : 20;

  if (start + size + 2 > data.length)
    throw new Malformed(`${what}: its size runs past its section`);
  const crc = dv.getUint16(start + size, true);
  const crcOk = crc16(0xc0c1, data, 16, start + size) === crc;
  const end = (start + size) * 8;

  if (format.version < R2007) {
    const inline = new BitReader(data, start * 8, end);

    const s: ReadStreams = {
      data: inline,
      text: inline,
      handles: inline,
      version: format.version,
      ...(format.decode8 && { decode8: format.decode8 }),
      budget,
    };

    const layout: StreamLayout = {
      dataStart: start * 8,
      dataEnd: 0,
      textStart: -1,
      textEnd: -1,
      textRead: -1,
      flagBit: end,
      handleStart: end,
      handleEnd: 0,
      end,
    };

    return { size, sizeHigh, bitSize: size * 8, s, layout, start, end, crcOk };
  }

  const bitSize = dv.getUint32(start, true);

  if (!(32 < bitSize && bitSize <= size * 8))
    throw new Malformed(`${what}: its bit size is outside it`);
  const base = start * 8;
  const { s, layout } = openStreams(data, base + 32, base + bitSize, end, format);
  s.budget = budget;

  return { size, sizeHigh, bitSize, s, layout, start, end, crcOk };
}

export interface HeaderSection {
  size: number;
  /** The size's high half, which is part of `size`. */
  sizeHigh: number;
  bitSize: number;
  vars: Rec;
  layout: StreamLayout;
  crcOk: boolean;
  trailing: number;
}

export const HEADER_START = [
  0xcf, 0x7b, 0x1f, 0x23, 0xfd, 0xde, 0x38, 0xa9, 0x5f, 0x7c, 0x68, 0xb8, 0x4e, 0x6d, 0x33, 0x5f,
];

/** The header's variables. What decoding them builds is charged to `budget` where one is given. */
export function readHeader(
  data: Uint8Array,
  format: SectionFormat = SECTIONS_2018,
  budget?: DecodeBudget,
): HeaderSection {
  const { size, sizeHigh, bitSize, s, layout, start, crcOk } = framed(
    data,
    HEADER_START,
    "header",
    format,
    budget,
  );

  budget?.take(RECORD_WORDS, "");
  const vars = decodeFields(HEADER_FIELDS, s);
  finishLayout(s, layout);

  return {
    size,
    sizeHigh,
    bitSize,
    vars,
    layout,
    crcOk,
    trailing: data.length - (start + size + 2 + 16),
  };
}

/** Bound the class list by the range of a bitshort class number. */
export const MOST_CLASSES = 1 << 16;

export const CLASSES_START = [
  0x8d, 0xa1, 0xc4, 0xb8, 0xc4, 0xa9, 0xf8, 0xc5, 0xc0, 0xdc, 0xf4, 0x5f, 0xe7, 0xcf, 0xb6, 0x8a,
];

export interface ClassesSection {
  size: number;
  /** The size's high half, which is part of `size`. */
  sizeHigh: number;
  bitSize: number;
  head: Rec;
  classes: Rec[];
  layout: StreamLayout;
  crcOk: boolean;
  /** Bits between the end of the streams and the CRC. */
  tailBits: string;
  trailing: number;
}

/** The class list. What decoding it builds is charged to `budget` where one is given. */
export function readClasses(
  data: Uint8Array,
  format: SectionFormat = SECTIONS_2018,
  budget?: DecodeBudget,
): ClassesSection {
  const { size, sizeHigh, bitSize, s, layout, start, end, crcOk } = framed(
    data,
    CLASSES_START,
    "classes",
    format,
    budget,
  );

  const head = decodeFields(CLASSES_HEAD_FIELDS, s);
  const classes: Rec[] = [];
  // Each class reads at least one bit, so the loop ends with the stream. Before R2007 the stream
  // runs to the end of a whole byte, and fewer than 8 bits left are its padding.
  const padding = format.version < R2007 ? 8 : 1;

  while (s.data.left >= padding) {
    if (classes.length >= MOST_CLASSES) throw new Malformed(`classes: more than ${MOST_CLASSES}`);
    budget?.take(RECORD_WORDS + GROWTH_WORDS, "");
    classes.push(decodeFields(CLASS_FIELDS, s));
  }

  finishLayout(s, layout);
  let tailBits = "";
  const r = new BitReader(data, start * 8 + bitSize, end);

  // Keep only a short run of padding between the streams and the CRC.
  while (r.pos < end && tailBits.length < 64) tailBits += r.bit();

  return {
    size,
    sizeHigh,
    bitSize,
    head,
    classes,
    layout,
    crcOk,
    tailBits,
    trailing: data.length - (start + size + 2 + 16),
  };
}

/**
 * `MEASUREMENT` from `AcDb:Template` (spec chapter 22): a short
 * count, that many shorts of a description, then the variable as a short.
 */
export function readMeasurement(data: Uint8Array): number {
  if (data.length < 2) throw new Malformed("template: too short");
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const length = dv.getUint16(0, true);
  const at = 2 + 2 * length;

  if (at + 2 > data.length) throw new Malformed("template: its description runs past it");

  return dv.getUint16(at, true);
}
