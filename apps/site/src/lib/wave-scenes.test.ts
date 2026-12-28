import { describe, expect, it } from 'bun:test';
import type { PublicFoodSummary, Stack, StackSummary } from '@x-nurse/contracts';
import {
  boardFoods, labelled, macroTotal, plateFoods, plateFull, plateProp, plateTotal,
  richest, shelfFoods, stalls,
} from './food-scenes';
import {
  entryPlans, isIn, movingPlans, stackPlan, stackTower, weeksOf,
} from './stack-scenes';
import {
  bodyExercises, bodyGroups, dayBar, equipmentLabel, muscleOf, programBar, restLabel,
} from './training-scenes';

const summary = (change: Partial<StackSummary>): StackSummary => ({
  slug: 's',
  name: 'S',
  categories: [],
  risk: null,
  summary: 'x',
  weekFrom: 1,
  weekTo: 12,
  span: 'week',
  compounds: 3,
  memberSlugs: [],
  controlStack: false,
  ...change,
});
const member = (
  slug: string,
  weekFrom: number | null,
  weekTo: number | null,
  span: 'week' | 'day' = 'week',
) => ({
  slug, name: slug.toUpperCase(), weekFrom, weekTo, span, doseMin: 99, doseMax: 99, unit: 'mg', frequency: null, note: null, productType: slug === 'a' ? 'peptide' : null,
}) as Stack['members'][number];
const stack = (members: Stack['members'], name = 'S') => ({
  slug: 's', name, categories: [], risk: null, summary: 'x', phases: [], members,
}) as Stack;

describe('the towers of the stacks (005/FR-028 to FR-030)', () => {
  it('counts weeks and days on one ruler, and draws nothing without them', () => {
    expect(weeksOf(summary({}))).toBe(12);
    expect(weeksOf(summary({ weekTo: 14, span: 'day' }))).toBe(2);
    expect(stackTower(summary({ weekTo: null }), 52, '#fff')).toBeNull();
    expect(stackTower(summary({ compounds: 0 }), 52, '#fff')).toBeNull();
    const tower = stackTower(summary({ weekTo: 13 }), 52, '#fff');
    expect(tower).toMatchObject({ kind: 'tower', height: 0.5 });
    expect(tower?.kind === 'tower' && tower.floors).toHaveLength(3);
  });

  it('puts each compound in and out at its published weeks, without a dose', () => {
    const plan = stackPlan(stack([member('a', 1, 2), member('a', 5, 8), member('b', null, null)]));
    expect(plan).toMatchObject({ length: 8, span: 'week' });
    expect(plan!.blocks.map(({ slug, href }) => [slug, href]))
      .toEqual([['a', '/peptideos/a'], ['b', null]]);
    expect([2, 3, 5, 8].map((week) => isIn(plan!.blocks[0]!, week)))
      .toEqual([true, false, true, true]);
    expect(isIn(plan!.blocks[1]!, 3)).toBe(true);
    expect(JSON.stringify(plan)).not.toContain('99');
  });

  it('leaves out a stack without weeks or with two units', () => {
    expect(stackPlan(stack([member('a', null, null)]))).toBeNull();
    expect(stackPlan(stack([]))).toBeNull();
    expect(stackPlan(stack([member('a', 1, 2), member('b', 1, 2, 'day')]))).toBeNull();
  });

  it('opens the guide with the stacks that change most', () => {
    const plans = [
      stackPlan(stack([member('a', 1, 2)], 'Calmo'))!,
      stackPlan(stack([member('a', 1, 2), member('b', 3, 9)], 'Vivo'))!,
    ];
    expect(movingPlans(plans, 1).map(({ name }) => name)).toEqual(['Vivo']);
  });

  it('sets the weeks of a supply beside the joined weeks of the others (005/AC-028.11)', () => {
    const [plan, ...rest] = entryPlans([
      stack([member('dim', 9, 12), member('a', 1, 4), member('b', 5, 8), member('c', 11, 12)]),
      // No ruler, no cited supply, and a supply without weeks: none of them is drawn.
      stack([member('dim', 1, 2), member('b', 1, 2, 'day')]),
      stack([member('a', 1, 4)]),
      stack([member('dim', null, null), member('a', 1, 4)]),
    ], new Set(['dim']));
    expect(rest).toEqual([]);
    expect(plan).toMatchObject({ length: 12, others: [[1, 8], [11, 12]] });
    expect(plan!.entries.map(({ slug, times }) => [slug, times])).toEqual([['dim', [[9, 12]]]]);
    expect(entryPlans([
      stack([member('dim', 9, 12), member('a', 1, 4)]),
    ], new Set(['dim']), 'pt')[0]?.href).toBe('/pt/stacks/s');
    // A compound without weeks stays the whole time.
    const [whole] = entryPlans([
      stack([member('dim', 1, 4), member('a', null, null)]),
    ], new Set(['dim']));
    expect(whole!.others).toEqual([[1, 4]]);
  });
});

describe('the plate (005/FR-028, FR-029)', () => {
  const food = (id: string, protein: number | null): PublicFoodSummary => ({
    id,
    namePt: id,
    nameEn: null,
    category: protein && protein > 10 ? 'Carnes' : 'Frutas',
    macros: protein === null ? null : {
      calories: 100, protein, carbohydrate: 10.25, fat: 1,
    },
    scientificName: null,
    glycemicIndex: null,
    aliases: [],
    diets: [],
  });
  const bank = [food('maçã', 1), food('frango', 31), food('sem dado', null), food('uva', 1)];

  it('005/AC-029.6 keeps a food without macros selectable without fabricating values', () => {
    const missing = { ...bank[0]!, id: 'missing-values', macros: null };
    const listed = boardFoods([missing], 'pt');
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: 'missing-values', macros: null });
  });

  it('takes only the foods with every macronutrient, and adds 100 g of each', () => {
    const foods = plateFoods(bank);
    expect(foods.map(({ name }) => name)).toEqual(['maçã', 'frango', 'uva']);
    expect(plateTotal(foods)).toEqual({
      calories: 300, protein: 33, carbohydrate: 30.8, fat: 3,
    });
    expect(plateTotal([]).calories).toBe(0);
    expect(shelfFoods(foods).map(({ name }) => name)).toEqual(['frango', 'maçã', 'uva']);
    expect(shelfFoods(foods.map((own) => ({ ...own, category: 'Doces' })), 1)).toHaveLength(1);
    expect(richest(foods, 'protein', 2).map(({ name }) => name)).toEqual(['frango', 'maçã']);
  });

  it('keeps every column inside the plate', () => {
    const heavy = {
      calories: 900, protein: 130, carbohydrate: -1, fat: 61,
    };
    expect(plateFull(heavy)).toBe(180);
    expect(plateFull({ ...heavy, protein: 0, fat: 0 })).toBe(60);
    expect(plateProp(heavy, '#fff')).toMatchObject({ protein: 1, carbohydrate: 0, fat: 0.61 });
  });

  it('compares two foods by the part of each macronutrient (005/FR-029)', () => {
    const column = (protein: number, carbohydrate: number, fat: number) => {
      const macros = {
        calories: 0, protein, carbohydrate, fat,
      };
      return plateProp(macros, '#fff', macroTotal(macros));
    };
    // 26 g of protein never draws a shorter column than 20 g with the same kind of food.
    expect(column(20, 4, 4)).toMatchObject({ protein: 20 / 28, carbohydrate: 4 / 28, fat: 4 / 28 });
    expect(column(26, 0, 5)).toMatchObject({ protein: 26 / 31, carbohydrate: 0, fat: 5 / 31 });
    expect(column(0, 0, 0)).toMatchObject({ protein: 0, carbohydrate: 0, fat: 0 });
  });

  it('writes the name and the grams of each macronutrient over its column (005/FR-029)', () => {
    const macros = {
      calories: 153, protein: 26.5, carbohydrate: 0, fat: 5,
    };
    expect(labelled(plateProp(macros, '#fff'), macros)).toMatchObject({
      labels: { protein: ['Proteína', '26,5 g'], carbohydrate: ['Carboidrato', '0 g'], fat: ['Gordura', '5 g'] },
    });
    const bar = { kind: 'bar', color: '#fff', plates: [] } as const;
    expect(labelled({ ...bar, plates: [] }, macros)).toEqual({ ...bar, plates: [] });
  });

  it('opens one stall for each category, the fullest first', () => {
    expect(stalls(bank)).toEqual([{ category: 'Frutas', count: 3 }, { category: 'Carnes', count: 1 }]);
  });
});

describe('the body and the bar (005/FR-028 to FR-030)', () => {
  it('finds the group of a published muscle in both languages', () => {
    expect([muscleOf('Quadríceps'), muscleOf('back'), muscleOf('pescoço'), muscleOf(null)])
      .toEqual(['legs', 'back', null, null]);
    expect([equipmentLabel('barbell'), equipmentLabel('Trenó'), equipmentLabel(null)])
      .toEqual(['Barra', 'Trenó', '']);
  });

  it('groups the exercises by the body, and keeps the ones without a place', () => {
    const groups = bodyGroups(bodyExercises({
      robots: 'noindex',
      exercises: [
        {
          name: 'Supino', normalizedName: 'supino reto', primaryMuscle: 'chest', equipment: 'barbell',
        },
        {
          name: 'Novo', normalizedName: 'novo', primaryMuscle: null, equipment: null,
        },
      ],
    }));
    expect(groups.map(({ label }) => label)).toEqual(['Peito', 'Outros']);
    expect(groups[0]!.exercises[0]).toMatchObject({ href: '/exercicios/supino%20reto', equipment: 'Barra' });
  });

  it('loads one plate for each set', () => {
    const line = {
      exerciseName: 'x', repLow: 5, repHigh: 5, restSeconds: 90,
    };
    const bar = dayBar({ label: 'A', lines: [{ ...line, setCount: 3 }, { ...line, setCount: 2 }] }, '#fff');
    expect(bar.kind === 'bar' && new Set(bar.plates).size).toBe(2);
    expect(bar.kind === 'bar' && bar.plates).toHaveLength(5);
    const program = programBar({ volume: { days: 2, sets: 6 } }, '#fff');
    expect(program?.kind === 'bar' && program.plates).toHaveLength(6);
    expect(programBar({ volume: null }, '#fff')).toBeNull();
    expect(programBar({ volume: { days: 0, sets: 0 } }, '#fff')).toBeNull();
    expect([restLabel(150), restLabel(60), restLabel(45), restLabel(0)])
      .toEqual(['2 min 30 s', '1 min', '45 s', '0 s']);
  });
});
