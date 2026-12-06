import { consumeRateLimit } from '@x-nurse/domain';

const attemptWindowMs = 15 * 60 * 1000;

export default class AttemptLimit {
  private readonly hits = new Map<string, number[]>();

  private readonly limit: number;

  constructor(limit: number) {
    this.limit = limit;
  }

  allow(key: string, now: Date): boolean {
    const recent = (this.hits.get(key) ?? []).filter((at) => now.getTime() - at < attemptWindowMs);
    const decision = consumeRateLimit(recent.length, this.limit, 'en');
    if (decision.status === 'rejected') {
      this.hits.set(key, recent);
      return false;
    }
    this.hits.set(key, [...recent, now.getTime()]);
    return true;
  }
}
