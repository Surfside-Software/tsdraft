// Reads the container of an AC1015 DWG (ODA spec chapter 3): the file header's section locators,
// whose sections are contiguous byte ranges rather than the paged sections of R2004 and later.
import { ReadError } from "../groups.ts";
import type { Container, Section, SectionPage, SystemPage } from "./container.ts";

/** The sentinel after the file header's CRC (spec 3.2.6). */
const HEADER_SENTINEL = [
  0x95, 0xa0, 0x4e, 0x28, 0x99, 0x82, 0x1a, 0xe5, 0x5e, 0x41, 0xe0, 0x5f, 0x9d, 0x3a, 0x4d, 0x00,
];

/** The most section-locator records read: the spec has seen six. */
const MOST_LOCATORS = 64;

interface Locator {
  readonly record: number;
  readonly seek: number;
  readonly size: number;
}

function page(number: number, seek: number, data: Uint8Array): SectionPage {
  return {
    number,
    dataSize: data.length,
    startOffset: 0,
    address: seek,
    pageSize: data.length,
    headerChecksum: 0,
    dataChecksum: 0,
    headerChecksumOk: true,
    dataChecksumOk: true,
    stored: data,
    consumed: data.length,
    stats: undefined,
  };
}

function section(name: string, id: number, seek: number, data: Uint8Array): Section {
  return {
    name,
    id,
    size: data.length,
    pageCount: 1,
    maxPageSize: data.length,
    unknown: 0,
    compressed: 1,
    encrypted: 0,
    pages: [page(id, seek, data)],
    data,
    problem: undefined,
  };
}

function emptySystemPage(): SystemPage {
  const data = new Uint8Array(0);

  return {
    type: 0,
    address: 0,
    decompressedSize: 0,
    compressedSize: 0,
    compressionType: 1,
    checksum: 0,
    checksumOk: true,
    data,
    stored: data,
    consumed: 0,
  };
}

/**
 * Reads the section locators and slices the sections they name. Throws a `ReadError` for a file
 * whose header or required sections cannot be read. `AcDb:AcDbObjects` is the file's prefix before
 * the object map, not because every byte there is an object, but because an R2000 object map holds
 * absolute file addresses; keeping that address space lets the document read each object where the
 * map puts it.
 */
export function readContainer2000(file: Uint8Array): Container {
  if (file.length < 0x80) throw new ReadError("the file is too short for a DWG");
  const dv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const count = dv.getUint32(0x15, true);

  if (count < 3 || count > MOST_LOCATORS)
    throw new ReadError(`the file header lists ${count} section locators`);
  const recordsEnd = 0x19 + count * 9;

  if (recordsEnd + 18 > file.length) throw new ReadError("the file header runs past the file");

  for (let i = 0; i < HEADER_SENTINEL.length; i++)
    if (file[recordsEnd + 2 + i] !== HEADER_SENTINEL[i])
      throw new ReadError("the file header's sentinel does not match");

  const locators = new Map<number, Locator>();

  for (let i = 0; i < count; i++) {
    const at = 0x19 + i * 9;
    const record = file[at]!;
    const seek = dv.getUint32(at + 1, true);
    const size = dv.getUint32(at + 5, true);

    if (locators.has(record)) throw new ReadError(`the file header lists section ${record} twice`);

    if (seek > file.length || size > file.length - seek)
      throw new ReadError(`section ${record} runs past the end of the file`);
    locators.set(record, { record, seek, size });
  }

  const needed = [0, 1, 2];

  for (const record of needed)
    if (!locators.has(record)) throw new ReadError(`the file header names no section ${record}`);

  const slice = (record: number): Locator & { data: Uint8Array } => {
    const at = locators.get(record)!;

    return { ...at, data: file.subarray(at.seek, at.seek + at.size) };
  };

  const header = slice(0);
  const classes = slice(1);
  const handles = slice(2);
  const template = locators.has(4) ? slice(4) : undefined;
  const free = locators.has(3) ? slice(3) : undefined;
  const auxiliary = locators.has(5) ? slice(5) : undefined;

  const objectData = file.subarray(0, handles.seek);

  const sections: Section[] = [
    section("AcDb:AcDbObjects", 1, 0, objectData),
    section("AcDb:Handles", 2, handles.seek, handles.data),
    section("AcDb:Classes", 3, classes.seek, classes.data),
    section("AcDb:Header", 4, header.seek, header.data),
  ];

  if (template !== undefined)
    sections.push(section("AcDb:Template", 5, template.seek, template.data));

  if (free !== undefined) sections.push(section("AcDb:ObjFreeSpace", 6, free.seek, free.data));

  if (auxiliary !== undefined)
    sections.push(section("AcDb:AuxHeader", 7, auxiliary.seek, auxiliary.data));

  return {
    version: String.fromCharCode(...file.subarray(0, 6)),
    plainHeader: Uint8Array.from(file.subarray(0, 0x80)),
    headerData: new Uint8Array(0),
    headerCrcOk: true,
    fields: { locators: count },
    pageMapPage: emptySystemPage(),
    sectionMapPage: emptySystemPage(),
    pages: [],
    sections,
    sectionMapHeader: [],
  };
}
