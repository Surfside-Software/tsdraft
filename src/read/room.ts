// How many items a read keeps of a drawing's geometry and of its blocks, which both readers count
// alike.
import { nameCost } from "./entities.ts";
import { add } from "./records.ts";
import type { ReadEntity, ReadUnreadEntity } from "./model.ts";

/** Where the entities a reading keeps go: a block's definition, or a space read with geometry. */
export interface Target {
  entities: ReadEntity[];
  other: Record<string, number>;
  /** True for a block, whose items count against `blockItems`. */
  block: boolean;
  /** True for a block `ReadOptions.blocks` names, which keeps its items in a room of its own. */
  ownRoom?: boolean;
}

interface ItemLimits {
  readonly geometryItems: number;
  readonly blockItems: number;
}

export class ItemRoom {
  readonly #limits: ItemLimits;
  #blockItems = 0;
  #geometryItems = 0;
  /** The items the blocks named apart keep in their own room. */
  #ownItems = 0;

  constructor(limits: ItemLimits) {
    this.#limits = limits;
  }

  /** How many more items the spaces may keep. */
  get geometry(): number {
    return this.#limits.geometryItems - this.#geometryItems;
  }

  /** How many more items a target may keep. */
  left(target: Target): number {
    if (!target.block) return this.geometry;
    const running = this.#limits.blockItems - this.#blockItems;

    // A block named apart may take what either room has left, until its entity's cost is known.
    return target.ownRoom ? Math.max(running, this.#limits.blockItems - this.#ownItems) : running;
  }

  /**
   * Whether an entity of `cost` fits the room its target keeps it in. One of a block named apart
   * that its own room cannot take still spends the running total where it would without the
   * option, so every other block is kept as it would be.
   */
  fits(target: Target, cost: number): boolean {
    if (!target.ownRoom) return cost <= this.left(target);

    if (cost <= this.#limits.blockItems - this.#ownItems) return true;

    if (cost <= this.#limits.blockItems - this.#blockItems) this.#blockItems += cost;

    return false;
  }

  /** Spends `cost` items of the room `target` keeps them in. */
  spend(target: Target, cost: number): void {
    if (!target.block) this.#geometryItems += cost;
    else {
      // A block named apart spends the running total as it would without the option, so every
      // other block is kept as it would be.
      if (target.ownRoom) this.#ownItems += cost;

      if (!target.ownRoom || cost <= this.#limits.blockItems - this.#blockItems)
        this.#blockItems += cost;
    }
  }

  /**
   * Keeps an entity in its target, within the target's limit, or counts it as past the limit.
   * True when it is kept.
   */
  keep(target: Target, entity: ReadEntity, cost: number): boolean {
    if (!this.fits(target, cost)) {
      add(target.other, "past the limit");

      return false;
    }

    this.spend(target, cost);
    target.entities.push(entity);

    return true;
  }

  /** Lists an entity of a kind the reader does not read in its space, within the limit. */
  unread(space: Target & { readonly unread: ReadUnreadEntity[] }, entity: ReadUnreadEntity): void {
    const cost = 3 + nameCost(entity.kind) + nameCost(entity.layer);

    if (cost > this.left(space)) {
      add(space.other, "past the limit");

      return;
    }

    this.#geometryItems += cost;
    add(space.other, entity.kind);
    space.unread.push(entity);
  }
}
