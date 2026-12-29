import BackendError from './backend-error';

export const idempotencyHeader = 'Idempotency-Key';

export type IdempotencyRecord = {
  groupId: string;
  key: string;
  /** Hash of the request the key first carried (decision 0019 item 8). */
  requestHash: string;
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

/**
 * The outcome of one idempotent run (decision 0019 item 8): the work ran now, the stored
 * response answered the replay, or the key already belongs to a different request — the caller
 * turns that into a 422, never into the earlier response.
 */
export type IdempotencyOutcome<T> =
  | { status: 'ran'; value: T }
  | { status: 'replayed'; value: T }
  | { status: 'conflict' };

export async function runOnce<T>(
  deps: IdempotencyDeps,
  input: {
    groupId: string;
    key: string;
    requestHash: string;
    run: () => Promise<T>;
  },
): Promise<IdempotencyOutcome<T>> {
  const key = input.key.trim();
  if (key.length === 0) {
    throw new BackendError('internal', 'idempotency.no_key', 'Idempotency key is required');
  }
  if (deps.ttlMs < 1) {
    throw new BackendError('internal', 'idempotency.window', 'Idempotency window must be bounded');
  }
  const now = deps.clock.now();
  const existing = await deps.store.find(input.groupId, key);
  if (existing && existing.expiresAt.getTime() > now.getTime()) {
    if (existing.requestHash !== input.requestHash) {
      return { status: 'conflict' };
    }
    return { status: 'replayed', value: JSON.parse(existing.response) as T };
  }
  const value = await input.run();
  // The expiry anchors to this first request; a replay never stretches it (decision 0019 item 8).
  await deps.store.save({
    groupId: input.groupId,
    key,
    requestHash: input.requestHash,
    response: JSON.stringify(value),
    expiresAt: new Date(now.getTime() + deps.ttlMs),
  });
  return { status: 'ran', value };
}
