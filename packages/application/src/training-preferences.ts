import { Plates, SetRules } from '@x-nurse/domain';

import type { PlateBreakdown, TrainingPreferencesRecord, TrainingPreferencesStore } from './training-ports';

export const defaultPreferences = (memberId: string): TrainingPreferencesRecord => ({
  memberId,
  barKg: 10,
  loadStepKg: 2.5,
  shareWithOwner: false,
  followCode: null,
});

export type PreferencesResult =
  | { status: 'ok'; value: TrainingPreferencesRecord }
  | { status: 'invalid'; fields: string[] };

/**
 * Training preferences (007/FR-006): server records with the bar starting at 10 kg and the
 * step at 2.5 kg. The plate breakdown runs in integer grams on the member's own bar.
 */
export default class TrainingPreferences {
  readonly #store: TrainingPreferencesStore;

  constructor(store: TrainingPreferencesStore) {
    this.#store = store;
  }

  /** The member's preferences, or the defaults on first use (AC-006.1). */
  async read(memberId: string): Promise<TrainingPreferencesRecord> {
    return await this.#store.read(memberId) ?? defaultPreferences(memberId);
  }

  async update(
    memberId: string,
    patch: { barKg?: number | undefined; loadStepKg?: number | undefined },
  ): Promise<PreferencesResult> {
    const current = await this.read(memberId);
    const fields: string[] = [];
    if (patch.barKg !== undefined && (patch.barKg < 0 || patch.barKg > SetRules.loadMax)) {
      fields.push('barKg');
    }
    if (patch.loadStepKg !== undefined && !(patch.loadStepKg > 0)) {
      fields.push('loadStepKg');
    }
    if (fields.length > 0) {
      return { status: 'invalid', fields };
    }
    const next: TrainingPreferencesRecord = {
      ...current,
      barKg: patch.barKg ?? current.barKg,
      loadStepKg: patch.loadStepKg ?? current.loadStepKg,
    };
    await this.#store.save(next);
    return { status: 'ok', value: next };
  }

  /** The plate breakdown for a load on the member's bar; null when the load is invalid. */
  async plates(memberId: string, loadKg: number): Promise<PlateBreakdown | null> {
    const invalid = SetRules.invalidFields({
      exerciseName: 'x', loadKg, reps: 1, kind: 'work',
    });
    if (invalid.includes('loadKg')) {
      return null;
    }
    const { barKg } = await this.read(memberId);
    return Plates.breakdown(loadKg, barKg);
  }
}
