/** A customer session as the renewal rules see it (002/FR-026, FR-030; decision 0006). */
export type SessionState = {
  signedInAt: Date;
  lastUsedAt: Date;
  replacedAt: Date | null;
  revokedAt: Date | null;
};

export type RenewalVerdict = 'renew' | 'expired' | 'reused';

const dayMs = 24 * 60 * 60 * 1000;

/**
 * Renewal rules: a renewal lasts at most 30 days from sign-in and ends after 7 days without use.
 * Every renewal replaces the credential; presenting a replaced one is reuse, which ends every
 * session of that sign-in.
 */
export default class SessionPolicy {
  static readonly absoluteMs = 30 * dayMs;

  static readonly idleMs = 7 * dayMs;

  static readonly accessMs = 15 * 60 * 1000;

  readonly #absoluteMs = SessionPolicy.absoluteMs;

  readonly #idleMs = SessionPolicy.idleMs;

  verdict(session: SessionState, now: Date): RenewalVerdict {
    if (session.replacedAt) {
      return 'reused';
    }
    if (session.revokedAt) {
      return 'expired';
    }
    const time = now.getTime();
    if (time - session.signedInAt.getTime() >= this.#absoluteMs) {
      return 'expired';
    }
    if (time - session.lastUsedAt.getTime() >= this.#idleMs) {
      return 'expired';
    }
    return 'renew';
  }

  /** When the renewal cookie must stop being sent: the earlier of the two limits. */
  cookieExpiry(session: Pick<SessionState, 'signedInAt'>, now: Date): Date {
    const absolute = session.signedInAt.getTime() + this.#absoluteMs;
    return new Date(Math.min(absolute, now.getTime() + this.#idleMs));
  }
}
