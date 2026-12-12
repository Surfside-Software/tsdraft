// Class and file name only. No object is loaded and no path is opened.
import type { ReadOleFrame } from "./model.ts";

type Identity = NonNullable<ReadOleFrame["object"]>;

const standard = (value: string): string => value + "-0000-0000-c000-000000000046";
export const OLE_LINK = standard("00000300");
export const STATIC_DIB = standard("00000316");
const FILE = standard("00000303");
const COMPOSITE = standard("00000309");
const ITEM = standard("00000304");

const workbooks = new Set(
  ["00020810", "00020820", "00020830", "00020832", "00020833"].map(standard),
);

const pictures = new Set([
  standard("00000315"),
  STATIC_DIB,
  standard("00000319"),
  "d3e34b21-9d75-101a-8c3d-00aa001a1652", // Paint.Picture
]);

/** A packet CLSID, with its first three fields little-endian. */
export function classIdAt(view: DataView, at: number): string {
  const hex = (n: number, digits: number): string => n.toString(16).padStart(digits, "0");

  return [
    hex(view.getUint32(at, true), 8),
    hex(view.getUint16(at + 4, true), 4),
    hex(view.getUint16(at + 6, true), 4),
    hex(view.getUint16(at + 8), 4),
    hex(view.getUint32(at + 10), 8) + hex(view.getUint16(at + 14), 4),
  ].join("-");
}

/** A linked object names its own class in the link stream. A file extension is no evidence. */
export function embeddedObject(classId: string): Identity {
  const kind = workbooks.has(classId) ? "workbook" : pictures.has(classId) ? "picture" : "other";

  return { kind, classId, linked: false };
}

/** MS-OLEDS 2.3.3. Link sizes include the four bytes that give the size, unless zero. */
export function linkedObject(bytes: Uint8Array): Identity | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const uint = (at: number) => view.getUint32(at, true);

  if (bytes.length < 20 || uint(0) !== 0x02000001 || uint(4) !== 1 || uint(12) !== 0)
    return undefined;
  let pos = 16;

  // Skip the reserved and relative references. Only the absolute reference names the source.
  for (let i = 0; i < 2; i++) {
    if (pos + 4 > bytes.length) return undefined;
    const size = uint(pos);

    if (size !== 0 && size < 20) return undefined;
    pos += size || 4;
  }

  if (pos + 4 > bytes.length) return undefined;
  const size = uint(pos);
  const end = pos + size;

  // Class indicator, class id, length of the reserved name, reserved word and three times.
  if (size < 20 || end + 52 > bytes.length || uint(end) !== 0xffffffff) return undefined;

  if (uint(end + 20) * 2 > bytes.length - end - 52) return undefined;
  const classId = classIdAt(view, end + 4);
  const source = filePath(bytes.subarray(pos + 4, end));

  return { ...embeddedObject(classId), linked: true, ...(source && { source }) };
}

/** A file moniker alone or followed by an item, e.g. the range of a sheet. MS-OSHARED 2.3.7. */
function filePath(bytes: Uint8Array): string | undefined {
  if (bytes.length < 16) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const uint = (at: number) => view.getUint32(at, true);
  const word = (at: number) => view.getUint16(at, true);
  let pos = 0;

  if (classIdAt(view, 0) === COMPOSITE) {
    if (bytes.length < 36 || uint(16) !== 2) return undefined;
    pos = 20;
  }

  if (pos + 22 > bytes.length || classIdAt(view, pos) !== FILE || word(pos + 16) !== 0)
    return undefined;
  const chars = uint(pos + 18);
  const start = pos + 22;
  const end = start + chars;

  if (chars < 2 || chars > 32767 || end + 28 > bytes.length || bytes[end - 1] !== 0)
    return undefined;

  if (word(end + 2) !== 0xdead) return undefined;
  const wide = uint(end + 24);
  const next = end + 28 + wide;

  if (pos !== 0 && (next + 16 > bytes.length || classIdAt(view, next) !== ITEM)) return undefined;
  let path: string;

  if (wide > 0) {
    if (wide < 8 || wide > 65540 || wide % 2 || end + 28 + wide > bytes.length) return undefined;

    if (uint(end + 28) !== wide - 6 || word(end + 32) !== 3) return undefined;

    try {
      path = new TextDecoder("utf-16le", { fatal: true }).decode(
        bytes.subarray(end + 34, end + 28 + wide),
      );
    } catch {
      return undefined;
    }
  } else {
    // The system code page that wrote these bytes is unknown.
    const narrow = bytes.subarray(start, end - 1);

    if (narrow.some((c) => c >= 128)) return undefined;
    path = new TextDecoder().decode(narrow);
  }

  for (const c of path) if (c.charCodeAt(0) < 32) return undefined;

  return path || undefined;
}
