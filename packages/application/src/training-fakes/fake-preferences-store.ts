import type { TrainingPreferencesRecord, TrainingPreferencesStore } from '../training-ports';

import { copy } from './helpers';

export default class FakePreferencesStore implements TrainingPreferencesStore {
  readonly #records = new Map<string, TrainingPreferencesRecord>();

  async read(memberId: string): Promise<TrainingPreferencesRecord | null> {
    const found = this.#records.get(memberId);
    return found ? copy(found) : null;
  }

  async save(record: TrainingPreferencesRecord): Promise<void> {
    this.#records.set(record.memberId, copy(record));
  }

  async memberByFollowCode(code: string): Promise<string | null> {
    const found = [...this.#records.values()].find((record) => record.followCode === code);
    return found?.memberId ?? null;
  }

  async delete(memberId: string): Promise<void> {
    this.#records.delete(memberId);
  }
}
