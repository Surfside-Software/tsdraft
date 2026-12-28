// Where an insert puts what its block holds. tsdraft works this out for its extents and does
// not export it, so it is stated here, and the writer's tests hold the view this gives to
// what toDXF prints.
import { attributeParagraph, placeAttribute } from "../../blocks.ts";
import type { Block, Entity, Insert, Text } from "../../drawing.ts";
import { compose, type Matrix } from "../../matrix.ts";
import { foldDwgName } from "./names.ts";

export { compose, type Matrix } from "../../matrix.ts";

/** The matrix that takes a block's coordinates to where an insert puts them. */
export function insertMatrix(insert: Insert, block: Block): Matrix {
  const [sx, sy] = insert.scale ?? [1, 1];
  const [bx, by] = block.base ?? [0, 0];
  const turn = ((insert.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const [a, b, c, d] = [sx * cos, sx * sin, -sy * sin, sy * cos];

  return [a, b, c, d, insert.at[0] - a * bx - c * by, insert.at[1] - b * bx - d * by];
}

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** The matrix of a mirrored attribute's coordinates, where X runs the other way. */
const MIRRORED: Matrix = [-1, 0, 0, 1, 0, 0];

export function mapPoint(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** The blocks of a drawing by name, as the leading CAD app takes names. */
export function blocksByName(blocks: readonly Block[] | undefined): Map<string, Block> {
  return new Map((blocks ?? []).map((block) => [foldDwgName(block.name), block]));
}

/**
 * Calls `draw` for each entity an insert draws, with the matrix that places it: the entities
 * of its block, each of the block's attributes as a text with the insert's value, or one of
 * paragraph text as the paragraph tsdraft places in the insert's own coordinates, and the same
 * for every insert inside. The drawing has passed tsdraft's lint, so no block holds itself.
 */
export function eachInserted(
  insert: Insert,
  blocks: ReadonlyMap<string, Block>,
  draw: (entity: Exclude<Entity, Insert>, matrix: Matrix) => void,
  outer?: Matrix,
): void {
  const block = blocks.get(foldDwgName(insert.block));

  if (!block) return;
  const own = insertMatrix(insert, block);
  const matrix = outer ? compose(outer, own) : own;

  for (const inner of block.entities) {
    if (inner.kind === "insert") eachInserted(inner, blocks, draw, matrix);
    else draw(inner, matrix);
  }

  for (const definition of block.attributes ?? []) {
    if (definition.kind === "paragraph") {
      const placed = placeAttribute(definition, undefined, insert, block.base);
      const at = outer ?? IDENTITY;
      draw(attributeParagraph(placed)!, placed.mirrored ? compose(at, MIRRORED) : at);
      continue;
    }

    const { tag, prompt: _prompt, value, kind: _kind, ...text } = definition;
    const set = insert.attributes;

    const drawn: Text = {
      kind: "text",
      ...text,
      value: set !== undefined && Object.hasOwn(set, tag) ? set[tag]! : value,
    };

    draw(drawn, matrix);
  }
}
