import { OperatorGate, type AuditRow, type OperatorRole } from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import OperatorPermission from './coach-scope';

/** What a run over the pages answers: it began, one is going already, or it could not. */
export type SitePagesOutcome =
  | { status: 'ok' }
  | { status: 'not_found' }
  | { status: 'conflict'; code: 'running' | 'pages_off' | 'page_failed' | 'site_unavailable' | 'cache_unavailable' };

/** The generator of the public pages, which lives in the site. */
export interface SitePagesGenerator<State> {
  state(): Promise<State>;
  generate(target: string): Promise<SitePagesOutcome>;
}

/**
 * The generated pages of the site and the cache behind them, by hand (039/FR-003). Whoever may
 * publish content may generate it again. Each use is in the audit, a refused one too.
 */
export default class SitePagesDesk<State> {
  readonly #generator: SitePagesGenerator<State>;

  readonly #clearCache: () => Promise<void>;

  readonly #clock: { now(): Date };

  readonly #gate: OperatorGate;

  constructor(ports: {
    generator: SitePagesGenerator<State>;
    clearCache: () => Promise<void>;
    clock: { now(): Date };
    saveAudit: (row: AuditRow) => Promise<void>;
  }) {
    this.#generator = ports.generator;
    this.#clearCache = ports.clearCache;
    this.#clock = ports.clock;
    this.#gate = new OperatorGate(ports.saveAudit);
  }

  /** The state, for the screen that asks it again while a run goes on: reading is not audited. */
  async state(operator: OperatorContext): Promise<{ status: 'ok'; state: State } | { status: 'denied' }
  | { status: 'conflict'; code: 'site_unavailable' }> {
    if (!OperatorPermission.allows([...operator.roles], 'catalog:write')) return { status: 'denied' };
    try {
      return { status: 'ok', state: await this.#generator.state() };
    } catch {
      // Expected: the operator reads that the site does not answer.
      return { status: 'conflict', code: 'site_unavailable' };
    }
  }

  /** Every page, or one. The cache is cleared first, because the site reads through it. */
  async generate(
    operator: OperatorContext,
    target: string,
  ): Promise<SitePagesOutcome | { status: 'denied' }> {
    if (!await this.#allowed(operator, `site-pages:${target}`)) return { status: 'denied' };
    try {
      await this.#clearCache();
    } catch {
      // Expected: the cache may answer the site again a moment later, with what it kept: no old
      // page is made.
      return { status: 'conflict', code: 'cache_unavailable' };
    }
    try {
      return await this.#generator.generate(target);
    } catch {
      // Expected: the operator reads that the site does not answer.
      return { status: 'conflict', code: 'site_unavailable' };
    }
  }

  async clear(operator: OperatorContext): Promise<{ status: 'ok' } | { status: 'denied' }
  | { status: 'conflict'; code: 'cache_unavailable' }> {
    if (!await this.#allowed(operator, 'read-cache')) return { status: 'denied' };
    try {
      await this.#clearCache();
      return { status: 'ok' };
    } catch {
      // Expected: the operator reads that the cache does not answer.
      return { status: 'conflict', code: 'cache_unavailable' };
    }
  }

  async #allowed(operator: OperatorContext, target: string): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'catalog:write',
      target,
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
