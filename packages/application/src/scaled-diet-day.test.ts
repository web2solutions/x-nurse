import { describe, expect, it } from 'bun:test';
import ScaledDietDay from './scaled-diet-day';

const nutrients = {
  fiber: { amount: 10, known: 1 },
  sodium: { amount: 300, known: 0 },
};

const menu = (dayKind: string, name: string) => ({
  dayKind,
  occasion: 'meal',
  recipe: {
    name,
    phase: null,
    calories: 1500,
    protein: 40,
    carbohydrate: 60,
    fat: 30,
    nutrients,
    plate: [{ foodName: 'Lentilha', category: 'legume', grams: 200 }],
  },
});

const reader = (changes: Partial<ConstructorParameters<typeof ScaledDietDay>[0]> = {}) => ({
  menus: async () => [menu('training', 'Prato de treino'), menu('rest', 'Prato de descanso')],
  choice: async () => ({ fastingWindow: null, fastingLowDays: [] }),
  localWeekday: async () => 1,
  trainingToday: async () => true,
  limitsOf: async () => null,
  diaryFoods: async () => [],
  targetOf: async () => null,
  ...changes,
});

const names = (day: unknown) => JSON.stringify(day);

describe('ScaledDietDay (029/FR-041, FR-043)', () => {
  it('opens on the kind of day the member has today, and on the one that is asked', async () => {
    const today = await new ScaledDietDay(reader()).of('member', 'atkins', '2026-12-27', undefined);
    expect(today).toMatchObject({
      kind: 'training', localDay: '2026-12-27', lowEnergyToday: false, menusInReview: false,
    });
    expect(names(today)).toContain('Prato de treino');
    expect(names(today)).not.toContain('Prato de descanso');
    const rest = await new ScaledDietDay(reader()).of('member', 'atkins', '2026-12-27', 'rest');
    expect(rest.kind).toBe('rest');
    expect(names(rest)).toContain('Prato de descanso');
    const still = await new ScaledDietDay(reader({ trainingToday: async () => false }))
      .of('member', 'atkins', '2026-12-27', undefined);
    expect(still.kind).toBe('rest');
  });

  it('gives no feeding menu on a marked day of 5:2, and does not call it a review', async () => {
    const fasting = reader({
      choice: async () => ({ fastingWindow: '5/2', fastingLowDays: [1, 4] }),
    });
    const low = await new ScaledDietDay(fasting)
      .of('member', 'jejum-intermitente', '2026-12-28', undefined);
    expect(low).toMatchObject({ lowEnergyToday: true, menusInReview: false });
    expect(names(low)).not.toContain('Prato de');
    const other = await new ScaledDietDay(fasting).of('member', 'dash', '2026-12-28', undefined);
    expect(other.lowEnergyToday).toBe(false);
    const free = await new ScaledDietDay({ ...fasting, localWeekday: async () => 2 })
      .of('member', 'jejum-intermitente', '2026-12-29', undefined);
    expect(free.lowEnergyToday).toBe(false);
  });

  it('says that the menus are in review when the diet has none for the day', async () => {
    const day = await new ScaledDietDay(reader({ menus: async () => [] }))
      .of('member', 'dash', '2026-12-27', undefined);
    expect(day.menusInReview).toBe(true);
  });
});
