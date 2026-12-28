// Fields added to a DXF the core wrote, as the leading CAD app saves them: each MTEXT named gets an
// extension dictionary whose ACAD_FIELD dictionary's TEXT entry is a `_text` field, whose children
// are the text's fields, each with its code, its evaluation options and its value string.
import { isString } from "../src/guards.ts";

/** A field of a text: its code, its value string as saved, and its evaluation options. */
export interface FieldSpec {
  readonly code: string;
  readonly value: string;
  readonly evaluation: number;
  /** Fields of its own, which a field of a title block never has. */
  readonly children?: readonly FieldSpec[];
}

/** A text of fields: its template, with `%<\_FldIdx n>%` where the n-th field shows. */
export interface FieldTextSpec {
  readonly template: string;
  readonly parts: readonly FieldSpec[];
}

/** A field of its own, with no field within it. */
export const field = (code: string, value: string, evaluation = 63): FieldSpec => ({
  code,
  value,
  evaluation,
});

/** A text of one field, after `before`. */
export const one = (
  before: string,
  code: string,
  value: string,
  evaluation = 63,
): FieldTextSpec => ({
  template: `${before}%<\\_FldIdx 0>%`,
  parts: [field(code, value, evaluation)],
});

/** Splits a string into the groups a DXF holds it in: `first` for 250 characters, then `more`. */
function split(value: string, first: number, more: number): [number, string][] {
  const out: [number, string][] = [[first, value.slice(0, 250)]];

  for (let i = 250; i < value.length; i += 250) out.push([more, value.slice(i, i + 250)]);

  return out;
}

/**
 * The DXF `dxf`, the core's, with each MTEXT whose handle `texts` names shown by fields: by its
 * own, or by those of the text whose handle it gives, whose root it shares.
 */
export function withFields(
  dxf: string,
  texts: Readonly<Record<string, FieldTextSpec | string>>,
  start = 0xf0000,
): string {
  const lines = dxf.split(/\r?\n/);
  let next = start;
  const made = (): string => (next++).toString(16).toUpperCase();
  const roots = new Map<string, string>();
  const objects: [number, string | number][] = [];

  /** A field of the handle given, owned by `owner`, and its children. */
  const addField = (spec: FieldSpec, owner: string, handle: string): void => {
    const children = (spec.children ?? []).map(() => made());
    objects.push(
      [0, "FIELD"],
      [5, handle],
      [330, owner],
      [100, "AcDbField"],
      [1, spec.code.startsWith("\\AcDiesel") ? "AcDiesel" : "AcVar"],
      ...split(spec.code, 2, 3),
      [90, children.length],
      ...children.map((c): [number, string] => [360, c]),
      [97, 0],
      [91, spec.evaluation],
      [92, 0],
      [94, 59],
      [95, 2],
      [96, 0],
      [300, ""],
      [93, 0],
      [7, "ACFD_FIELD_VALUE"],
      [93, 4],
      [90, 4],
      [1, spec.value.slice(0, 250)],
      [94, 0],
      [300, ""],
      [302, spec.value.slice(0, 250)],
      [304, "ACVALUE_END"],
      ...split(spec.value, 301, 9),
      [98, spec.value.length],
    );
    (spec.children ?? []).forEach((c, k) => addField(c, handle, children[k]!));
  };

  /** The root of a text's fields, under the dictionaries of its MTEXT; the outer dictionary. */
  const rootOf = (mtext: string, spec: FieldTextSpec | string): string => {
    const dictionary = made();
    const fields = made();
    let root: string;

    if (isString(spec)) root = roots.get(spec)!;
    else {
      root = made();
      const children = spec.parts.map(() => made());
      objects.push(
        [0, "FIELD"],
        [5, root],
        [330, fields],
        [100, "AcDbField"],
        [1, "_text"],
        ...split(spec.template, 2, 3),
        [90, children.length],
        ...children.map((c): [number, string] => [360, c]),
        [97, 0],
        [91, 63],
        [92, 0],
        [94, 13],
        [95, 2],
        [96, 0],
        [300, ""],
        [93, 0],
        [7, "ACFD_FIELD_VALUE"],
        [93, 3],
        [90, 0],
        [94, 0],
        [300, ""],
        [302, ""],
        [304, "ACVALUE_END"],
        [301, ""],
        [98, 0],
      );
      spec.parts.forEach((p, k) => addField(p, root, children[k]!));
    }

    roots.set(mtext, root);
    objects.push(
      [0, "DICTIONARY"],
      [5, dictionary],
      [330, mtext],
      [100, "AcDbDictionary"],
      [280, 1],
      [281, 1],
      [3, "ACAD_FIELD"],
      [360, fields],
      [0, "DICTIONARY"],
      [5, fields],
      [330, dictionary],
      [100, "AcDbDictionary"],
      [280, 1],
      [281, 1],
      [3, "TEXT"],
      [360, root],
    );

    return dictionary;
  };

  const out: string[] = [];
  let objectsEnd = -1;
  let section = "";

  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i]!.trim();
    const value = lines[i + 1]!;

    if (code === "2" && lines[i - 1] === "SECTION") section = value;

    if (code === "0" && value === "ENDSEC" && section === "OBJECTS") objectsEnd = out.length;
    out.push(lines[i]!, value);

    if (
      code === "5" &&
      lines[i - 2]?.trim() === "0" &&
      lines[i - 1] === "MTEXT" &&
      value in texts
    ) {
      const dictionary = rootOf(value, texts[value]!);
      out.push("102", "{ACAD_XDICTIONARY", "360", dictionary, "102", "}");
    }
  }

  if (objectsEnd < 0) throw new Error("the DXF has no OBJECTS section");
  const written = objects.flatMap(([c, v]) => [String(c), String(v)]);
  out.splice(objectsEnd, 0, ...written);

  return `${out.join("\n")}\n`;
}

/** The handle of each MTEXT of a DXF the core wrote, by its value, in the order of the file. */
export function mtextHandles(dxf: string): Map<string, string> {
  const lines = dxf.split(/\r?\n/);
  const out = new Map<string, string>();

  for (let i = 0; i + 3 < lines.length; i += 2) {
    if (lines[i]!.trim() !== "0" || lines[i + 1] !== "MTEXT") continue;
    let handle = "";
    let text = "";

    for (let k = i + 2; k + 1 < lines.length && lines[k]!.trim() !== "0"; k += 2) {
      const c = lines[k]!.trim();

      if (c === "5") handle = lines[k + 1]!;

      if (c === "1" || c === "3") text += lines[k + 1]!;
    }

    out.set(text, handle);
  }

  return out;
}

/** The handles of a DXF's paragraphs in the file's order, one for each, whatever they say. */
export const mtextHandleList = (dxf: string): string[] =>
  [...dxf.matchAll(/\n\s*0\r?\nMTEXT\r?\n\s*5\r?\n([0-9A-F]+)\r?\n/g)].map((m) => m[1]!);
