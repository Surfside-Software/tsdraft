// The object after an OLE frame's corners. Only a static DIB's own CONTENTS stream is a picture.
// No application is run, no link followed and no other stream is returned.
import { base64 } from "../raster.ts";
import type { ReadOleFrame, ReadOptions } from "./model.ts";
import { classIdAt, embeddedObject, linkedObject, OLE_LINK, STATIC_DIB } from "./ole-object.ts";

const END = 0xfffffffe;
const NONE = 0xffffffff;
const PREFIX = 30;
const MINI_LIMIT = 4096;
const MAX_BYTES = 96 * 1024 * 1024;

/** The most pixels in a read, or drawn across one picture and its xrefs. */
export const OLE_PIXELS = 16_777_216;

/** The work and space for the OLE pictures of one read, shared by the readers. */
export class OlePictures {
  #left = MAX_BYTES;
  #pixels = OLE_PIXELS;
  readonly #pictures: boolean;
  readonly #objects: boolean;

  constructor(options?: Pick<ReadOptions, "olePictures" | "oleObjects">) {
    this.#pictures = options === undefined || options.olePictures === true;
    this.#objects = options?.oleObjects === true;
  }

  /** Room for one frame's data after its corners. Each byte is charged once, even on a miss. */
  allocate(length: number): Uint8Array | undefined {
    if (
      !Number.isInteger(length) ||
      length < PREFIX + (this.#objects ? 3 * 512 : 512 + MINI_LIMIT) ||
      length > this.#left ||
      (length - PREFIX) % 512 !== 0 ||
      (!this.#objects && (!this.#pictures || this.#pixels === 0))
    )
      return undefined;
    this.#left -= length;

    return new Uint8Array(length);
  }

  /** Give a kept frame only what the read asked for and the class and stream establish. */
  attach(frame: ReadOleFrame, object: Uint8Array): void {
    const picture = this.#pictures && this.#pixels > 0;
    const file = compound(object, picture, this.#objects);

    if (!file) return;
    const { classId, stream } = file;

    if (this.#objects) {
      const identity =
        classId === OLE_LINK ? stream && linkedObject(stream) : embeddedObject(classId);

      if (identity) Object.assign(frame, { object: identity });
    }

    if (!picture || classId !== STATIC_DIB || !stream) return;
    const bitmap = dib(stream, this.#pixels);

    if (bitmap) {
      this.#pixels -= bitmap.width * bitmap.height;
      Object.assign(frame, { bitmap });
    }
  }
}

/**
 * The compound file starts 30 bytes into the object in the frames we read. MS-CFB sections
 * 2.2–2.6 give its header, allocation tables and directory. A sector can occur just once
 * among the tables, directory and selected stream, even in a damaged file.
 */
function compound(
  bytes: Uint8Array,
  picture: boolean,
  objects: boolean,
): { classId: string; stream?: Uint8Array } | undefined {
  if (bytes.length < PREFIX + 512 || bytes.length > MAX_BYTES) return undefined;
  const stated = new DataView(bytes.buffer, bytes.byteOffset + PREFIX - 4, 4);

  if (stated.getUint32(0, true) !== bytes.length - PREFIX) return undefined;
  const data = bytes.subarray(PREFIX);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const word = (i: number) => view.getUint16(i, true);
  const uint = (i: number) => view.getUint32(i, true);

  if (
    uint(0) !== 0xe011cfd0 ||
    uint(4) !== 0xe11ab1a1 ||
    word(28) !== 0xfffe ||
    word(32) !== 6 ||
    uint(56) !== MINI_LIMIT
  )
    return undefined;
  const major = word(26);
  const shift = word(30);

  if (!((major === 3 && shift === 9) || (major === 4 && shift === 12))) return undefined;
  const size = 2 ** shift;
  const count = data.length / size - 1;
  const per = size / 4;
  const pages = uint(44);

  if (!Number.isInteger(count) || pages < Math.ceil(count / per) || pages > count) return undefined;
  const used = new Uint8Array(count);
  const at = (n: number) => (n + 1) * size;

  const take = (n: number): boolean => {
    if (n >= count || used[n]) return false;
    used[n] = 1;

    return true;
  };

  // The first 109 FAT sector numbers fit in the header. Each further list ends in a link.
  const fat: number[] = [];

  const list = (start: number, slots: number): boolean => {
    for (let i = 0; i < slots && fat.length < pages; i++) {
      const n = uint(start + 4 * i);

      if (!take(n)) return false;
      fat.push(n);
    }

    return true;
  };

  if (!list(76, 109)) return undefined;
  let more = uint(68);

  for (let i = 0; i < uint(72); i++) {
    if (fat.length === pages || !take(more) || !list(at(more), per - 1)) return undefined;
    more = uint(at(more) + size - 4);
  }

  if (more !== END || fat.length !== pages) return undefined;
  const next = (n: number) => uint(at(fat[Math.floor(n / per)]!) + 4 * (n % per));

  for (const n of fat) if (next(n) !== 0xfffffffd) return undefined;

  const directory: number[] = [];

  for (let n = uint(48); n !== END; n = next(n)) {
    if (!take(n)) return undefined;
    directory.push(at(n));
  }

  const root = directory[0];

  if (root === undefined || data[root + 66] !== 5) return undefined;
  const classId = classIdAt(view, root + 80);

  if (classId === "00000000-0000-0000-0000-000000000000") return undefined;

  const wanted =
    classId === OLE_LINK && objects
      ? "\x01Ole"
      : classId === STATIC_DIB && picture
        ? "CONTENTS"
        : undefined;

  if (wanted === undefined) return { classId };

  // Only the root's own children count. Unused entries and nested storages can hold other data.
  const pending = [uint(root + 76)];
  const entries = new Uint8Array(directory.length * (size / 128));
  let found: number | undefined;

  while (pending.length > 0) {
    const id = pending.pop()!;

    if (id === NONE) continue;

    if (id === 0 || id >= entries.length || entries[id]) return undefined;
    entries[id] = 1;
    const pos = directory[Math.floor((128 * id) / size)]! + ((128 * id) % size);
    pending.push(uint(pos + 68), uint(pos + 72));

    if (
      data[pos + 66] !== 2 ||
      word(pos + 64) !== 2 * (wanted.length + 1) ||
      word(pos + 2 * wanted.length) !== 0
    )
      continue;
    let name = "";

    for (let k = 0; k < wanted.length; k++) name += String.fromCharCode(word(pos + 2 * k));

    if (name !== wanted) continue;

    if (found !== undefined) return undefined;
    found = pos;
  }

  if (found === undefined) return { classId };
  const length = uint(found + 120);

  if (uint(found + 124) !== 0 || !length || length > count * size) return { classId };

  if (classId === OLE_LINK && length > 1024 * 1024) return { classId };
  const start = uint(found + 116);

  // A chain of regular sectors. The stream's declared size must match the whole chain.
  const sectors = (first: number, length: number): number[] | undefined => {
    if (length > count * size) return undefined;
    const offsets: number[] = [];
    let n = first;

    for (let p = 0; p < length; p += size) {
      if (!take(n)) return undefined;
      offsets.push(at(n));
      n = next(n);
    }

    return n === END ? offsets : undefined;
  };

  if (length >= MINI_LIMIT) {
    const offsets = sectors(start, length);

    if (!offsets) return { classId };
    const stream = new Uint8Array(length);

    for (const [i, offset] of offsets.entries())
      stream.set(data.subarray(offset, offset + Math.min(size, length - i * size)), i * size);

    return { classId, stream };
  }

  // A short link sits in 64-byte sectors of the root's mini stream. Index the two
  // regular chains, copying only the bytes of this link, never all the other objects.
  if (classId !== OLE_LINK || uint(root + 124) !== 0) return { classId };
  const room = uint(root + 120);
  const mini = sectors(uint(root + 116), room);
  const table = sectors(uint(60), uint(64) * size);

  if (!mini || !table) return { classId };
  const stream = new Uint8Array(length);
  const seen = new Set<number>();
  let n = start;

  for (let p = 0; p < length; p += 64) {
    const block = n * 64;
    const page = table[Math.floor(n / per)];

    if (block + 64 > room || page === undefined || seen.has(n)) return { classId };
    seen.add(n);
    const offset = mini[Math.floor(block / size)]! + (block % size);
    stream.set(data.subarray(offset, offset + Math.min(64, length - p)), p);
    n = uint(page + 4 * (n % per));
  }

  return n === END ? { classId, stream } : { classId };
}

/** The bitmap file in CONTENTS. MS-WMF, BitmapInfoHeader and DeviceIndependentBitmap. */
function dib(bytes: Uint8Array, left: number): ReadOleFrame["bitmap"] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const uint = (i: number) => view.getUint32(i, true);

  if (
    view.getUint16(0, true) !== 0x4d42 ||
    uint(2) !== bytes.length ||
    uint(14) !== 40 ||
    view.getUint16(26, true) !== 1
  )
    return undefined;
  const start = uint(10);
  const width = view.getInt32(18, true);
  const rows = view.getInt32(22, true);
  const height = Math.abs(rows);
  const bits = view.getUint16(28, true);
  const mode = uint(30);

  if (width <= 0 || height === 0 || width * height > left || (bits !== 24 && bits !== 32))
    return undefined;

  if (mode === 3) {
    if (
      bits !== 32 ||
      start < 66 ||
      uint(54) !== 0xff0000 ||
      uint(58) !== 0xff00 ||
      uint(62) !== 0xff
    )
      return undefined;
  } else if (mode !== 0 || start < 54) return undefined;

  const stride = Math.ceil((width * bits) / 32) * 4;

  if (start + stride * height > bytes.length) return undefined;
  const rgb = new Uint8Array(width * height * 3);
  let out = 0;

  for (let y = 0; y < height; y++) {
    let p = start + (rows < 0 ? y : height - 1 - y) * stride;

    for (let x = 0; x < width; x++, p += bits / 8) {
      rgb[out++] = bytes[p + 2]!;
      rgb[out++] = bytes[p + 1]!;
      rgb[out++] = bytes[p]!;
    }
  }

  return { width, height, rgb: base64(rgb) };
}
