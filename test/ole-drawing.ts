// A compound file made for the tests. Its picture's sectors run backwards, so reading the file
// straight through from a bitmap header would miss all but the first sector.
import { createDrawing, toDXF } from "../src/index.ts";

const END = 0xfffffffe;
const NONE = 0xffffffff;

/** A 31 by 45 static bitmap. Its top left pixel is red and its bottom right pixel is blue. */
export function frameData(bits: 24 | 32 = 32, large = false): Buffer {
  const width = 31;
  const rows = 45;
  const stride = Math.ceil((width * bits) / 32) * 4;
  const start = bits === 32 ? 66 : 54;
  const bmp = Buffer.alloc(start + stride * rows);
  bmp.write("BM");
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(start, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeUInt32LE(width, 18);
  bmp.writeInt32LE(bits === 24 ? -rows : rows, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(bits, 28);

  if (bits === 32) {
    bmp.writeUInt32LE(3, 30);
    bmp.writeUInt32LE(0xff0000, 54);
    bmp.writeUInt32LE(0xff00, 58);
    bmp.writeUInt32LE(0xff, 62);
  }

  bmp[start + (bits === 24 ? 0 : rows - 1) * stride + 2] = 255;
  bmp[start + (bits === 24 ? rows - 1 : 0) * stride + (width - 1) * (bits / 8)] = 255;

  // Sector zero is the directory, then one or 110 FAT sectors, then (only for 110) a DIFAT.
  const first = large ? 14_000 : 1 + Math.ceil(bmp.length / 512);
  const pages = large ? 110 : 1;
  const data = Buffer.alloc(128 + (first + 2) * 512);
  data.writeUInt16LE(0x5580);

  for (const [i, [x, y]] of [
    [1, 6],
    [5, 6],
    [5, 2],
    [1, 2],
  ].entries()) {
    data.writeDoubleLE(x!, 2 + i * 24);
    data.writeDoubleLE(y!, 10 + i * 24);
  }

  const file = data.subarray(128);
  data.writeUInt32LE(file.length, 124);
  const at = (n: number) => (n + 1) * 512;
  const fat = (n: number, value: number) => file.writeUInt32LE(value, at(1) + 4 * n);
  file.writeUInt32LE(0xe011cfd0, 0);
  file.writeUInt32LE(0xe11ab1a1, 4);
  file.writeUInt16LE(0x3e, 24);
  file.writeUInt16LE(3, 26);
  file.writeUInt16LE(0xfffe, 28);
  file.writeUInt16LE(9, 30);
  file.writeUInt16LE(6, 32);
  file.writeUInt32LE(pages, 44);
  file.writeUInt32LE(4096, 56);
  file.writeUInt32LE(END, 60);
  file.writeUInt32LE(large ? 111 : END, 68);
  file.writeUInt32LE(large ? 1 : 0, 72);
  file.fill(255, 76, 512);
  file.fill(255, at(1), at(pages + 1));
  fat(0, END);

  for (let n = 1; n <= pages; n++) {
    file.writeUInt32LE(n, n <= 109 ? 76 + (n - 1) * 4 : at(111));
    fat(n, 0xfffffffd);
  }

  if (large) {
    file.fill(255, at(111) + 4, at(112));
    file.writeUInt32LE(END, at(112) - 4);
    fat(111, 0xfffffffc);
  }

  const entry = (offset: number, name: string, kind: number, child: number) => {
    file.write(name, offset, "utf16le");
    file.writeUInt16LE(2 * (name.length + 1), offset + 64);
    file[offset + 66] = kind;
    file[offset + 67] = 1;
    file.writeUInt32LE(NONE, offset + 68);
    file.writeUInt32LE(NONE, offset + 72);
    file.writeUInt32LE(child, offset + 76);
  };

  entry(512, "Root Entry", 5, 1);
  file.writeUInt32LE(0x316, 512 + 80);
  file[512 + 88] = 0xc0;
  file[512 + 95] = 0x46;
  file.writeUInt32LE(END, 512 + 116);
  entry(640, "CONTENTS", 2, NONE);
  file.writeUInt32LE(first, 640 + 116);
  file.writeUInt32LE(bmp.length, 640 + 120);

  for (let p = 0, n = first; p < bmp.length; p += 512, n--) {
    bmp.copy(file, at(n), p, p + 512);
    fat(n, p + 512 >= bmp.length ? END : n - 1);
  }

  return data;
}

/** A DXF with the object split between digits, and an unrelated binary group before it. */
export function frameFile(data: Buffer): string {
  const d = createDrawing({ units: "in" });
  d.line([0, 0], [1, 0]);
  d.layout("A", { paper: "ARCH D" }, (page) => {
    page.viewport([1, 1], 10, 8, { center: [3, 4], ratio: 1 });
  });

  const lines = toDXF(d.build()).split(/\r?\n/);
  const entities = lines.indexOf("ENTITIES");
  const owner = lines[lines.findIndex((s, i) => i > entities && s.trim() === "330") + 1]!;
  const seed = lines.indexOf("$HANDSEED") + 2;
  const handle = lines[seed]!.trim();
  lines[seed] = (Number.parseInt(handle, 16) + 1).toString(16);

  const groups = data
    .toString("hex")
    .match(/.{1,253}/g)!
    .flatMap((s) => ["310", s]);

  lines.splice(
    entities + 1,
    0,
    "0",
    "OLE2FRAME",
    "5",
    handle,
    "330",
    owner,
    "100",
    "AcDbEntity",
    "8",
    "0",
    "92",
    "2",
    "310",
    "0011",
    "100",
    "AcDbOle2Frame",
    "70",
    "2",
    "90",
    String(data.length),
    ...groups,
    "1",
    "OLE",
  );

  return lines.join("\n");
}
