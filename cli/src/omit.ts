// A drawing without the items `lint` reports as unreadable, so the rest of it can be drawn.
import type { Drawing, Entity } from "tsdraft";

/**
 * Stands in for an entity that is left out, so the entities after it keep their indexes. It
 * draws nothing, counts for nothing in the extents and is on no layer.
 */
export const LEFT_OUT: Entity = { kind: "polyline", layer: "", points: [], closed: false };

/**
 * The drawing without the items at `items`, which are the `item` paths of `lint`'s diagnostics:
 * an entry of a list, such as `layers[1]`, `blocks[0]` or `blocks[0].attributes[2]`, an entity,
 * such as `entities[3]` or `blocks[0].entities[1]`, a whole list, such as `xrefs`,
 * `dimensionStyles`, `leaderStyles` or `patterns`, or
 * `linetypeScale`. A layout is left out whole, or keeps what is left of it: `layouts[0]`,
 * `layouts[0].viewports[1]`, `layouts[0].entities[2]`, `layouts[0].links[1]`.
 */
export function without(drawing: Drawing, items: ReadonlySet<string>): Drawing {
  const kept = <T>(list: readonly T[] | undefined, at: string): T[] | undefined =>
    items.has(at) || !Array.isArray(list)
      ? undefined
      : list.filter((_, i) => !items.has(`${at}[${i}]`));

  const entities = (list: readonly Entity[], at: string): Entity[] =>
    (kept(list, at) && list.map((e, i) => (items.has(`${at}[${i}]`) ? LEFT_OUT : e))) ?? [];

  const blocks =
    kept(drawing.blocks, "blocks") &&
    drawing.blocks!.flatMap((block, i) => {
      const at = `blocks[${i}]`;

      if (items.has(at)) return [];

      const attributes = items.has(`${at}.attributes`)
        ? []
        : kept(block.attributes, `${at}.attributes`);

      const drawn = { ...block, entities: entities(block.entities, `${at}.entities`) };

      return [attributes ? { ...drawn, attributes } : drawn];
    });

  const layouts =
    kept(drawing.layouts, "layouts") &&
    drawing.layouts!.flatMap((layout, i) => {
      const at = `layouts[${i}]`;

      if (items.has(at)) return [];

      return [
        {
          ...layout,
          viewports: kept(layout.viewports, `${at}.viewports`) ?? [],
          entities: entities(layout.entities, `${at}.entities`),
          ...(layout.links !== undefined && { links: kept(layout.links, `${at}.links`) ?? [] }),
        },
      ];
    });

  const {
    linetypes,
    patterns,
    textStyles,
    dimensionStyles,
    leaderStyles,
    blocks: _,
    xrefs,
    layouts: _layouts,
    linetypeScale,
    ...rest
  } = drawing;

  const lists = { linetypes, patterns, textStyles, dimensionStyles, leaderStyles, xrefs };

  const listed = {
    ...rest,
    layers: kept(drawing.layers, "layers") ?? [],
    entities: entities(drawing.entities, "entities"),
  };

  const withBlocks = blocks ? { ...listed, blocks } : listed;
  const withLayouts = layouts ? { ...withBlocks, layouts } : withBlocks;
  const keepsScale = linetypeScale !== undefined && !items.has("linetypeScale");

  return {
    ...(keepsScale ? { ...withLayouts, linetypeScale } : withLayouts),
    ...Object.fromEntries(
      Object.entries(lists).flatMap(([field, list]) => {
        const sound = kept<unknown>(list, field);

        return sound ? [[field, sound]] : [];
      }),
    ),
  };
}
