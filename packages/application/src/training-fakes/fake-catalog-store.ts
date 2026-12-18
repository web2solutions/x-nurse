import type { CatalogEntry, ExerciseCatalogStore } from '../training-ports';

import { copy } from './helpers';

export default class FakeCatalogStore implements ExerciseCatalogStore {
  readonly #entries: CatalogEntry[];

  constructor(entries: CatalogEntry[] = []) {
    this.#entries = entries.map(copy);
  }

  async catalog(): Promise<CatalogEntry[]> {
    return [...this.#entries].sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))
      .map(copy);
  }
}
