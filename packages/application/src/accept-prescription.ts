import { PrescriptionDose } from '@x-nurse/domain';
import PrescriptionRefusal, { type RefusalCode } from './prescription-refusal';

export type PrescriptionPart = 'nutrition' | 'training' | 'dose';

export type SuggestionBody = {
  dietSlug: string | null;
  targetCalories: number | null;
  menu: string[];
  trainingTitle: string | null;
  trainingLoadKg: number | null;
  /** The substance the dose is about (025/FR-023). */
  substance: string | null;
  /** The protocol a platform dose was read from; an author never sets it. */
  protocolId: string | null;
  doseText: string | null;
  doseRange: string | null;
  frequencyText: string | null;
  weekday: number | null;
};

export type StoredSuggestion = {
  id: string;
  authorKind: 'platform' | 'coach' | 'professional';
  authorName: string;
  authorDetail: string;
  state: 'open' | 'accepted' | 'dismissed';
  acceptedParts: PrescriptionPart[];
  /** Changes when the body changes; the member accepts the version they saw (025/FR-024). */
  version: string;
  body: SuggestionBody;
};

export type OpenProtocol = { id: string; name: string | null; productName: string | null };

export type AcceptedDose = {
  doseMg: number;
  frequencyText: string | null;
  weekday: number | null;
};

/** The writes of one acceptance. All of them share the transaction that locked the suggestion. */
export interface PrescriptionAcceptanceUnit {
  readonly suggestion: StoredSuggestion;
  applyNutrition(diet: { dietSlug: string | null; targetCalories: number | null }): Promise<void>;
  /** False when the member has no plan line to hold the load. */
  applyTraining(loadKg: number): Promise<boolean>;
  /** The accepting member's own protocols that are not completed, locked for this unit. */
  openProtocols(): Promise<OpenProtocol[]>;
  updateProtocol(protocolId: string, dose: AcceptedDose): Promise<void>;
  createDraft(substance: string, dose: AcceptedDose): Promise<void>;
  record(parts: PrescriptionPart[], state: 'open' | 'accepted'): Promise<void>;
}

export interface PrescriptionAcceptanceStore {
  /**
   * Runs the work on one open suggestion of the member. The work's writes stay only when it
   * resolves; a rejection undoes them. Null when the member has no such open suggestion.
   */
  withOpen<T>(
    memberId: string,
    suggestionId: string,
    work: (unit: PrescriptionAcceptanceUnit) => Promise<T>,
  ): Promise<T | null>;
}

export type AcceptPrescriptionResult =
  | { status: 'open' | 'accepted' }
  | { status: 'not_found' }
  | { status: 'refused'; code: RefusalCode; field: string };

/** The member accepts parts of an open suggestion, all or none (025/FR-003 to FR-007, FR-024). */
export default class AcceptPrescription {
  readonly #store: PrescriptionAcceptanceStore;

  constructor(store: PrescriptionAcceptanceStore) {
    this.#store = store;
  }

  async accept(
    memberId: string,
    suggestionId: string,
    parts: readonly PrescriptionPart[],
    version: string,
  ): Promise<AcceptPrescriptionResult> {
    try {
      const status = await this.#store.withOpen(
        memberId,
        suggestionId,
        (unit) => {
          if (unit.suggestion.version !== version) {
            throw new PrescriptionRefusal('suggestion_changed', 'version');
          }
          return AcceptPrescription.#run(unit, parts);
        },
      );
      return status === null ? { status: 'not_found' } : { status };
    } catch (error) {
      if (error instanceof PrescriptionRefusal) {
        return { status: 'refused', code: error.code, field: error.field };
      }
      throw error;
    }
  }

  static async #run(
    unit: PrescriptionAcceptanceUnit,
    parts: readonly PrescriptionPart[],
  ): Promise<'open' | 'accepted'> {
    const { body, acceptedParts } = unit.suggestion;
    const pending = [...new Set(parts)].filter((part) => !acceptedParts.includes(part));
    await pending.reduce(async (previous, part) => {
      await previous;
      await AcceptPrescription.#apply(unit, part);
    }, Promise.resolve());
    const accepted = [...acceptedParts, ...pending];
    const state = AcceptPrescription.#present(body).every((part) => accepted.includes(part))
      ? 'accepted'
      : 'open';
    await unit.record(accepted, state);
    return state;
  }

  static async #apply(unit: PrescriptionAcceptanceUnit, part: PrescriptionPart): Promise<void> {
    const { body } = unit.suggestion;
    if (part === 'nutrition') {
      if (body.dietSlug === null && body.targetCalories === null) {
        throw new PrescriptionRefusal('missing_value', 'dietSlug');
      }
      await unit.applyNutrition({ dietSlug: body.dietSlug, targetCalories: body.targetCalories });
      return;
    }
    if (part === 'training') {
      if (body.trainingLoadKg === null) {
        throw new PrescriptionRefusal('missing_value', 'trainingLoadKg');
      }
      if (!await unit.applyTraining(body.trainingLoadKg)) {
        throw new PrescriptionRefusal('missing_value', 'training');
      }
      return;
    }
    await AcceptPrescription.#applyDose(unit);
  }

  static async #applyDose(unit: PrescriptionAcceptanceUnit): Promise<void> {
    const { body } = unit.suggestion;
    const doseMg = PrescriptionDose.milligrams(body.doseText);
    if (doseMg === null) throw new PrescriptionRefusal('missing_value', 'doseText');
    if (body.frequencyText !== null && body.frequencyText !== 'daily' && body.weekday === null) {
      throw new PrescriptionRefusal('missing_value', 'weekday');
    }
    const dose = { doseMg, frequencyText: body.frequencyText, weekday: body.weekday };
    const { protocolId } = body;
    const substance = body.substance?.trim() ?? '';
    if (protocolId === null && substance === '') {
      throw new PrescriptionRefusal('missing_value', 'substance');
    }
    const open = await unit.openProtocols();
    if (protocolId !== null) {
      if (!open.some((row) => row.id === protocolId)) {
        throw new PrescriptionRefusal('missing_value', 'protocol');
      }
      await unit.updateProtocol(protocolId, dose);
      return;
    }
    const matches = open.filter((row) => [row.name, row.productName].some((name) => (
      name !== null && PrescriptionDose.sameSubstance(name, substance)
    )));
    if (matches.length > 1) throw new PrescriptionRefusal('ambiguous_protocol', 'substance');
    const [match] = matches;
    if (match) await unit.updateProtocol(match.id, dose);
    else await unit.createDraft(substance, dose);
  }

  static #present(body: SuggestionBody): PrescriptionPart[] {
    return [
      ...(body.dietSlug !== null || body.targetCalories !== null ? ['nutrition' as const] : []),
      ...(body.trainingLoadKg !== null ? ['training' as const] : []),
      ...(body.doseText !== null ? ['dose' as const] : []),
    ];
  }
}
