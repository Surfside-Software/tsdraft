// Reads the container of an AC1021 DWG (ODA spec chapter 5): the file header, the page map, the
// section map and the sections' pages, each Reed-Solomon coded, which a read takes the data
// bytes of without correcting them. Every address, size and count the file states is held to the
// file and to the read's budget before it is used, as in `./container.ts`.
import { ReadError } from "../groups.ts";
import { Malformed } from "./bits.ts";
import {
  CONTAINER_LIMITS,
  type Container,
  type ContainerLimits,
  MOST_PAGES,
  MOST_SECTIONS,
  type PageRef,
  type Section,
  type SystemPage,
} from "./container.ts";
import { decompress2007 } from "./lz77-2007.ts";

/** The pages' addresses count from here, past the 0x80 bytes of metadata and the file header. */
const PAGES_START = 0x480;

/** A Reed-Solomon block: its data bytes, and all its bytes with the parity. */
const SYSTEM_DATA = 239;
const PAGE_DATA = 251;
const BLOCK = 255;

/** The longest section name the reader takes, in bytes: the CAD app's are under 40. */
const LONGEST_NAME = 512;

/** The data bytes of `blocks` Reed-Solomon blocks of `k` data bytes each, interleaved. */
function interleaved(file: Uint8Array, at: number, blocks: number, k: number, what: string) {
  if (!(at >= 0 && at + blocks * BLOCK <= file.length))
    throw new ReadError(`the ${what} runs past the end of the file`);
  const out = new Uint8Array(blocks * k);

  for (let b = 0; b < blocks; b++)
    for (let j = 0; j < k; j++) out[b * k + j] = file[at + j * blocks + b]!;

  return out;
}

/** A size rounded up to the 8 bytes a page's data is aligned to, past 32 bits too. */
const aligned = (n: number): number => Math.ceil(n / 8) * 8;

const u64 = (view: DataView, at: number, what: string): number => {
  const n = view.getBigUint64(at, true);

  if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw new ReadError(`the ${what} is past any file`);

  return Number(n);
};

/** The bytes decompression may still write: the same budget as `./container.ts` keeps. */
class Budget {
  left: number;
  constructor(file: Uint8Array, limits: ContainerLimits) {
    this.left = Math.min(limits.bytes, Math.floor(file.length * limits.ratio));
  }
  take(n: number, what: string): void {
    if (!(n <= this.left))
      throw new ReadError(
        `${what} states ${n} bytes, past the ${this.left} bytes a read of this file may decompress`,
      );
    this.left -= n;
  }
}

const expand = (stored: Uint8Array, size: number, what: string): Uint8Array => {
  try {
    if (stored.length >= size) return stored.slice(0, size);

    return decompress2007(stored, size);
  } catch (e) {
    if (!(e instanceof Malformed)) throw e;
    throw new ReadError(`the ${what} does not decompress: ${e.message}`);
  }
};

/**
 * A system page: its data, `stored` bytes long and `size` bytes decompressed, repeated `factor`
 * times in interleaved blocks of 239 data bytes (spec 5.3).
 */
function systemPage(
  file: Uint8Array,
  address: number,
  stored: number,
  size: number,
  factor: number,
  budget: Budget,
  what: string,
  room?: number,
): SystemPage {
  if (!(stored > 0 && stored <= file.length && factor >= 1 && factor <= file.length))
    throw new ReadError(`the ${what} states ${stored} bytes ${factor} times`);
  budget.take(size, `the ${what}`);
  const blocks = Math.ceil((aligned(stored) * factor) / SYSTEM_DATA);

  if (room !== undefined && blocks * BLOCK > room)
    throw new ReadError(`the ${what} runs past its place in the page map`);
  const raw = interleaved(file, address, blocks, SYSTEM_DATA, what).subarray(0, stored);
  const data = expand(raw, size, what);

  return {
    type: 0,
    address,
    decompressedSize: size,
    compressedSize: stored,
    compressionType: stored < size ? 2 : 1,
    checksum: 0,
    checksumOk: true,
    data,
    stored: raw,
    consumed: stored,
  };
}

/**
 * Reads the container. Throws a `ReadError` for a file whose header or maps cannot be read or
 * whose sections need more than the budget, and marks a section whose pages cannot be read with
 * its `problem`. The pages' checksums and CRCs are not checked: their seeds are the file's own.
 */
export function readContainer2007(
  file: Uint8Array,
  limits: ContainerLimits = CONTAINER_LIMITS,
): Container {
  if (file.length < PAGES_START) throw new ReadError("the file is too short for a DWG");
  const budget = new Budget(file, limits);
  // The file header: three interleaved blocks at 0x80, which hold its sizes, then its data.
  const coded = interleaved(file, 0x80, 3, SYSTEM_DATA, "file header");
  const cv = new DataView(coded.buffer);
  const stated = cv.getInt32(0x18, true);
  const length = Math.abs(stated);

  if (length > coded.length - 0x20) throw new ReadError("the file header states too many bytes");

  const headerData = expand(
    coded.subarray(0x20, 0x20 + length),
    stated < 0 ? length : 0x110,
    "file header",
  );

  if (headerData.length < 0x110) throw new ReadError("the file header is too short");
  const hv = new DataView(headerData.buffer, headerData.byteOffset, headerData.byteLength);

  const NAMES = [
    "headerSize",
    "fileSize",
    "pageMapCrcCompressed",
    "pageMapFactor",
    "pageMapCrcSeed",
    "pageMap2Offset",
    "pageMap2Id",
    "pageMapOffset",
    "pageMapId",
    "header2Offset",
    "pageMapSizeCompressed",
    "pageMapSize",
    "pageCount",
    "pageMaxId",
  ];

  const fields: Record<string, number> = {};
  NAMES.forEach((name, k) => {
    fields[name] = name.includes("Crc") ? 0 : u64(hv, k * 8, `file header's ${name}`);
  });

  for (const [name, at] of [
    ["sectionCount", 0xa0],
    ["sectionMapSizeCompressed", 0xb0],
    ["sectionMapId", 0xc0],
    ["sectionMapSize", 0xc8],
    ["sectionMapFactor", 0xd8],
  ] as const)
    fields[name] = u64(hv, at, `file header's ${name}`);

  const pageMapPage = systemPage(
    file,
    PAGES_START + fields.pageMapOffset!,
    fields.pageMapSizeCompressed!,
    fields.pageMapSize!,
    fields.pageMapFactor!,
    budget,
    "page map",
  );

  // Pairs of a size and a page's number, laid out one after another from PAGES_START.
  const pages: PageRef[] = [];
  const pm = new DataView(pageMapPage.data.buffer);
  let address = PAGES_START;

  for (let o = 0; o + 16 <= pageMapPage.data.length; o += 16) {
    const size = Number(pm.getBigInt64(o, true));
    const number = Number(pm.getBigInt64(o + 8, true));

    if (!(size >= 0 && address + size <= file.length))
      throw new ReadError("the page map lists a page past the end of the file");

    if (pages.length >= MOST_PAGES)
      throw new ReadError(`the page map lists more than ${MOST_PAGES} pages`);
    pages.push({ number: Math.abs(number), size, address });
    address += size;
  }

  // A page of a negative number is a gap, which no section names.
  const byNumber = new Map<number, PageRef>();
  pages.forEach((page, k) => {
    if (Number(pm.getBigInt64(k * 16 + 8, true)) < 0) return;

    if (byNumber.has(page.number))
      throw new ReadError(`the page map lists page ${page.number} twice`);
    byNumber.set(page.number, page);
  });
  const sectionMapRef = byNumber.get(fields.sectionMapId!);

  if (!sectionMapRef) throw new ReadError("the section map's page is not in the page map");

  const sectionMapPage = systemPage(
    file,
    sectionMapRef.address,
    fields.sectionMapSizeCompressed!,
    fields.sectionMapSize!,
    fields.sectionMapFactor!,
    budget,
    "section map",
    sectionMapRef.size,
  );

  const map = sectionMapPage.data;
  const sm = new DataView(map.buffer, map.byteOffset, map.byteLength);
  const sections: Section[] = [];
  const named = new Set<number>();
  let o = 0;

  while (o + 64 <= map.length) {
    if (sections.length >= MOST_SECTIONS)
      throw new ReadError(`the section map lists more than ${MOST_SECTIONS} sections`);
    const at = (k: number) => u64(sm, o + k * 8, "section map");
    const size = at(0);
    const maxPageSize = at(1);
    const encrypted = at(2);
    const nameBytes = at(4);
    const encoding = at(6);
    const pageCount = at(7);
    o += 64;

    if (nameBytes > LONGEST_NAME || o + nameBytes > map.length)
      throw new ReadError("the section map ends inside a section's name");
    let name = "";

    for (let c = 0; c + 1 < nameBytes; c += 2) {
      const code = sm.getUint16(o + c, true);

      if (code === 0) break;
      name += String.fromCharCode(code);
    }

    o += nameBytes;

    if (pageCount > (map.length - o) / 56 || pageCount > pages.length)
      throw new ReadError(`the section map lists more pages of ${name} than it holds`);

    const section: Section = {
      name,
      id: sections.length,
      size,
      pageCount,
      maxPageSize,
      unknown: encoding,
      compressed: 0,
      encrypted,
      pages: [],
      data: new Uint8Array(0),
      problem: undefined,
    };

    const fail = (problem: string): void => {
      section.problem ??= problem;
    };

    const refs: { offset: number; number: number; size: number; stored: number }[] = [];

    for (let p = 0; p < pageCount; p++, o += 56) {
      const g = (k: number) => u64(sm, o + k * 8, "section map");
      refs.push({ offset: g(0), number: g(2), size: g(3), stored: g(4) });
    }

    if (name === "" && size === 0) continue;

    if (maxPageSize > limits.pageSize || (maxPageSize === 0 && size > 0))
      fail(`a page size of ${maxPageSize} bytes`);

    if (encrypted !== 0) fail("its pages are encrypted");

    if (encoding !== 1 && encoding !== 4) fail(`an encoding of ${encoding}`);
    budget.take(size, `the section ${name}`);
    section.data = new Uint8Array(size);
    // Each page holds the part of the section from its offset; two parts that overlap would write
    // a byte twice, so the pages are checked before any is read.
    const inOrder = refs.toSorted((a, b) => a.offset - b.offset);

    for (let k = 0; k < inOrder.length; k++) {
      const page = inOrder[k]!;

      if (page.size > limits.pageSize || !(page.offset < size))
        fail(`page ${page.number} holds more than its part of the section`);

      if (k > 0 && page.offset < inOrder[k - 1]!.offset + inOrder[k - 1]!.size)
        fail("two of its pages overlap");
    }

    for (const page of section.problem === undefined ? refs : []) {
      const ref = byNumber.get(page.number);

      if (!ref) {
        fail(`page ${page.number} is not in the file`);
        break;
      }

      if (named.has(page.number)) {
        fail(`page ${page.number} is named twice`);
        break;
      }

      named.add(page.number);

      if (!(page.stored > 0 && page.stored <= ref.size)) {
        fail(`page ${page.number} stores more than its place in the page map`);
        break;
      }

      const blocks = Math.ceil(aligned(page.stored) / PAGE_DATA);

      if (encoding === 4 && blocks * BLOCK > ref.size) {
        fail(`page ${page.number} runs past its place in the page map`);
        break;
      }

      try {
        // The whole page decompresses, a last one's zeros past the section's end too, which the
        // section's own size did not take.
        budget.take(Math.max(0, page.offset + page.size - size), `page ${page.number}`);

        const raw =
          encoding === 4
            ? interleaved(file, ref.address, blocks, PAGE_DATA, `page ${page.number}`)
            : file.subarray(ref.address, ref.address + page.stored);

        if (raw.length < page.stored) throw new ReadError("it runs past the end of the file");
        const stored = raw.subarray(0, page.stored);
        // A last page may hold zeros past the section's end, which the section leaves out.
        const part = expand(stored, page.size, `page ${page.number}`);
        section.data.set(part.subarray(0, size - page.offset), page.offset);
        section.pages.push({
          number: page.number,
          dataSize: page.size,
          startOffset: page.offset,
          address: ref.address,
          pageSize: ref.size,
          headerChecksum: 0,
          dataChecksum: 0,
          headerChecksumOk: true,
          dataChecksumOk: true,
          stored,
          consumed: page.stored,
          stats: undefined,
        });
      } catch (e) {
        if (!(e instanceof ReadError)) throw e;
        fail(e.message);
        break;
      }
    }

    if (section.problem !== undefined) section.data = new Uint8Array(0);
    sections.push(section);
  }

  return {
    version: String.fromCharCode(...file.subarray(0, 6)),
    plainHeader: Uint8Array.from(file.subarray(0, 0x80)),
    headerData,
    headerCrcOk: true,
    fields,
    pageMapPage,
    sectionMapPage,
    pages,
    sections,
    sectionMapHeader: [],
  };
}
