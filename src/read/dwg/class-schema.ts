// One entry of the class list, AcDb:Classes (ODA spec 10.2 with the text fields of 5.8).
import { f, R2004, type Field } from "./schema.ts";

export const CLASS_FIELDS: readonly Field[] = [
  f("classNumber", "BS"),
  f("proxyFlags", "BS"),
  f("appName", "TV"),
  f("cppName", "TV"),
  f("dxfName", "TV"),
  f("wasZombie", "B"),
  // 0x1F2 for a class of entities, 0x1F3 for a class of objects.
  f("itemClassId", "BS"),
  f("instanceCount", "BL", { from: R2004 }),
  f("dwgVersion", "BL", { from: R2004 }),
  f("maintenanceVersion", "BL", { from: R2004 }),
  f("unknown1", "BL", { from: R2004 }),
  f("unknown2", "BL", { from: R2004 }),
];

export const CLASSES_HEAD_FIELDS: readonly Field[] = [
  f("maxClassNumber", "BS", { from: R2004 }),
  f("zero1", "RC", { from: R2004 }),
  f("zero2", "RC", { from: R2004 }),
  f("trueBit", "B", { from: R2004 }),
];
