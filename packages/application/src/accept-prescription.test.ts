import { describe, expect, it } from 'bun:test';
import AcceptPrescription, {
  type AcceptedDose, type OpenProtocol, type PrescriptionAcceptanceStore, type PrescriptionPart,
  type SuggestionBody,
} from './accept-prescription';

const empty: SuggestionBody = {
  dietSlug: null,
  targetCalories: null,
  menu: [],
  trainingTitle: null,
  trainingLoadKg: null,
  substance: null,
  protocolId: null,
  doseText: null,
  doseRange: null,
  frequencyText: null,
  weekday: null,
};

/** Keeps the writes only when the work resolves, as the port requires. */
class MemoryStore implements PrescriptionAcceptanceStore {
  writes: string[] = [];

  constructor(
    readonly body: SuggestionBody,
    readonly held: PrescriptionPart[] = [],
    readonly protocols: OpenProtocol[] = [],
    readonly planned = true,
  ) {}

  async withOpen<T>(
    memberId: string,
    suggestionId: string,
    work: Parameters<PrescriptionAcceptanceStore['withOpen']>[2],
  ): Promise<T | null> {
    if (suggestionId !== 's1') return null;
    const draft: string[] = [];
    const dose = (value: AcceptedDose) => `${value.doseMg}/${value.frequencyText}/${value.weekday}`;
    const result = await work({
      suggestion: {
        id: 's1', authorKind: 'coach', authorName: 'C', authorDetail: '', state: 'open', acceptedParts: this.held, version: 'v1', body: this.body,
      },
      applyNutrition: async (diet) => { draft.push(`diet ${diet.dietSlug}`); },
      applyTraining: async (load) => { draft.push(`load ${load}`); return this.planned; },
      openProtocols: async () => this.protocols,
      updateProtocol: async (id, value) => { draft.push(`update ${id} ${dose(value)}`); },
      createDraft: async (name, value) => { draft.push(`draft ${name} ${dose(value)}`); },
      record: async (parts, state) => { draft.push(`${state} ${parts.join('+')}`); },
    });
    this.writes = draft;
    return result as T;
  }
}

const accept = (store: MemoryStore, ...parts: PrescriptionPart[]) => (
  new AcceptPrescription(store).accept('m1', 's1', parts, 'v1')
);

describe('AcceptPrescription (025/FR-003 to FR-007, FR-024)', () => {
  it('refuses a version other than the one the member saw and writes nothing (AC-024.5)', async () => {
    const store = new MemoryStore({ ...empty, targetCalories: 2600 });
    expect(await new AcceptPrescription(store).accept('m1', 's1', ['nutrition'], 'v0'))
      .toEqual({ status: 'refused', code: 'suggestion_changed', field: 'version' });
    expect(store.writes).toEqual([]);
  });

  it('answers not found when the member has no such open suggestion', async () => {
    expect(await new AcceptPrescription(new MemoryStore(empty)).accept('m1', 'other', ['dose'], 'v1'))
      .toEqual({ status: 'not_found' });
  });

  it('stays open until every present part is accepted, and applies a part once', async () => {
    const body = { ...empty, dietSlug: 'low-carb', trainingLoadKg: 40 };
    const first = new MemoryStore(body);
    expect(await accept(first, 'nutrition', 'nutrition')).toEqual({ status: 'open' });
    expect(first.writes).toEqual(['diet low-carb', 'open nutrition']);
    const second = new MemoryStore(body, ['nutrition']);
    expect(await accept(second, 'nutrition', 'training')).toEqual({ status: 'accepted' });
    expect(second.writes).toEqual(['load 40', 'accepted nutrition+training']);
  });

  it('undoes the earlier part when a later one is refused', async () => {
    const body = { ...empty, targetCalories: 2000, trainingLoadKg: 40 };
    const store = new MemoryStore(body, [], [], false);
    expect(await accept(store, 'nutrition', 'training'))
      .toEqual({ status: 'refused', code: 'missing_value', field: 'training' });
    expect(store.writes).toEqual([]);
  });

  it('names the missing value of each part', async () => {
    const refused = async (body: Partial<SuggestionBody>, part: PrescriptionPart) => (
      accept(new MemoryStore({ ...empty, ...body }), part)
    );
    const missing = (field: string) => (
      { status: 'refused', code: 'missing_value', field } as const
    );
    expect(await refused({}, 'nutrition')).toEqual(missing('dietSlug'));
    expect(await refused({}, 'training')).toEqual(missing('trainingLoadKg'));
    expect(await refused({}, 'dose')).toEqual(missing('doseText'));
    expect(await refused({ doseText: '1 mg' }, 'dose')).toEqual(missing('substance'));
    expect(await refused({ doseText: '1 mg', substance: '  ' }, 'dose')).toEqual(missing('substance'));
    expect(await refused({ doseText: '1 mg', substance: 'A', frequencyText: 'weekly' }, 'dose'))
      .toEqual(missing('weekday'));
    expect(await refused({ doseText: '1 mg', protocolId: 'gone' }, 'dose')).toEqual(missing('protocol'));
  });

  it('writes the dose to the one protocol of the substance, or to a new draft', async () => {
    const open = [
      { id: 'p1', name: 'Manhã', productName: 'Cafeína' },
      { id: 'p2', name: 'Creatina', productName: null },
      { id: 'p3', name: null, productName: null },
    ];
    const body = {
      ...empty, doseText: '500 mcg', substance: ' cafeina ', frequencyText: 'daily',
    };
    const match = new MemoryStore(body, [], open);
    await accept(match, 'dose');
    expect(match.writes).toEqual(['update p1 0.5/daily/null', 'accepted dose']);
    const pointed = new MemoryStore({ ...body, protocolId: 'p2' }, [], open);
    await accept(pointed, 'dose');
    expect(pointed.writes[0]).toBe('update p2 0.5/daily/null');
    const none = new MemoryStore({ ...body, substance: 'Zinco' }, [], open);
    await accept(none, 'dose');
    expect(none.writes[0]).toBe('draft Zinco 0.5/daily/null');
    const twice = new MemoryStore(body, [], [...open, { id: 'p4', name: 'CAFEÍNA', productName: null }]);
    expect(await accept(twice, 'dose'))
      .toEqual({ status: 'refused', code: 'ambiguous_protocol', field: 'substance' });
  });

  it('passes an unexpected error on', async () => {
    const store: PrescriptionAcceptanceStore = { withOpen: () => Promise.reject(new Error('down')) };
    await expect(new AcceptPrescription(store).accept('m1', 's1', ['dose'], 'v1')).rejects.toThrow('down');
  });
});
