/** Whether a DWG or a DXF record of this name is a dimension. */
export function isDimensionRecord(name: string): boolean {
  return name === "DIMENSION" || name === "LARGE_RADIAL_DIMENSION" || name === "ARC_DIMENSION";
}

/** Whether a record of this name has a picture, a block of its own, which goes with it. */
export function hasPicture(name: string): boolean {
  return name === "ACAD_TABLE" || isDimensionRecord(name);
}
