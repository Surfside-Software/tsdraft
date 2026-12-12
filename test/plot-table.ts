// Small synthetic pen tables. No installed or project file is a fixture.
import { deflateSync } from "node:zlib";
import { adler32 } from "../src/raster.ts";

export function packedTable(text: string): Uint8Array {
  const raw = Buffer.from(text);
  const data = deflateSync(raw);
  const file = Buffer.alloc(60 + data.length);
  file.write("PIAFILEVERSION_2.0,CTBVER1,compress\r\npmzlibcodec", 0);
  file.writeUInt32LE(adler32(data), 48);
  file.writeUInt32LE(raw.length, 52);
  file.writeUInt32LE(data.length, 56);
  data.copy(file, 60);

  return file;
}

export function screened(index: number, screen: number, color = -16777216, policy = 5): Uint8Array {
  return packedTable(
    [
      'description="Proof {',
      "aci_table_available=TRUE",
      "plot_style{",
      " " + (index - 1) + "{",
      '  name="Color_' + index,
      "  color=" + color,
      "  color_policy=" + policy,
      "  screen=" + screen,
      " }",
      "}",
      "",
    ].join("\n"),
  );
}
