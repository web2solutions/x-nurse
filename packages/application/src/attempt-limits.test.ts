import {
  describe, expect, it,
} from 'bun:test';
import AttemptLimits, {
  type AttemptRule, type AttemptStore, type LimitedAction,
} from './attempt-limits';
import type { Clock } from './ports';

/** In-memory attempts: one row per take/record, counted per key within the window. */
class MemoryAttempts implements AttemptStore {
  readonly rows: { key: string; at: Date }[] = [];

  async take(rules: AttemptRule[], since: Date, now: Date): Promise<boolean> {
    const over = rules.some((rule) => this.count(rule.key, since) >= rule.limit);
    if (over) {
      return false;
    }
    rules.forEach((rule) => this.rows.push({ key: rule.key, at: now }));
    return true;
  }

  async reached(rules: AttemptRule[], since: Date): Promise<boolean> {
    return rules.some((rule) => this.count(rule.key, since) >= rule.limit);
  }

  async record(keys: string[], now: Date): Promise<void> {
    keys.forEach((key) => this.rows.push({ key, at: now }));
  }

  count(key: string, since: Date): number {
    return this.rows.filter((row) => row.key === key && row.at > since).length;
  }
}

const now = new Date('2026-12-07T12:00:00Z');
const clock: Clock = { now: () => now };

async function hammer(
  limits: AttemptLimits,
  action: LimitedAction,
  times: number,
): Promise<boolean[]> {
  const answers: boolean[] = [];
  await Array.from({ length: times }).reduce(async (previous) => {
    await previous;
    answers.push(await limits.allow(action, '127.0.0.1', 'member@example.test'));
  }, Promise.resolve());
  return answers;
}

describe('attempt limits (002/FR-021, XNU-93)', () => {
  it('keeps the recovery budget at 20 per address without a scale (production default)', async () => {
    const answers = await hammer(new AttemptLimits(new MemoryAttempts(), clock), 'recovery', 21);
    expect(answers.slice(0, 20).every(Boolean)).toBe(true);
    expect(answers[20]).toBe(false);
  });

  it('a scale raises the recovery mail budget for the automated e2e client', async () => {
    const answers = await hammer(new AttemptLimits(new MemoryAttempts(), clock, 50), 'recovery', 21);
    expect(answers.every(Boolean)).toBe(true);
  });

  it('a scale also raises the sign-up and confirm mail budgets of the auth flow', async () => {
    const limits = new AttemptLimits(new MemoryAttempts(), clock, 50);
    const signUps = await hammer(limits, 'sign_up', 21);
    expect(signUps.every(Boolean)).toBe(true);
    const confirms = await hammer(limits, 'confirm', 101);
    expect(confirms.every(Boolean)).toBe(true);
  });

  it('never scales the comment budget, so the 101st comment is refused (007/AC-008.9)', async () => {
    const answers = await hammer(new AttemptLimits(new MemoryAttempts(), clock, 50), 'comment', 101);
    expect(answers.slice(0, 100).every(Boolean)).toBe(true);
    expect(answers[100]).toBe(false);
  });

  it('never scales the follow-request budget, so the 21st is refused (007/AC-008.12)', async () => {
    const answers = await hammer(new AttemptLimits(new MemoryAttempts(), clock, 50), 'follow_request', 21);
    expect(answers.slice(0, 20).every(Boolean)).toBe(true);
    expect(answers[20]).toBe(false);
  });

  it('never scales the per-account budget of failed sign-ins', async () => {
    const store = new MemoryAttempts();
    const limits = new AttemptLimits(store, clock, 50);
    await Array.from({ length: 10 }).reduce(async (previous) => {
      await previous;
      await limits.allow('sign_in', '127.0.0.1', 'member@example.test');
      await limits.failed('sign_in', 'member@example.test');
    }, Promise.resolve());
    expect(await limits.allow('sign_in', '127.0.0.1', 'member@example.test')).toBe(false);
    expect(await limits.allow('sign_in', '127.0.0.1', 'other@example.test')).toBe(true);
  });
});

it('002/T-141 reserves one burst alert per account in the 15-minute failure window', async () => {
  const limits = new AttemptLimits(new MemoryAttempts(), clock);
  const failed = () => limits.failed('operator_sign_in', 'operator@example.test');
  const below = await Promise.all([failed(), failed(), failed(), failed()]);
  expect(below).toEqual([false, false, false, false]);
  expect(await failed()).toBe(true);
  expect(await failed()).toBe(false);
  expect(await limits.failed('sign_up', 'nobody@example.test')).toBe(false);
});
