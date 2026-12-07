import type { LaunchRecord, LaunchStore } from '../training-ports';

import { copy } from './helpers';

export default class FakeLaunchStore implements LaunchStore {
  #record: LaunchRecord | null;

  constructor(record: LaunchRecord | null = null) {
    this.#record = record;
  }

  async read(): Promise<LaunchRecord | null> {
    return this.#record ? copy(this.#record) : null;
  }

  async write(record: LaunchRecord): Promise<void> {
    this.#record = copy(record);
  }
}
