export const idempotencyHeader = 'Idempotency-Key';

export type IdempotencyRecord = {
  groupId: string;
  key: string;
  response: string;
  expiresAt: Date;
};

export type IdempotencyStore = {
  find(groupId: string, key: string): Promise<IdempotencyRecord | null>;
  save(record: IdempotencyRecord): Promise<void>;
};

export type IdempotencyDeps = {
  store: IdempotencyStore;
  clock: { now(): Date };
  ttlMs: number;
};

export async function runOnce<T>(
  deps: IdempotencyDeps,
  input: { groupId: string; key: string; run: () => Promise<T> },
): Promise<T> {
  const key = input.key.trim();
  if (key.length === 0) {
    throw new Error('Idempotency key is required');
  }
  if (deps.ttlMs < 1) {
    throw new Error('Idempotency window must be bounded');
  }
  const now = deps.clock.now();
  const existing = await deps.store.find(input.groupId, key);
  if (existing && existing.expiresAt.getTime() > now.getTime()) {
    return JSON.parse(existing.response) as T;
  }
  const result = await input.run();
  await deps.store.save({
    groupId: input.groupId,
    key,
    response: JSON.stringify(result),
    expiresAt: new Date(now.getTime() + deps.ttlMs),
  });
  return result;
}
