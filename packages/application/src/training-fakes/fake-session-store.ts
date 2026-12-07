import type { SessionStore, SetRecord, TrainingSessionRecord } from '../training-ports';

import { copy } from './helpers';

export default class FakeSessionStore implements SessionStore {
  readonly #sessions = new Map<string, TrainingSessionRecord>();

  async create(session: TrainingSessionRecord): Promise<void> {
    this.#sessions.set(session.id, copy(session));
  }

  async find(memberId: string, id: string): Promise<TrainingSessionRecord | null> {
    const found = this.#sessions.get(id);
    return found && found.memberId === memberId ? copy(found) : null;
  }

  async findAny(id: string): Promise<TrainingSessionRecord | null> {
    const found = this.#sessions.get(id);
    return found ? copy(found) : null;
  }

  async addSet(set: SetRecord, updatedAt: Date): Promise<void> {
    const found = this.#sessions.get(set.sessionId);
    if (!found) {
      throw new Error('session missing');
    }
    found.sets.push(copy(set));
    found.updatedAt = updatedAt;
  }

  async complete(memberId: string, id: string, at: Date): Promise<void> {
    const found = this.#sessions.get(id);
    if (!found || found.memberId !== memberId) {
      throw new Error('session missing');
    }
    found.status = 'completed';
    found.completedAt = at;
    found.updatedAt = at;
  }

  async completedSessions(memberId: string): Promise<TrainingSessionRecord[]> {
    return [...this.#sessions.values()]
      .filter((session) => session.memberId === memberId && session.status === 'completed')
      .map(copy);
  }

  async allSessions(memberId: string): Promise<TrainingSessionRecord[]> {
    return [...this.#sessions.values()]
      .filter((session) => session.memberId === memberId)
      .map(copy);
  }

  async deleteStaleDrafts(cutoff: Date): Promise<number> {
    const stale = [...this.#sessions.values()].filter(
      (session) => session.status === 'draft' && session.updatedAt < cutoff,
    );
    stale.forEach((session) => this.#sessions.delete(session.id));
    return stale.length;
  }

  async deleteAll(memberId: string): Promise<void> {
    [...this.#sessions.values()]
      .filter((session) => session.memberId === memberId)
      .forEach((session) => this.#sessions.delete(session.id));
  }
}
