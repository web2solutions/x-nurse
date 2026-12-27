import type { SiteCaller } from './site-refresh';

/** Reacts to a change of public content. It throws when it could not, and is then called again. */
export interface ContentListener {
  contentChanged(scope: string): Promise<void>;
}

/**
 * What happens after a write of public content (039/FR-007): first the cache of the reads is
 * cleared, then the site makes its pages again. The order matters, because the site reads through
 * that cache. `SiteRefresh` calls it and repeats a failure from its queue (002/FR-024), so every
 * listener has to accept the same change twice.
 */
export default class ContentEvents implements SiteCaller {
  readonly #listeners: readonly ContentListener[];

  constructor(listeners: readonly ContentListener[]) {
    this.#listeners = listeners;
  }

  async call(scope: string): Promise<void> {
    await this.#listeners.reduce(async (previous, listener) => {
      await previous;
      await listener.contentChanged(scope);
    }, Promise.resolve());
  }
}
