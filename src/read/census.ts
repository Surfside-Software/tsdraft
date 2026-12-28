// The census of a space, which both readers count alike: each layer's entities by kind and by what
// they set of their own, and the first texts, dimensions and inserts.
import { add, map } from "./records.ts";
import type {
  ReadCensus,
  ReadCensusDimension,
  ReadCensusInsert,
  ReadCensusText,
  ReadLayerCensus,
} from "./model.ts";

interface LayerRow extends Mutable<ReadLayerCensus> {
  kinds: Record<string, number>;
  lineweights: Record<string, number>;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** What an entity sets of its own, where its layer would give it. */
interface OwnPen {
  readonly color: boolean;
  readonly linetype: boolean;
  readonly lineweight: number | undefined;
}

export class Census {
  readonly layers: Record<string, LayerRow> = map();
  readonly texts: ReadCensusText[] = [];
  readonly dimensions: ReadCensusDimension[] = [];
  readonly inserts: ReadCensusInsert[] = [];
  readonly counts = { texts: 0, dimensions: 0, inserts: 0 };
  capped = false;
  readonly #limit: number;

  constructor(limit: number) {
    this.#limit = limit;
  }

  count(kind: string, layer: string, pen: OwnPen): void {
    let row = this.layers[layer];

    if (!row) {
      row = { kinds: map(), ownColor: 0, ownLinetype: 0, ownLineweight: 0, lineweights: map() };
      this.layers[layer] = row;
    }

    add(row.kinds, kind);

    if (pen.color) row.ownColor++;

    if (pen.linetype) row.ownLinetype++;

    if (pen.lineweight !== undefined) {
      row.ownLineweight++;
      add(row.lineweights, String(pen.lineweight));
    }
  }

  list<T>(items: T[], kind: keyof Census["counts"], item: () => T): void {
    this.counts[kind]++;

    if (items.length < this.#limit) items.push(item());
    else this.capped = true;
  }

  done(): ReadCensus {
    return {
      layers: this.layers,
      texts: this.texts,
      dimensions: this.dimensions,
      inserts: this.inserts,
      counts: this.counts,
      capped: this.capped,
    };
  }
}

/** Counts one more use of `key`, for no more than `most` keys. */
export function countUse<K>(uses: Map<K, number>, key: K | undefined, most: number): void {
  if (key === undefined) return;
  const held = uses.get(key);

  if (held !== undefined || uses.size < most) uses.set(key, (held ?? 0) + 1);
}
