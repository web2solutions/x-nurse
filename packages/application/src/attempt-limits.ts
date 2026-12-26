import type { Clock } from './ports';

/** One counter: the key names the action and the address or account it counts. */
export type AttemptRule = { key: string; limit: number };

export interface AttemptStore {
  /**
   * In one transaction: when every key has fewer attempts than its limit since `since`, records
   * one attempt for each key and answers true; otherwise records nothing and answers false.
   */
  take(rules: AttemptRule[], since: Date, now: Date): Promise<boolean>;
  /** True when any key already has its limit of attempts since `since`. */
  reached(rules: AttemptRule[], since: Date): Promise<boolean>;
  record(keys: string[], now: Date): Promise<void>;
}

export type LimitedAction =
  | 'sign_in' | 'operator_sign_in' | 'professional_sign_in' | 'sign_up' | 'confirm' | 'recovery' | 'follow_request' | 'comment'
  | 'affiliate_click';

const windowMs = 15 * 60 * 1000;

/** Attempts per address, counted for every request of the action, within 15 minutes. */
const addressLimits: Record<LimitedAction, number> = {
  sign_in: 100,
  operator_sign_in: 50,
  professional_sign_in: 50,
  sign_up: 20,
  confirm: 100,
  // Recovery sends mail and consumes tokens; it shares the stricter sign-up budget.
  recovery: 20,
  // 007/FR-008: follow requests and comments use the 002/FR-021 limits; over them nothing saves.
  follow_request: 20,
  comment: 100,
  // 001/AC-037.1: a click is recorded per open of a link; a script cannot inflate the count.
  affiliate_click: 60,
};

/** Failed attempts per account within 15 minutes; only the sign-in actions have one. */
const accountLimits: Partial<Record<LimitedAction, number>> = {
  sign_in: 10,
  operator_sign_in: 5,
  professional_sign_in: 5,
};

/**
 * Mail actions of the customer auth flow (002/FR-004, FR-021): the only budgets an automated
 * suite may scale. The e2e suite legitimately exceeds a human-scale mail budget from the single
 * loopback address on the shared development database (XNU-93). Everything else — sign-in and
 * the 007/FR-008 social budgets — must keep production values so the suite still proves the
 * limiter (007/AC-008.9, AC-008.12).
 */
const scalableActions: ReadonlySet<LimitedAction> = new Set(['sign_up', 'confirm', 'recovery']);

/**
 * Sign-in rate limits of 002/FR-021. Every request counts against its address before any
 * password is checked; failed sign-ins also count against the account. Over a limit, the
 * caller answers with the dedicated error and saves nothing (AC-021.1).
 */
export default class AttemptLimits {
  static readonly windowMs = windowMs;

  readonly #store: AttemptStore;

  readonly #clock: Clock;

  /**
   * Multiplier of the scalable per-address mail budgets (002/FR-021), default 1 — production
   * behavior. The e2e suite is an automated client that legitimately exceeds a human-scale
   * budget from the single loopback address on the shared development database (XNU-93), so
   * the e2e stack raises the budgets through ATTEMPT_LIMIT_SCALE while the limiter mechanism
   * stays real. Only the mail actions of `scalableActions` scale; sign-in and the 007/FR-008
   * social budgets (follow_request, comment) never do. Account budgets (failed sign-ins) are
   * never scaled either.
   */
  readonly #addressScale: number;

  constructor(store: AttemptStore, clock: Clock, addressScale = 1) {
    this.#store = store;
    this.#clock = clock;
    this.#addressScale = addressScale;
  }

  /** False when the address or the account is over its limit; then nothing else may run. */
  async allow(action: LimitedAction, address: string, account?: string): Promise<boolean> {
    const now = this.#clock.now();
    const since = new Date(now.getTime() - windowMs);
    const accountRule = AttemptLimits.#accountRule(action, account);
    if (accountRule && await this.#store.reached([accountRule], since)) {
      return false;
    }
    return this.#store.take([{
      key: `${action}:address:${address}`,
      limit: addressLimits[action] * (scalableActions.has(action) ? this.#addressScale : 1),
    }], since, now);
  }

  /** Count this failure and reserve one burst alert across concurrent API instances (002/T-141). */
  async failed(action: LimitedAction, account: string): Promise<boolean> {
    const rule = AttemptLimits.#accountRule(action, account);
    if (!rule) return false;
    const now = this.#clock.now();
    const since = new Date(now.getTime() - windowMs);
    await this.#store.record([rule.key], now);
    if (!await this.#store.reached([rule], since)) return false;
    return this.#store.take([{ key: `burst:${rule.key}`, limit: 1 }], since, now);
  }

  static #accountRule(action: LimitedAction, account?: string): AttemptRule | null {
    const limit = accountLimits[action];
    return limit && account ? { key: `${action}:account:${account.trim().toLowerCase()}`, limit } : null;
  }
}
