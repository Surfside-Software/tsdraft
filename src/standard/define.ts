// `defineStandard`: a document checked against the table of its fields, merged with its parent,
// checked as a whole, with every default filled in, and hashed.
import { isObjectOrArray, isPlainRecord, isString } from "../guards.ts";
import type { Block, Drawing, Entity, TextStyle } from "../drawing.ts";
import { canonical, fromJSON } from "../json.ts";
import { layerAuditKey, layerKey } from "../layers.ts";
import { DrawingError, type Diagnostic } from "../lint.ts";
import { paperInfo } from "../papers.ts";
import { written } from "../format.ts";
import { idKey, isStandardLeaderStyle, layerTwinProblem, shown } from "../rules.ts";
import { PLAIN_OBJECT } from "../shape.ts";
import { sha256Text } from "../sha256.ts";
import { BUILT_IN_DOCUMENT, BUILT_IN_SPECIFIER } from "./default.ts";
import {
  SECTIONS,
  type Box,
  type Section,
  type Standard,
  type StandardDimensionStyle,
  type StandardDiscipline,
  type StandardLeaderStyle,
  type StandardLinetype,
  type StandardDocument,
  type StandardLayer,
  type StandardLink,
  type StandardOptions,
  type StandardPen,
  type StandardScale,
  type StandardSheetFormat,
  type StandardTextRole,
  type StandardTitleBlock,
} from "./document.ts";
import type { CheckDocument, NamesOf, ParentOf } from "./literal.ts";
import { adopted, MADE, readStandardsWith } from "./made.ts";
import { capitals, inheritedDefaultProblem, READS_A_NAME, referenceProblem } from "./rules.ts";
import {
  DOCUMENT,
  entriesObject,
  hashedJson,
  readDocument,
  same,
  withDefaults,
  type Fields,
  type MapNode,
  type Problem,
  type RecordNode,
  type StandardValue,
} from "./shape.ts";
import { PLAIN_TITLE_BLOCK_SPECIFIER, plainTitleBlock } from "./title-block.ts";

/**
 * Checks a standard's document, resolves it against its parent and returns the `Standard`.
 *
 * A literal mistake in the document is a compile error with the message of the runtime check:
 * a layer name the leading CAD app refuses, a color outside 1 to 255, a lineweight that app does
 * not have, a font not in `FONTS`, a paper not in `PAPERS`, and a discipline, pen, linetype, layer,
 * role, dimension style, title block or sheet format that the standard and its parent do not have.
 * The compiler compares names exactly; the runtime check folds case as that app does.
 *
 * @param document - The standard, as a TypeScript literal or as the value `JSON.parse` gives.
 * @param options - `files` gives what a string `extends`, `block` or `preview` names.
 * @returns The standard: plain, frozen data, every default filled in and each name a field holds
 *   spelled as its entry spells it, with its `hash` and the `chain` of its parents.
 * @throws A `DrawingError` whose diagnostics have the rule `standard`, and the path of each
 *   problem in the document as `item`, such as `layers["A-WALL"].pen`.
 */
export function defineStandard<
  const D extends StandardDocument & CheckDocument<D, ParentOf<D, F>>,
  const F extends Readonly<Record<string, unknown>> = {},
>(
  document: D,
  options?: StandardOptions<F>,
): Standard<NamesOf<D, ParentOf<D, F>>, D["id"], D["version"]> {
  const problems: Problem[] = [];
  const standard = resolve(document, options?.files ?? {}, problems);

  if (!standard || problems.length > 0) throw standardError(problems);

  // SAFETY: the standard holds the names of `document` and of its parent, and its id and
  // version, which are the type's.
  return standard as Standard<NamesOf<D, ParentOf<D, F>>, D["id"], D["version"]>;
}

function standardError(problems: readonly Problem[]): DrawingError {
  const diagnostics = problems.map(({ item, message }): Diagnostic => {
    const diagnostic: Diagnostic = { rule: "standard", severity: "error", message };

    return item ? { ...diagnostic, item } : diagnostic;
  });

  const count = problems.length === 1 ? "1 problem" : `${problems.length} problems`;

  const shownProblems = problems
    .slice(0, 10)
    .map(({ item, message }) => `- ${item ? `${item}: ` : ""}${message}`);

  const more = problems.length > 10 ? [`- and ${problems.length - 10} more`] : [];

  return new DrawingError(
    diagnostics,
    [`The standard has ${count}:`, ...shownProblems, ...more].join("\n"),
  );
}

/** `layerKey` of `Continuous`, the linetype every standard has. */
const CONTINUOUS = layerKey("Continuous");

/** The node of a section of the table, which is a map of its entries. */
function sectionNode(section: Section): MapNode {
  const node = DOCUMENT.fields[section]?.node;

  if (node?.kind !== "map") throw new Error(`The table's ${section} is not a map`);

  return node;
}

/** How the names of a section are compared: the leading CAD app's way for its names, and ids without case. */
const foldOf = (section: Section): ((name: string) => string) => sectionNode(section).fold!.key;

/** The fields of an entry of each section that name an entry of another, and that section. */
const REFERENCES = {
  disciplines: [],
  pens: [],
  linetypes: [],
  layers: [
    ["linetype", "linetypes"],
    ["pen", "pens"],
    ["discipline", "disciplines"],
  ],
  textRoles: [["discipline", "disciplines"]],
  scales: [["discipline", "disciplines"]],
  dimensionStyles: [
    ["role", "textRoles"],
    ["discipline", "disciplines"],
  ],
  leaderStyles: [
    ["role", "textRoles"],
    ["discipline", "disciplines"],
  ],
  titleBlocks: [["layer", "layers"]],
  sheetFormats: [
    ["titleBlock", "titleBlocks"],
    ["discipline", "disciplines"],
  ],
} as const satisfies { readonly [S in Section]: readonly (readonly [string, Section])[] };

/** The entry of a section of the table. */
function entryNode(section: Section): RecordNode {
  const node = sectionNode(section).value;

  if (node.kind !== "record") throw new Error(`An entry of the table's ${section} is not a record`);

  return node;
}

/** A copy of plain data, frozen through. */
function frozen<T>(value: T): T {
  if (Array.isArray(value)) {
    // SAFETY: a copy of an array of plain data, each item copied, has the array's type.
    return Object.freeze(value.map(frozen)) as T;
  }

  if (!isObjectOrArray(value)) return value;

  // SAFETY: a copy of a plain object, each field copied, has the object's type.
  return Object.freeze(
    entriesObject(Object.entries(value).map(([key, item]) => [key, frozen(item)])),
  ) as T;
}

let plain: Drawing | undefined;

/** The plain title block's drawing, made once. The builder has checked each of its calls. */
const plainDrawing = (): Drawing => (plain ??= remember(frozen(plainTitleBlock())));

/**
 * The built-in standard's hash. `resolve` works it out with every check, which would cost each
 * load of the library several milliseconds, so the built-in standard is made from the table's
 * defaults alone, and test/standard.test.ts resolves its document and holds the two to one
 * standard. A change to what it states needs a new version, which the CHANGELOG gives, and then
 * this hash.
 */
const BUILT_IN_HASH = "b797794ab9138e045620cc25078a99017b81ad5369bba21f46d1d37fc476759f";

let builtIn: Standard | undefined;

/** The built-in standard, made once. */
function builtInStandard(): Standard {
  if (builtIn) return builtIn;

  // SAFETY: the built-in document passes `readDocument`, as test/standard.test.ts holds, so with
  // its defaults it has its id, its version and each section.
  const { id, version, ...rest } = withDefaults(DOCUMENT, BUILT_IN_DOCUMENT, plainDrawing, "") as {
    readonly id: string;
    readonly version: string;
  } & Record<Section, Fields>;

  const sections = SECTIONS.map((section) => {
    const entries = rest[section];
    const names = Object.keys(entries).sort((a, b) => (layerKey(a) < layerKey(b) ? -1 : 1));

    return [section, Object.freeze(entriesObject(names.map((name) => [name, entries[name]])))];
  });

  // SAFETY: the sections hold the built-in document's entries with their defaults, which are a
  // standard's, as test/standard.test.ts holds.
  builtIn = Object.freeze({
    id,
    version,
    title: id,
    ...rest,
    ...Object.fromEntries(sections),
    hash: BUILT_IN_HASH,
    chain: Object.freeze([]),
  }) as Standard;
  MADE.add(builtIn);

  return builtIn;
}

/** The canonical JSON of each title block's drawing, which is frozen, worked out once. */
const drawingJson = new WeakMap<WeakKey, string | undefined>();

const writtenDrawing = (value: WeakKey): string | undefined => {
  if (!drawingJson.has(value)) return undefined;
  let json = drawingJson.get(value);

  if (json === undefined) drawingJson.set(value, (json = canonical(value, "A drawing")));

  return json;
};

const remember = (drawing: Drawing): Drawing => {
  drawingJson.set(drawing, undefined);

  return drawing;
};

/**
 * Resolves a document, adding each problem to `problems`, or returns undefined when it cannot
 * get as far as a standard.
 */
function resolve<F extends Readonly<Record<string, unknown>>>(
  document: unknown,
  files: F,
  problems: Problem[],
): Standard | undefined {
  if (!readDocument(document, problems)) return undefined;
  // SAFETY: `readDocument` has read each field of the document against the table, which holds
  // the fields of StandardDocument.
  const doc = document as StandardDocument;
  const add = (item: string, message: string) => problems.push({ item, message });

  let parent: Standard | undefined;

  if (doc.extends !== undefined) {
    parent = parentOf(doc.extends, files, add);

    if (!parent) return undefined;

    const loop = [parent, ...parent.chain].find(
      (link) => link.id === doc.id && link.version === doc.version,
    );

    if (loop) {
      add("extends", `The standard ${shown(doc.id)} version ${shown(doc.version)} extends itself`);

      return undefined;
    }
  }

  const fallback = <K extends keyof Standard & keyof StandardDocument>(field: K): Standard[K] =>
    // SAFETY: `readDocument` has read the document's field against the table, and the table's
    // default for the field is of the field's type in Standard.
    (doc[field] ?? parent?.[field] ?? DOCUMENT.fields[field]!.default) as Standard[K];

  // A child keeps its parent's units, so the rest is checked in those.
  const paperUnits = parent ? parent.paperUnits : fallback("paperUnits");

  if (parent && doc.paperUnits !== undefined && doc.paperUnits !== parent.paperUnits) {
    add("paperUnits", `A standard keeps its parent's paperUnits, ${shown(parent.paperUnits)}`);
  }

  // A title block's drawing, from the document or from what a string names.
  const drawingOf = (value: unknown, path: string): Drawing | undefined => {
    let given: unknown = value;

    if (isString(value)) {
      if (value === PLAIN_TITLE_BLOCK_SPECIFIER) return plainDrawing();

      if (!Object.hasOwn(files, value)) {
        add(
          path,
          `${shown(value)} is not in options.files. The library reads no file: pass the value JSON.parse gives for it as files[${shown(value)}]`,
        );

        return undefined;
      }

      given = files[value];
    }

    try {
      return remember(frozen(fromJSON(given)));
    } catch (thrown) {
      if (!(thrown instanceof DrawingError)) throw thrown;

      for (const d of thrown.diagnostics) add(d.item ? `${path}.${d.item}` : path, d.message);

      return undefined;
    }
  };

  // Each section: the parent's entries, then the document's, by name as the leading CAD app compares names.
  // SAFETY: the loop sets each section.
  const merged = {} as Record<
    Section,
    Map<string, readonly [name: string, entry: StandardValue | undefined]>
  >;

  for (const section of SECTIONS) {
    const fold = foldOf(section);
    const entries = new Map<string, readonly [string, StandardValue | undefined]>();

    for (const [name, entry] of Object.entries(parent?.[section] ?? {})) {
      entries.set(fold(name), [name, entry]);
    }

    // `readDocument` has refused two names of one fold in the document.
    for (const [name, entry] of Object.entries(doc[section] ?? {})) {
      const key = fold(name);
      const path = `${section}[${JSON.stringify(name)}]`;
      const inherited = entries.get(key);

      if (entry === null) {
        if (inherited) entries.delete(key);
        else {
          add(
            path,
            `null removes the parent's entry of this name, and ${parent ? `the parent has no ${REFERENCE_WORDS[section]} of this name` : "the standard extends nothing"}`,
          );
        }

        continue;
      }

      entries.set(key, [
        inherited ? inherited[0] : name,
        withDefaults(entryNode(section), entry, drawingOf, path),
      ]);
    }

    merged[section] = entries;
  }

  // SAFETY: each entry of a section has passed `readDocument` against the section's entry, and has
  // its defaults, or is the parent's, so it is of the entry type T of the section.
  const lookup = <T>(section: Section, name: string): T | undefined =>
    merged[section].get(foldOf(section)(name))?.[1] as T | undefined;

  /** The name of the entry of `section` that `name` names, as the standard spells it. */
  const spelling = (section: Section, name: string): string | undefined =>
    section === "linetypes" && layerKey(name) === CONTINUOUS
      ? "Continuous"
      : merged[section].get(foldOf(section)(name))?.[0];

  /** The parent's entries, which the standard holds as they are unless the document wrote them. */
  const kept = new Set<object>(
    SECTIONS.flatMap((section) => Object.values(parent?.[section] ?? {})),
  );

  const refer = (
    section: Section,
    name: StandardValue | undefined,
    path: string,
    owner?: Section,
  ): void => {
    if (isString(name) && spelling(section, name) === undefined) {
      add(path, referenceProblem(section, name, owner));
    }
  };

  /** The rule of each field of an entry of `section` that names another entry. */
  const references = <E extends object>(
    section: Section,
    entry: E,
    path: string,
    inherited = kept.has(entry),
  ): void => {
    for (const [field, target] of REFERENCES[section]) {
      // SAFETY: an entry is plain data of the standard, by its fields.
      const name = (entry as Fields)[field];
      refer(target, name, `${path}.${field}`, inherited ? section : undefined);
    }
  };

  const sheetFiles = fallback("sheetFiles");
  const minTextHeight = fallback("minTextHeight");
  const issueSize = fallback("issueSize");
  const fontFiles = fallback("fontFiles");
  const defaultSheetFormat = doc.defaultSheetFormat ?? parent?.defaultSheetFormat;
  const defaultDimensionStyle = doc.defaultDimensionStyle ?? parent?.defaultDimensionStyle;
  const defaultLeaderStyle = doc.defaultLeaderStyle ?? parent?.defaultLeaderStyle;

  for (const [field, section, name] of [
    ["defaultSheetFormat", "sheetFormats", defaultSheetFormat],
    ["defaultDimensionStyle", "dimensionStyles", defaultDimensionStyle],
    ["defaultLeaderStyle", "leaderStyles", defaultLeaderStyle],
  ] as const) {
    if (name === undefined || spelling(section, name) !== undefined) continue;
    add(
      field,
      doc[field] === undefined
        ? inheritedDefaultProblem(field, section, name)
        : referenceProblem(section, name),
    );
  }

  // Two names that AUDIT takes for one, which the merge, folding case as the leading CAD app does, keeps apart.
  for (const section of ["layers", "linetypes"] as const) {
    const seen = new Map<string, string>();

    for (const [name] of merged[section].values()) {
      const key = layerAuditKey(name);
      const other = seen.get(key);

      const problem =
        other === undefined
          ? undefined
          : layerTwinProblem(name, other, section === "layers" ? "layer" : "linetype");

      if (problem) add(`${section}[${JSON.stringify(name)}]`, problem);
      else seen.set(key, name);
    }
  }

  /**
   * Each entry of a section with its name and its path in the document. Every name has passed
   * its rule here, and no rule lets a name hold a character that JSON escapes, so a path quotes
   * it as it is.
   */
  const each = <T>(section: Section) =>
    [...merged[section].values()].map(
      // SAFETY: as for `lookup`, an entry of a section is of its entry type T.
      ([name, entry]) => [name, entry as T, `${section}["${name}"]`] as const,
    );

  /**
   * The rules of `byDiscipline` on an entry of `section`: each key a discipline, and each
   * discipline's fields as the entry's, through `check`.
   */
  const byDiscipline = <T extends object>(
    section: Section,
    entry: { readonly discipline?: string; readonly byDiscipline?: Record<string, T> },
    path: string,
    check: (fields: T, path: string) => void = () => {},
  ): void => {
    if (entry.byDiscipline === undefined) return;
    const where = `${path}.byDiscipline`;

    if (sheetFiles === "one-drawing") add(where, BY_DISCIPLINE_ONE_DRAWING);

    if (entry.discipline !== undefined) add(where, BY_DISCIPLINE_OF_ONE);
    const inherited = kept.has(entry);

    for (const [discipline, fields] of Object.entries(entry.byDiscipline)) {
      const at = `${where}[${JSON.stringify(discipline)}]`;
      refer("disciplines", discipline, at, inherited ? section : undefined);
      references(section, fields, at, inherited);
      check(fields, at);
    }
  };

  for (const [, layer, path] of each<StandardLayer>("layers")) {
    references("layers", layer, path);
    byDiscipline("layers", layer, path);
  }

  const roleHeight = (role: Partial<StandardTextRole>, path: string): void => {
    const minimum = role.minTextHeight ?? minTextHeight;

    if (role.height !== undefined && written(role.height) < written(minimum)) {
      const owner = role.minTextHeight === undefined ? "standard" : "role";
      add(
        `${path}.height`,
        `A text role's height, ${role.height}, is below the ${owner}'s minTextHeight, ${minimum}`,
      );
    }
  };

  for (const [, role, path] of each<StandardTextRole>("textRoles")) {
    roleHeight(role, path);
    references("textRoles", role, path);
    byDiscipline("textRoles", role, path, (fields, at) => {
      if (fields.height !== undefined || fields.minTextHeight !== undefined)
        roleHeight({ ...role, ...fields }, at);
    });
  }

  for (const [, scale, path] of each<object>("scales")) references("scales", scale, path);

  // A dimension style's name in the leading CAD app is its id in capitals on a layout, and with a
  // scale's id after it in model space. No two of those names may be one to that app. A leader
  // style uses its firm's name in place of the id when it has one.
  const dimensionStyles = each<StandardDimensionStyle>("dimensionStyles");
  const scaleIds = [...merged.scales.values()].map(([name]) => name);

  const styleName = ([style, scale]: StyleName): string =>
    `the dimension style ${shown(dimensionStyles[style]![0])}${scale < 0 ? "" : ` at the scale ${shown(scaleIds[scale])}`}`;

  // A style's own name at a place, by its index among the scales, or -1 on a layout.
  const scaleAt = new Map(scaleIds.map((id, i) => [idKey(id), i]));

  const ownNames = dimensionStyles.map(([, style]) => {
    const own = new Map<number, string>();

    if (style.layoutName !== undefined) own.set(-1, style.layoutName);

    for (const [scale, name] of Object.entries(style.scaleNames ?? {})) {
      const at = scaleAt.get(idKey(scale));

      if (at !== undefined) own.set(at, name);
    }

    return own;
  });

  const named = ([style, scale]: StyleName): boolean => ownNames[style]!.has(scale);

  const shared = sharedStyleNames(
    dimensionStyles.map(([id]) => capitals(id)),
    scaleIds,
    named,
  );

  dimensionStyles.forEach(([, style, path], i) => {
    references("dimensionStyles", style, path);
    byDiscipline("dimensionStyles", style, path);

    for (const scale of Object.keys(style.scaleNames ?? {})) {
      refer("scales", scale, `${path}.scaleNames[${JSON.stringify(scale)}]`);
    }

    for (const [name, other] of shared.get(i) ?? []) {
      add(
        path,
        `${capital(styleName(name))} and ${styleName(other)} have names that the leading CAD app takes for one dimension style. Rename the style or the scale`,
      );
    }
  });
  // Each name a style is given, against the names given before it and every name an id gives.
  const styleKeys = new Map(dimensionStyles.map(([id], i) => [layerAuditKey(capitals(id)), i]));
  const scaleKeys = new Map(scaleIds.map((id, i) => [layerAuditKey(id), i]));
  const given = new Map<string, StyleName>();
  ownNames.forEach((own, i) => {
    for (const [scale, name] of own) {
      const where: StyleName = [i, scale];
      const key = layerAuditKey(name);
      let other = given.get(key);
      const style = styleKeys.get(key);

      if (other === undefined && style !== undefined && !named([style, -1])) other = [style, -1];

      for (
        let at = key.indexOf("-");
        other === undefined && at >= 0;
        at = key.indexOf("-", at + 1)
      ) {
        const [head, tail] = [styleKeys.get(key.slice(0, at)), scaleKeys.get(key.slice(at + 1))];

        if (head !== undefined && tail !== undefined && !named([head, tail])) other = [head, tail];
      }

      if (other === undefined) given.set(key, where);
      else {
        const path = dimensionStyles[i]![2];
        add(
          scale < 0
            ? `${path}.layoutName`
            : `${path}.scaleNames[${JSON.stringify(Object.keys(dimensionStyles[i]![1].scaleNames!).find((id) => idKey(id) === idKey(scaleIds[scale]!))!)}]`,
          `${capital(styleName(where))} and ${styleName(other)} have names that the leading CAD app takes for one dimension style, ${shown(name)}. Give one another name`,
        );
      }
    }
  });
  const leaders = each<StandardLeaderStyle>("leaderStyles");

  for (const [, style, path] of leaders) {
    references("leaderStyles", style, path);
    byDiscipline("leaderStyles", style, path);
  }

  // Only an edit can use Standard, and then it uses the file's one style at every scale.
  const leaderStyles = leaders.filter(
    ([, style]) => style.styleName === undefined || !isStandardLeaderStyle(style.styleName),
  );

  const leaderStyleName = ([style, scale]: StyleName): string =>
    `the leader style ${shown(leaderStyles[style]![0])}${scale < 0 ? "" : ` at the scale ${shown(scaleIds[scale])}`}`;

  const sharedLeaderNames = sharedStyleNames(
    leaderStyles.map(([id, style]) => style.styleName ?? capitals(id)),
    scaleIds,
    () => false,
  );

  leaderStyles.forEach(([, , path], i) => {
    for (const [name, other] of sharedLeaderNames.get(i) ?? []) {
      add(
        path,
        `${capital(leaderStyleName(name))} and ${leaderStyleName(other)} have names that the leading CAD app takes for one leader style. Use a different styleName for one of them`,
      );
    }
  });

  const papers = (paper: string, path: string) => {
    const info = paperInfo(paper);

    if (info && info.units !== paperUnits) {
      add(
        path,
        `The paper ${shown(paper)} is in ${shown(info.units)}, and the standard's paperUnits are ${shown(paperUnits)}`,
      );
    }

    return info;
  };

  // A role's text style has its styleName, or else its id in capitals, as the builder names it.
  const roleStyles = new Map(
    each<StandardTextRole>("textRoles").map(
      ([id, role]) => [layerAuditKey(role.styleName ?? capitals(id)), id] as const,
    ),
  );

  const blocks = new Map<string, { name: string; json: string; owner: string }>();
  const textStyles = new Map<string, { name: string; json: string; owner: string }>();
  const xrefs = new Map<string, { name: string; path: string; owner: string }>();

  for (const [id, block, path] of each<StandardTitleBlock>("titleBlocks")) {
    const info = papers(block.paper, `${path}.paper`);
    references("titleBlocks", block, path);

    if (!block.block && !block.xref) add(path, TITLE_BLOCK_FORM);

    if (block.block && block.blockName === undefined) add(`${path}.blockName`, BLOCK_NAME_MISSING);

    if (!block.block && block.blockName !== undefined) add(`${path}.blockName`, BLOCK_NAME_ALONE);

    if (block.preview && !block.xref) add(`${path}.preview`, PREVIEW_ALONE);

    if (info) {
      boxIn(
        block.drawingArea,
        [0, 0, info.width, info.height],
        "the paper",
        `${path}.drawingArea`,
        add,
      );
    }

    if (block.box) boxIn(block.box, block.drawingArea, "the drawing area", `${path}.box`, add);

    const drawn =
      block.block && block.blockName !== undefined
        ? titleBlockDrawing(block.block, block.blockName, `${path}.block`, paperUnits, lookup, add)
        : undefined;

    for (const [tag, field] of Object.entries(block.fields)) {
      const at = `${path}.fields[${JSON.stringify(tag)}]`;

      if (field.box && info) {
        boxIn(field.box, [0, 0, info.width, info.height], "the paper", `${at}.box`, add);
      }

      if (field.source !== "attribute" && !block.xref)
        add(`${at}.source`, filledByCad(field.source));

      if (
        (field.source === "fileName" || field.source === "layoutName") &&
        sheetFiles === "one-drawing"
      ) {
        add(`${at}.source`, READS_A_NAME);
      }

      if (field.source === "attribute") {
        if (!block.block) add(at, ATTRIBUTE_WITHOUT_BLOCK);
        else if (drawn && !drawn.block.attributes?.some((a) => a.tag === tag)) {
          add(
            at,
            `The block ${shown(drawn.block.name)} has no attribute with the tag ${shown(tag)}, which a field whose source is "attribute" is written in`,
          );
        }
      }
    }

    if (block.preview && block.preview.units !== paperUnits) {
      add(`${path}.preview`, unitsProblem(block.preview.units, paperUnits));
    }

    if (drawn) {
      const owned = (
        kind: "block" | "text style",
        found: Map<string, { name: string; json: string; owner: string }>,
        name: string,
        json: string,
      ): void => {
        const key = layerAuditKey(name);
        const other = found.get(key);

        if (other === undefined) found.set(key, { name, json, owner: id });
        else if (other.json !== json) {
          add(
            `${path}.block`,
            `The title blocks ${shown(other.owner)} and ${shown(id)} both hold a ${kind} ${shown(name)}, with different definitions. A drawing holds one ${kind} of a name: give one of them another name`,
          );
        }
      };

      for (const b of drawn.blocks) owned("block", blocks, b.name, canonical(b));

      for (const style of drawn.textStyles) {
        owned("text style", textStyles, style.name, canonical(style));
        const role = roleStyles.get(layerAuditKey(style.name));

        if (role !== undefined) {
          add(
            `${path}.block`,
            `The title block's text style ${shown(style.name)} has the name of the text style of the role ${shown(role)}. Give one of them another name`,
          );
        }
      }
    }

    if (block.xref) {
      const key = layerAuditKey(block.xref.name);
      const other = xrefs.get(key);

      if (other === undefined) xrefs.set(key, { ...block.xref, owner: id });
      else if (other.path !== block.xref.path) {
        add(
          `${path}.xref.path`,
          `The title blocks ${shown(other.owner)} and ${shown(id)} both have an xref ${shown(block.xref.name)}, at different paths. A drawing holds one xref of a name: give one of them another name`,
        );
      }
    }
  }

  for (const [key, xref] of xrefs) {
    const block = blocks.get(key);

    if (block) {
      add(
        `titleBlocks[${JSON.stringify(xref.owner)}].xref.name`,
        `The xref ${shown(xref.name)} has the name of the block ${shown(block.name)} of the title block ${shown(block.owner)}. An xref is a block to the leading CAD app: give one of them another name`,
      );
    }
  }

  for (const [, format, path] of each<StandardSheetFormat>("sheetFormats")) {
    papers(format.paper, `${path}.paper`);
    references("sheetFormats", format, path);
    const block = lookup<StandardTitleBlock>("titleBlocks", format.titleBlock);

    if (!block) continue;

    if (paperInfo(block.paper) !== paperInfo(format.paper)) {
      add(
        `${path}.paper`,
        `The sheet format's paper, ${shown(format.paper)}, is not its title block's, ${shown(block.paper)}`,
      );
    }

    for (const [zone, box] of Object.entries(format.zones)) {
      boxIn(
        box,
        block.drawingArea,
        "the title block's drawing area",
        `${path}.zones[${JSON.stringify(zone)}]`,
        add,
      );
    }
  }

  if (problems.length > 0) return undefined;

  /**
   * `entry` with each field that names another entry, and each key of its `byDiscipline` and its
   * `scaleNames`, spelled as that entry is, so that neither the standard nor its hash depends on
   * how a name was written.
   */
  const respelled = (section: Section, entry: Fields): Fields => {
    let out: Record<string, StandardValue | undefined> | undefined;

    for (const [field, target] of REFERENCES[section]) {
      const name = entry[field];

      if (!isString(name)) continue;
      const spelled = spelling(target, name)!;

      if (spelled !== name) (out ??= { ...entry })[field] = spelled;
    }

    // SAFETY: `readDocument` has read scaleNames as a map of names by the ids of scales.
    const scaleNames = entry.scaleNames as { readonly [scale: string]: string } | undefined;

    if (scaleNames) {
      const scales = Object.keys(scaleNames);
      const spelled = scales.map((scale) => spelling("scales", scale)!);

      if (spelled.some((scale, i) => scale !== scales[i])) {
        (out ??= { ...entry }).scaleNames = Object.freeze(
          entriesObject(scales.map((scale, i) => [spelled[i]!, scaleNames[scale]!] as const)),
        );
      }
    }

    // SAFETY: `readDocument` has read byDiscipline as a map of the section's entry's fields.
    const by = entry.byDiscipline as { readonly [discipline: string]: Fields } | undefined;

    if (by) {
      let changed = false;

      const disciplines = Object.entries(by).map(([discipline, fields]) => {
        const name = spelling("disciplines", discipline)!;
        const own = respelled(section, fields);
        changed ||= name !== discipline || own !== fields;

        return [name, own] as const;
      });

      if (changed) (out ??= { ...entry }).byDiscipline = Object.freeze(entriesObject(disciplines));
    }

    return out ? Object.freeze(out) : entry;
  };

  /** The entries of a section, respelled and in order, each of the section's entry type T. */
  const entriesOf = <T>(section: Section): { readonly [name: string]: T } => {
    // An entry's key is `layerKey` of its name, or for an id its letters in lower case,
    // which is the same.
    const entries = merged[section];

    const sorted = [...entries.keys()].sort().map((key) => {
      const [name, entry] = entries.get(key)!;
      // SAFETY: an entry of a section is a plain object.
      const own = respelled(section, entry as Fields);

      // SAFETY: as for `each`, an entry of a section is of its entry type T, which respelling a
      // name keeps.
      return [name, own as T] as const;
    });

    return Object.freeze(entriesObject(sorted));
  };

  // Each name the defaults give has passed its rule above, so it has a spelling.
  const defaults: Defaults = {};

  if (defaultSheetFormat !== undefined) {
    defaults.defaultSheetFormat = spelling("sheetFormats", defaultSheetFormat)!;
  }

  if (defaultDimensionStyle !== undefined) {
    defaults.defaultDimensionStyle = spelling("dimensionStyles", defaultDimensionStyle)!;
  }

  if (defaultLeaderStyle !== undefined) {
    defaults.defaultLeaderStyle = spelling("leaderStyles", defaultLeaderStyle)!;
  }

  const body = {
    id: doc.id,
    version: doc.version,
    title: doc.title ?? doc.id,
    paperUnits,
    minTextHeight,
    ...(issueSize !== undefined && { issueSize }),
    ...(fontFiles !== undefined && { fontFiles: Object.freeze([...fontFiles]) }),
    linetypeScale: fallback("linetypeScale"),
    plotStyle: fallback("plotStyle"),
    sheetFiles,
    ...defaults,
    disciplines: entriesOf<StandardDiscipline>("disciplines"),
    pens: entriesOf<StandardPen>("pens"),
    linetypes: entriesOf<StandardLinetype>("linetypes"),
    layers: entriesOf<StandardLayer>("layers"),
    textRoles: entriesOf<StandardTextRole>("textRoles"),
    scales: entriesOf<StandardScale>("scales"),
    dimensionStyles: entriesOf<StandardDimensionStyle>("dimensionStyles"),
    leaderStyles: entriesOf<StandardLeaderStyle>("leaderStyles"),
    titleBlocks: entriesOf<StandardTitleBlock>("titleBlocks"),
    sheetFormats: entriesOf<StandardSheetFormat>("sheetFormats"),
  };

  const chain = parent
    ? [{ id: parent.id, version: parent.version, hash: parent.hash }, ...parent.chain]
    : [];

  // Each entry is frozen already, and a parent's entries are the parent's own.
  const standard: Standard = Object.freeze({
    ...body,
    hash: sha256Text(hashedJson(body, writtenDrawing)),
    chain: frozen(chain),
  });

  MADE.add(standard);

  return standard;
}

/** The default entries a standard names. */
interface Defaults {
  defaultSheetFormat?: string;
  defaultDimensionStyle?: string;
  defaultLeaderStyle?: string;
}

/** The parent a document's `extends` names, or undefined after adding the problem. */
function parentOf<F extends Readonly<Record<string, unknown>>>(
  value: string | Standard,
  files: F,
  add: (item: string, message: string) => void,
): Standard | undefined {
  let given: unknown = value;

  if (isString(value)) {
    if (value === BUILT_IN_SPECIFIER) return builtInStandard();

    if (!Object.hasOwn(files, value)) {
      add(
        "extends",
        `${shown(value)} is not in options.files. The library reads no file: pass the standard it names as files[${shown(value)}]`,
      );

      return undefined;
    }

    given = files[value];
  }

  const standard = adopted(given);

  if (!standard) {
    add(
      "extends",
      "The parent is not a standard: give extends a Standard that defineStandard made, unchanged, or a string that options.files gives one for",
    );
  }

  return standard;
}

/**
 * A standard from another copy of tsdraft, as data: read again as a document with no `extends`,
 * and undefined unless its hash is its content's. Each problem that makes it none is added to
 * `problems`, with its path in the standard.
 */
function readAgain(given: unknown, problems: Problem[]): Standard | undefined {
  if (!isPlainRecord(given)) {
    problems.push({ item: "", message: `A standard ${PLAIN_OBJECT}` });

    return undefined;
  }

  const { hash, chain, ...rest } = given;
  const before = problems.length;

  if (!isString(hash)) problems.push({ item: "hash", message: NO_HASH });
  const links = isLinks(chain) ? chain : undefined;

  if (!links) problems.push({ item: "chain", message: CHAIN });

  if (rest.extends !== undefined) problems.push({ item: "extends", message: RESOLVED_EXTENDS });

  if (problems.length > before || !links) return undefined;
  const again = resolve(rest, {}, problems);

  if (!again) return undefined;

  if (again.hash !== hash) {
    problems.push({ item: "hash", message: hashProblem(again.hash) });

    return undefined;
  }

  // Its entries are `again`'s, whose drawings' JSON is known.
  const standard = Object.freeze({
    ...again,
    chain: frozen(links.map(({ id, version, hash }) => ({ id, version, hash }))),
  });

  MADE.add(standard);

  return standard;
}

/** True for a list of links of a chain, each with its id, version and hash. */
function isLinks(value: unknown): value is readonly StandardLink[] {
  if (!Array.isArray(value)) return false;

  // An empty slot is no link. `every` would skip it, and read a list of empty slots to its end.
  for (let i = 0; i < value.length; i++) {
    const link: unknown = value[i];

    if (
      !isPlainRecord(link) ||
      !isString(link.id) ||
      !isString(link.version) ||
      !isString(link.hash)
    ) {
      return false;
    }
  }

  return true;
}

readStandardsWith(readAgain);

/** The closure of a title block's block: what a drawing that inserts it has to hold. */
interface Drawn {
  readonly block: Block;
  readonly blocks: readonly Block[];
  readonly textStyles: readonly TextStyle[];
}

/**
 * Checks the drawing of a title block's block against the standard, and returns its block with
 * every block it inserts and every text style they use, or undefined when it has no such block.
 */
function titleBlockDrawing(
  drawing: Drawing,
  blockName: string,
  path: string,
  paperUnits: string,
  lookup: <T>(section: Section, name: string) => T | undefined,
  add: (item: string, message: string) => void,
): Drawn | undefined {
  if (drawing.units !== paperUnits) add(path, unitsProblem(drawing.units, paperUnits));
  const byName = new Map((drawing.blocks ?? []).map((b) => [layerKey(b.name), b]));
  const start = byName.get(layerKey(blockName));

  if (!start) {
    add(path, `The title block's drawing has no block ${shown(blockName)}, which blockName names`);

    return undefined;
  }

  for (const [field, what] of [
    ["dimensionStyles", "a dimension style"],
    ["leaderStyles", "a leader style"],
    ["layouts", "a layout"],
    ["xrefs", "an xref"],
  ] as const) {
    if ((drawing[field]?.length ?? 0) > 0) add(path, `A title block's drawing cannot hold ${what}`);
  }

  const everything = [drawing.entities, ...(drawing.blocks ?? []).map((b) => b.entities)];

  if (everything.some((entities) => entities.some((e) => e.kind.endsWith("-dimension")))) {
    add(path, "A title block's drawing cannot hold a dimension");
  }

  if (everything.some((entities) => entities.some((e) => e.kind === "leader"))) {
    add(path, "A title block's drawing cannot hold a leader");
  }

  for (const linetype of drawing.linetypes ?? []) {
    const own = lookup<{ description: string; pattern: readonly number[] }>(
      "linetypes",
      linetype.name,
    );

    if (!own) {
      add(
        path,
        `The title block's drawing defines the linetype ${shown(linetype.name)}, which the standard does not have`,
      );
    } else if (
      !same({ ...own }, { description: linetype.description, pattern: linetype.pattern })
    ) {
      add(
        path,
        `The title block's drawing defines the linetype ${shown(linetype.name)} otherwise than the standard does`,
      );
    } else if (linetype.marks?.length) {
      add(
        path,
        `The title block's linetype ${shown(linetype.name)} draws text or shapes. A standard's linetypes cannot have marks`,
      );
    }
  }

  const blocks = [start];
  const styleNames = new Set<string>();

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i]!;

    const layers = [
      ...block.entities.map((e: Entity) => e.layer),
      ...(block.attributes ?? []).map((a) => a.layer),
    ];

    for (const layer of new Set(layers)) {
      if (layer !== "0" && lookup("layers", layer) === undefined) {
        add(
          path,
          `The block ${shown(block.name)} draws on the layer ${shown(layer)}, which is not a layer of the standard. A title block draws on layer 0 or on layers of the standard`,
        );
      }
    }

    for (const e of block.entities) {
      if ((e.kind === "text" || e.kind === "paragraph") && e.style !== undefined) {
        styleNames.add(layerKey(e.style));
      }

      if (e.kind !== "insert") continue;
      const inserted = byName.get(layerKey(e.block));

      if (inserted && !blocks.includes(inserted)) blocks.push(inserted);
    }

    for (const a of block.attributes ?? [])
      if (a.style !== undefined) styleNames.add(layerKey(a.style));
  }

  const textStyles = (drawing.textStyles ?? []).filter((s) => styleNames.has(layerKey(s.name)));

  return { block: start, blocks, textStyles };
}

/** Adds a problem when `box` is not a box, or reaches past `outer`, which is `what`. */
function boxIn(
  box: Box,
  outer: Box,
  what: string,
  path: string,
  add: (item: string, message: string) => void,
): void {
  const [left, bottom, right, top] = [
    written(box[0]),
    written(box[1]),
    written(box[2]),
    written(box[3]),
  ];

  if (!(left < right && bottom < top)) {
    add(
      path,
      "A box is [left, bottom, right, top], with left less than right and bottom less than top",
    );

    return;
  }

  const [l, b, r, t] = [written(outer[0]), written(outer[1]), written(outer[2]), written(outer[3])];

  if (left < l || bottom < b || right > r || top > t) {
    add(path, `The box reaches past ${what}, [${outer.join(", ")}]`);
  }
}

const capital = (what: string): string => what.charAt(0).toUpperCase() + what.slice(1);

/**
 * A dimension style's or a leader style's name in the leading CAD app: its style's index, and its
 * scale's, or -1 on a layout.
 */
type StyleName = readonly [style: number, scale: number];

/**
 * Each name of a style that AUDIT takes for one met before it, when the styles are met
 * in order and each style's name on a layout before its names at the scales in order: by its
 * style's index, the name and the earlier one. A place `renamed` gives another name has none here.
 *
 * Check duplicate base names once. Among distinct names a layout name can be another style's
 * name with a scale after it. Two scaled names can agree when a suffix of one style, with a
 * hyphen, is a prefix of the other's scale. Split at hyphens to avoid trying every style at
 * every scale.
 */
function sharedStyleNames(
  styles: readonly string[],
  scales: readonly string[],
  renamed: (name: StyleName) => boolean,
): ReadonlyMap<number, readonly (readonly [name: StyleName, earlier: StyleName])[]> {
  const layoutKeys = styles.map(layerAuditKey);
  // A soft hyphen at the end of a name counts there but not before a scale's hyphen.
  const styleKeys = styles.map((name) => layerAuditKey(`${name}-`).slice(0, -1));
  const scaleKeys = scales.map((id) => layerAuditKey(id));
  const layoutAt = new Map<string, number>();
  const styleAt = new Map<string, number>();
  const scaleAt = new Map(scaleKeys.map((key, i) => [key, i]));

  const splits = function* (key: string): Generator<readonly [string, string]> {
    for (let at = key.indexOf("-"); at >= 0; at = key.indexOf("-", at + 1)) {
      yield [key.slice(0, at), key.slice(at + 1)];
    }
  };

  const names: StyleName[] = [];
  layoutKeys.forEach((key, i) => {
    const earlier = layoutAt.get(key);

    if (earlier === undefined) layoutAt.set(key, i);
    else names.push([earlier, -1], [i, -1]);
  });
  styleKeys.forEach((key, i) => {
    const earlier = styleAt.get(key);

    if (earlier === undefined) styleAt.set(key, i);
    else if (scales.length > 0 && layoutKeys[i] !== layoutKeys[earlier])
      names.push([earlier, 0], [i, 0]);
  });

  for (const [key, i] of layoutAt) {
    for (const [head, tail] of splits(key)) {
      const style = styleAt.get(head);
      const scale = scaleAt.get(tail);

      if (style !== undefined && scale !== undefined) names.push([i, -1], [style, scale]);
    }
  }

  const byPart = new Map<string, [scale: number, rest: number][]>();
  scaleKeys.forEach((key, i) => {
    for (const [head, tail] of splits(key)) {
      const rest = scaleAt.get(tail);

      if (rest === undefined) continue;
      const found = byPart.get(head);

      if (found) found.push([i, rest]);
      else byPart.set(head, [[i, rest]]);
    }
  });

  for (const [key, i] of styleAt) {
    for (const [head, part] of splits(key)) {
      const style = styleAt.get(head);

      if (style === undefined) continue;

      for (const [scale, rest] of byPart.get(part) ?? []) names.push([style, scale], [i, rest]);
    }
  }

  names.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const first = new Map<string, StyleName>();
  const shared = new Map<number, [StyleName, StyleName][]>();
  names.forEach((name, n) => {
    const before = names[n - 1];

    if (before && before[0] === name[0] && before[1] === name[1]) return;

    // A place the standard gives another name has no name from the ids.
    if (renamed(name)) return;
    const [style, scale] = name;
    const key = scale < 0 ? layoutKeys[style] : `${styleKeys[style]}-${scaleKeys[scale]}`;

    if (key === undefined) return;
    const earlier = first.get(key);

    if (earlier === undefined) first.set(key, name);
    else {
      const found = shared.get(style);

      if (found) found.push([name, earlier]);
      else shared.set(style, [[name, earlier]]);
    }
  });

  return shared;
}

const unitsProblem = (units: string, paperUnits: string): string =>
  `The drawing is in ${shown(units)}, and the standard's paperUnits are ${shown(paperUnits)}. A title block is drawn in paper units`;

const filledByCad = (source: string): string =>
  `A field whose source is ${shown(source)} is a field of the xref's drawing that the leading CAD app fills, and this title block has no xref`;

const NO_HASH =
  "A standard holds its hash, the SHA-256 of what it states, as 64 hexadecimal digits. Give the standard as defineStandard returns it";

const CHAIN =
  "A standard holds its chain, a list of the id, version and hash of each parent. Give the standard as defineStandard returns it";

const RESOLVED_EXTENDS =
  "A standard is resolved, with its parent's entries in it, and has no extends. Give the standard as defineStandard returns it";

const hashProblem = (hash: string): string =>
  `The standard's hash is not the hash of what it states, ${hash}: it changed after defineStandard made it. Give the standard as defineStandard returns it`;

const REFERENCE_WORDS: Record<Section, string> = {
  disciplines: "discipline",
  pens: "pen",
  linetypes: "linetype",
  layers: "layer",
  textRoles: "text role",
  scales: "scale",
  dimensionStyles: "dimension style",
  leaderStyles: "leader style",
  titleBlocks: "title block",
  sheetFormats: "sheet format",
};

const BY_DISCIPLINE_ONE_DRAWING =
  "byDiscipline holds only under sheetFiles \"sheet-per-file\", where each discipline's model is a drawing of its own. In one drawing a name has one set of properties, so give each discipline's entry a name of its own";

const BY_DISCIPLINE_OF_ONE =
  "An entry of one discipline has one set of fields. byDiscipline is for an entry that every discipline shares";

const TITLE_BLOCK_FORM =
  "A title block has a block that tsdraft draws, an xref of the firm's own drawing, or both";

const BLOCK_NAME_MISSING = "A title block with a block names it with blockName";
const BLOCK_NAME_ALONE = "blockName names the block of block, and this title block has no block";
const PREVIEW_ALONE = "A preview is drawn in place of an xref, and this title block has no xref";

const ATTRIBUTE_WITHOUT_BLOCK =
  'A field whose source is "attribute" is written in an attribute of the title block\'s block, and this title block has no block';

/** The built-in standard: its layers, pens, roles, scales, dimension style and plain title block. */
// SAFETY: the built-in standard is made from BUILT_IN_DOCUMENT, whose names, id and version are
// the type's.
export const BUILT_IN_STANDARD: BuiltInStandard = builtInStandard() as BuiltInStandard;

export type BuiltInStandard = Standard<
  NamesOf<typeof BUILT_IN_DOCUMENT, undefined>,
  (typeof BUILT_IN_DOCUMENT)["id"],
  (typeof BUILT_IN_DOCUMENT)["version"]
>;
