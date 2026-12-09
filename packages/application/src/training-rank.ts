export type RankRow = {
  accountId: string;
  displayName: string;
  completedSessions: number;
  reactionCount: number;
};

export interface RankStore {
  rows(): Promise<RankRow[]>;
}

/** Public ranking from completed sessions and reactions (XNU-129). */
export default class TrainingRank {
  readonly #store: RankStore;

  constructor(store: RankStore) {
    this.#store = store;
  }

  list(): Promise<RankRow[]> {
    return this.#store.rows();
  }
}
