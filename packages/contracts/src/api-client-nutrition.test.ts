import { describe, expect, it } from 'bun:test';
import ApiClient from './api-client';
import { confirmFoodFieldSchema, provenanceSchema } from './nutrition';

const food = {
  id: 'f1',
  namePt: 'Arroz',
  nameEn: null,
  category: 'Grãos',
  retired: false,
  flags: [],
  servingUnit: 'g',
  servingSizeGrams: 100,
  servingMarkedDefault: false,
  snapshotServingUnit: 'g',
  snapshotServingSizeGrams: 100,
  confirmedFields: ['calories'],
  snapshot: { calories: 100 },
  working: { calories: 100 },
  glycemicIndex: null,
};

const entry = {
  id: 'e1',
  foodId: 'f1',
  foodName: 'Arroz',
  grams: 100,
  nutrients: { calories: 100, protein: 2 },
  ownFoodId: null,
  category: 'Grãos',
  glycemicIndex: null,
  mealSlot: null,
  eatenAt: null,
};

const settings = {
  factor: 1.2,
  factorEdited: false,
  goal: 'maintain',
  adjustmentKcal: 0,
  proteinRatePerKg: 1.8,
  fatShare: 0.25,
};

const profile = {
  biologicalSex: 'male' as const,
  birthDay: '1996-01-01',
  heightCm: 180,
  activity: 'moderate' as const,
};

type Call = { url: string; method: string; auth: string | null; body: unknown };

/** A client whose fetch records each call and answers from the queue. */
function client(answers: [number, unknown][]) {
  const calls: Call[] = [];
  const api = new ApiClient('http://api.test', async (url, init) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method: init?.method ?? 'GET',
      auth: headers.get('authorization'),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    const [status, body] = answers.shift()!;
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  });
  return { api, calls };
}

describe('api client nutrition calls (008/T-103)', () => {
  it('sends the member token to the diary, settings, profile, and measurement routes', async () => {
    const { api, calls } = client([
      [200, { foods: [food] }],
      [200, { localDay: '2026-12-07', entries: [entry] }],
      [200, { localDay: '2026-12-07', entries: [] }],
      [201, entry],
      [200, entry],
      [204, null],
      [200, { localDay: '2026-12-06', entries: [entry] }],
      [200, {
        settings, profile, weightKg: 80, weightDay: '2026-12-06', weightSource: 'training', basalRate: 1780, missing: [], target: null,
      }],
      [200, settings],
      [200, settings],
      [200, profile],
      [200, profile],
      [200, { localDay: '2026-12-07', values: {}, manualBodyFatPercent: null }],
      [200, { localDay: '2026-12-06', values: {}, manualBodyFatPercent: null }],
      [200, { localDay: '2026-12-07', values: {}, manualBodyFatPercent: null }],
      [200, { results: [{ formula: 'manual', percent: 18, leanMassKg: null }] }],
      [200, {
        diary: [],
        settings,
        measurements: [],
        ownFoods: [],
        favorites: [],
        avoided: [],
        measures: [],
        savedMeals: [],
        water: [],
        waterGoalMl: null,
        weightGoal: null,
        assessment: null,
        plan: {
          items: [], outcomes: [], dishes: [], shopping: [],
        },
        marks: [],
        checkIns: [],
        reminders: null,
        professionalAccess: { grants: [], reads: [] },
        targets: [],
        dietChoice: { dietSlug: null, fastingWindow: null, fastingLowDays: [] },
        recipeDiets: [],
      }],
      [204, null],
    ]);

    expect(await api.nutritionFoods('tok', 'arro')).toEqual([food]);
    expect((await api.nutritionDiary('tok'))[0]).toEqual(entry);
    expect(await api.nutritionDiary('tok', '2026-12-07')).toEqual([]);
    expect(await api.logDiaryEntry('tok', { foodId: 'f1', quantity: 100, unit: 'g' })).toEqual(entry);
    expect(await api.editDiaryEntry('tok', 'e1', { grams: 50 })).toEqual(entry);
    await api.deleteDiaryEntry('tok', 'e1', true);
    expect(await api.nutritionSharedDiary('tok', 'm2', '2026-12-06')).toEqual([entry]);
    expect((await api.nutritionTarget('tok')).basalRate).toBe(1780);
    expect((await api.nutritionSettings('tok')).factor).toBe(1.2);
    expect((await api.updateNutritionSettings('tok', { factor: 1.6 })).factor).toBe(1.2);
    expect((await api.nutritionProfile('tok')).heightCm).toBe(180);
    expect((await api.updateNutritionProfile('tok', profile)).biologicalSex).toBe('male');
    expect((await api.nutritionMeasurement('tok')).localDay).toBe('2026-12-07');
    expect((await api.nutritionMeasurement('tok', '2026-12-06')).localDay).toBe('2026-12-06');
    expect((await api.saveNutritionMeasurement('tok', { values: {} })).localDay).toBe('2026-12-07');
    expect((await api.nutritionBodyFat('tok'))[0]!.formula).toBe('manual');
    expect((await api.nutritionExport('tok')).settings?.factor).toBe(1.2);
    await api.deleteNutritionData('tok');

    expect(calls[0]).toMatchObject({
      url: 'http://api.test/v1/app/nutrition/foods?q=arro', method: 'GET', auth: 'Bearer tok',
    });
    expect(calls[1]!.url).toBe('http://api.test/v1/app/nutrition/diary');
    expect(calls[2]!.url).toBe('http://api.test/v1/app/nutrition/diary?day=2026-12-07');
    expect(calls[3]).toMatchObject({
      url: 'http://api.test/v1/app/nutrition/diary',
      method: 'POST',
      body: { foodId: 'f1', quantity: 100, unit: 'g' },
    });
    expect(calls[4]).toMatchObject({
      url: 'http://api.test/v1/app/nutrition/diary/e1', method: 'PATCH', body: { grams: 50 },
    });
    expect(calls[5]!.method).toBe('DELETE');
    expect(calls[6]!.url).toBe('http://api.test/v1/app/nutrition/shared/m2/diary?day=2026-12-06');
    expect(calls[9]!.method).toBe('PUT');
    expect(calls[11]!.method).toBe('PUT');
    expect(calls[13]!.url).toBe('http://api.test/v1/app/nutrition/measurements?day=2026-12-06');
    expect(calls[14]!.method).toBe('PUT');
    expect(calls[17]!.method).toBe('DELETE');
  });

  it('sends the member token to the day, meal, shelf, and water routes (014)', async () => {
    const amounts = {
      calories: 0, protein: 0, carbohydrate: 0, fat: 0,
    };
    const day = {
      localDay: '2026-12-17',
      today: '2026-12-17',
      entries: [entry],
      consumed: amounts,
      target: null,
      left: null,
      missing: ['weight'],
      weight: null,
      nutrients: [],
      water: { totalMl: 0, goalMl: null, lastId: null },
      week: [],
      previous: { lunch: '2026-12-16' },
      plan: [],
      checkIn: null,
    };
    const own = {
      foodId: null,
      ownFoodId: 'o1',
      name: 'Barra',
      brand: null,
      category: null,
      serving: null,
      per100: {},
      glycemicIndex: null,
      label: { barcode: '7891000315507', savedAt: '2026-12-19T10:00:00.000Z' },
    };
    const measure = {
      id: '00000000-0000-4000-8000-000000000005', foodId: null, ownFoodId: 'o1', label: 'filé', grams: 110, source: null,
    };
    const { api, calls } = client([
      [200, { foods: [] }],
      [200, day],
      [200, day],
      [201, { localDay: '2026-12-17', entries: [entry] }],
      [201, { logged: 2, ids: ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'], skipped: ['Barra'] }],
      [200, {
        recent: [], favorites: [own], avoided: [], savedMeals: [], ownFoods: [own], measures: [],
      }],
      [201, own],
      [200, own],
      // Own food deleted, favorite, and avoided.
      ...Array.from({ length: 3 }, (): [number, unknown] => [204, null]),
      [201, measure],
      [204, null],
      [201, { id: '00000000-0000-4000-8000-000000000003' }],
      [200, { id: '00000000-0000-4000-8000-000000000003' }],
      [200, { diets: ['vegana'], planned: [] }],
      [201, { id: '00000000-0000-4000-8000-000000000004' }],
      [200, { millilitres: 250 }],
      [204, null],
    ]);
    const label = {
      name: 'Barra',
      brand: null,
      portionGrams: 40,
      values: {
        ...amounts, fiber: null, sodium: null, calcium: null,
      },
    };
    await api.nutritionFoods('tok', 'a', 'Grãos');
    expect((await api.nutritionDay('tok')).previous.lunch).toBe('2026-12-16');
    await api.nutritionDay('tok', '2026-12-16');
    expect(await api.logMeal('tok', {
      localDay: '2026-12-17', mealSlot: 'lunch', eatenAt: null, items: [],
    })).toEqual([entry]);
    expect((await api.copyDiary('tok', {
      fromDay: '2026-12-16', toDay: '2026-12-17', mealSlot: null,
    })).skipped).toEqual(['Barra']);
    expect((await api.foodShelf('tok')).favorites).toEqual([own]);
    expect(await api.saveOwnFood('tok', label)).toEqual(own);
    await api.saveOwnFood('tok', label, 'o1');
    await api.deleteOwnFood('tok', 'o1');
    await api.setFavoriteFood('tok', { foodId: 'f1', ownFoodId: null, favorite: true });
    await api.setAvoidedFood('tok', { foodId: 'f1', ownFoodId: null, avoided: true });
    expect(await api.addFoodMeasure('tok', {
      foodId: 'f1', ownFoodId: null, label: 'filé', grams: 110,
    })).toEqual(measure);
    await api.deleteFoodMeasure('tok', 'm1');
    expect(await api.saveMeal('tok', { name: 'Almoço', yieldPortions: null, items: [] }))
      .toBe('00000000-0000-4000-8000-000000000003');
    await api.saveMeal('tok', { name: 'Bolo', yieldPortions: 8, items: [] }, 's1');
    expect(await api.deleteSavedMeal('tok', 's1')).toEqual({ diets: ['vegana'], planned: [] });
    expect(await api.addWater('tok', { localDay: '2026-12-17', millilitres: 250 }))
      .toBe('00000000-0000-4000-8000-000000000004');
    expect(await api.removeWater('tok', 'w1')).toBe(250);
    await api.setWaterGoal('tok', 2500);

    expect(calls.map(({ method, url }) => (
      `${method} ${decodeURIComponent(url.replace('http://api.test/v1/app/nutrition/', ''))}`
    ))).toEqual([
      'GET foods?q=a&category=Grãos',
      'GET day',
      'GET day?day=2026-12-16',
      'POST diary/meals',
      'POST diary/copies',
      'GET shelf',
      'POST own-foods',
      'PUT own-foods/o1',
      'DELETE own-foods/o1',
      'PUT favorites',
      'PUT avoided',
      'POST measures',
      'DELETE measures/m1',
      'POST saved-meals',
      'PUT saved-meals/s1',
      'DELETE saved-meals/s1',
      'POST water',
      'DELETE water/w1',
      'PUT goals',
    ]);
    expect(calls.every((call) => call.auth === 'Bearer tok')).toBe(true);
    expect(calls.at(-1)!.body).toEqual({ waterMl: 2500 });
  });

  it('previews a target and keeps the assessment (014/FR-040)', async () => {
    const answers = {
      history: '', allergies: 'Amendoim', restrictions: '', routine: '', reason: '',
    };
    const { api, calls } = client([
      [200, {
        settings, profile, weightKg: null, weightDay: null, weightSource: null, basalRate: null, missing: ['weight'], target: null,
      }],
      [200, { ...answers, updatedOn: null }],
      [200, { ...answers, updatedOn: '2026-12-17' }],
    ]);
    expect((await api.previewNutritionTarget('tok', { goal: 'lose-fat' })).missing).toEqual(['weight']);
    expect((await api.nutritionAssessment('tok')).allergies).toBe('Amendoim');
    expect((await api.saveNutritionAssessment('tok', answers)).updatedOn).toBe('2026-12-17');
    expect(calls.map(({ method, url, body }) => [method, url.replace('http://api.test', ''), body])).toEqual([
      ['POST', '/v1/app/nutrition/target/preview', { goal: 'lose-fat' }],
      ['GET', '/v1/app/nutrition/assessment', null],
      ['PUT', '/v1/app/nutrition/assessment', answers],
    ]);
  });

  it('records how a day went and the reminders (014/FR-060, FR-061)', async () => {
    const choices = {
      meals: {
        enabled: true,
        times: {
          breakfast: null, 'morning-snack': null, lunch: '12:30', 'afternoon-snack': null, dinner: null, supper: null,
        },
      },
      water: {
        enabled: false, start: '09:00', end: '19:00', everyMinutes: 120 as const,
      },
    };
    const checkIn = {
      localDay: '2026-12-17', hunger: 3, energy: null, digestion: null, sleepHours: 7.5, note: '',
    };
    const { api, calls } = client([[204, null], [200, choices], [200, choices]]);
    await api.saveCheckIn('tok', checkIn);
    expect(await api.nutritionReminders('tok')).toEqual(choices);
    expect(await api.saveNutritionReminders('tok', choices)).toEqual(choices);
    expect(calls.map(({ method, url, body }) => [method, url.replace('http://api.test', ''), body])).toEqual([
      ['PUT', '/v1/app/nutrition/check-ins', checkIn],
      ['GET', '/v1/app/nutrition/reminders', null],
      ['PUT', '/v1/app/nutrition/reminders', choices],
    ]);
  });

  it('plans a week and closes a meal (014/FR-041 to FR-044)', async () => {
    const macros = {
      calories: 0, protein: 0, carbohydrate: 0, fat: 0,
    };
    const day = '2026-12-18';
    const id = '11111111-1111-4111-8111-111111111111';
    const week = {
      today: day, days: [], adherence: { planned: 4, eaten: 3, days: 30 }, shopping: [],
    };
    const copied = { localDay: day, mealSlot: 'lunch' as const, items: [{ id, grams: 120 }] };
    const { api, calls } = client([
      [200, week], [200, week], [200, { items: [{ id, grams: 120 }] }],
      [200, { copied: [{ ...copied, before: null }] }], [204, null],
      [200, { portions: [{ id, grams: 120 }], planned: macros }],
      [204, null], [204, null], [204, null], [204, null],
    ]);
    expect((await api.nutritionPlan('tok')).adherence.eaten).toBe(3);
    await api.nutritionPlan('tok', day);
    const meal = { localDay: day, mealSlot: 'lunch' } as const;
    expect((await api.savePlannedMeal('tok', { ...meal, items: [] })).items)
      .toEqual([{ id, grams: 120 }]);
    expect((await api.copyPlan('tok', { pairs: [{ fromDay: day, toDay: '2026-12-19' }] })).copied)
      .toEqual([{ ...copied, before: null }]);
    await api.restorePlan('tok', { meals: [{ ...meal, items: [], expected: copied.items }] });
    expect((await api.adjustPlan('tok', { localDay: day, ids: [id] })).portions[0]!.grams).toBe(120);
    await api.savePlanPortions('tok', { localDay: day, portions: [{ id, grams: 120 }] });
    await api.closePlannedMeal('tok', { ...meal, outcome: 'eaten', eatenAt: null });
    await api.reopenPlannedMeal('tok', day, 'lunch');
    await api.tickShopping('tok', { localDay: day, key: id, ticked: true });
    const root = '/v1/app/nutrition/plan';
    expect(calls.map(({ method, url }) => [method, url.replace('http://api.test', '')])).toEqual([
      ['GET', root], ['GET', `${root}?day=${day}`], ['PUT', `${root}/meals`],
      ['POST', `${root}/copies`], ['PUT', `${root}/copies`], ['POST', `${root}/adjustments`], ['PUT', `${root}/portions`],
      ['POST', `${root}/outcomes`], ['DELETE', `${root}/outcomes/${day}/lunch`],
      ['PUT', `${root}/shopping`],
    ]);
  });

  it('reads a range and writes marks and the target weight (014)', async () => {
    const intake = {
      days: 0, mean: null, waterDays: 0, waterMl: null,
    };
    const evolution = {
      today: '2026-12-17',
      summary: {
        from: '2026-12-11',
        to: '2026-12-17',
        totalDays: 7,
        intake,
        adherence: { compared: 0, inside: 0 },
        weight: null,
        waistCm: null,
        plan: { planned: 0, eaten: 0 },
      },
      previous: null,
      days: [],
      weeks: [],
      weekdays: [],
      meals: [],
      weights: [],
      weightGoal: null,
      measurements: [],
      nutrients: [],
      referenceMissing: ['dateOfBirth'],
      variety: { entries: 0, foods: 0, groups: [] },
      expenditure: {
        kcal: null, loggedDays: 0, missingDays: 14, weightSpanDays: 0, missingWeightDays: 14,
      },
      marks: [{ kind: 'weight-goal', localDay: '2026-12-17', weightKg: 80 }],
      checkIns: [],
    };
    const { api, calls } = client([
      [200, evolution], [200, evolution], [201, { id: 'm1' }], [204, null], [204, null],
    ]);
    expect((await api.nutritionEvolution('tok', { days: 7 })).summary.totalDays).toBe(7);
    await api.nutritionEvolution('tok', { from: '2026-12-01', to: '2026-12-17' }, true);
    await api.addTimelineNote('tok', { localDay: '2026-12-17', text: 'Viagem' });
    await api.removeTimelineNote('tok', 'm1');
    await api.setWeightGoal('tok', null);
    expect(calls.map(({ method, url }) => (
      `${method} ${url.replace('http://api.test/v1/app/nutrition/', '')}`
    ))).toEqual([
      'GET evolution?days=7',
      'GET evolution?from=2026-12-01&to=2026-12-17&compare=1',
      'POST marks',
      'DELETE marks/m1',
      'PUT goals',
    ]);
    expect(calls.at(-1)!.body).toEqual({ weightKg: null });
  });

  it('sends the operator token to the admin food routes', async () => {
    const { api, calls } = client([
      [200, { foods: [food] }],
      [201, food],
      [200, food],
      [200, food],
      [200, {
        fields: [{
          field: 'calories',
          working: 100,
          snapshot: 90,
          confirmed: true,
          conflict: false,
          gap: false,
          confirmedBy: 'editor@example.com',
          confirmedAt: '2026-12-15T12:00:00.000Z',
          published: null,
        }],
        flags: [],
        estimates: [],
        servingMarkedDefault: false,
        origin: 'imported',
      }],
      [200, food],
      [200, food],
      [200, food],
      [200, food],
    ]);

    expect(await api.adminNutritionFoods('adm')).toEqual([food]);
    expect(await api.adminCreateFood('adm', {
      namePt: 'Arroz',
      nameEn: null,
      category: 'Grãos',
      servingUnit: 'g',
      servingSizeGrams: 100,
      nutrients: { calories: 100 },
    })).toEqual(food);
    expect(await api.adminEditFood('adm', 'f1', { namePt: 'Arroz novo' })).toEqual(food);
    expect(await api.adminRetireFood('adm', 'f1')).toEqual(food);
    expect((await api.adminFoodProvenance('adm', 'f1')).fields).toHaveLength(1);
    expect(await api.adminConfirmFoodField('adm', 'f1', { field: 'calories', chosen: 'working' })).toEqual(food);
    expect(await api.adminSubmitFoodEstimate('adm', 'f1', {
      nutrient: 'vitaminB9', value: 200, minimum: 100, maximum: 300,
    })).toEqual(food);
    expect(await api.adminAcceptFoodEstimate('adm', 'f1', 'vitaminB9')).toEqual(food);
    expect(await api.adminAcceptCalories('adm', 'f1', 80)).toEqual(food);

    expect(calls[0]).toMatchObject({
      url: 'http://api.test/v1/admin/nutrition/foods', auth: 'Bearer adm',
    });
    expect(calls[1]!.method).toBe('POST');
    expect(calls[2]!.method).toBe('PUT');
    expect(calls[3]!.url).toBe('http://api.test/v1/admin/nutrition/foods/f1/retire');
    expect(calls[4]!.url).toBe('http://api.test/v1/admin/nutrition/foods/f1/provenance');
    expect(calls[5]!.url).toBe('http://api.test/v1/admin/nutrition/foods/f1/confirm');
    expect(calls[6]!.url).toBe('http://api.test/v1/admin/nutrition/foods/f1/estimates');
    expect(calls[7]!.url).toBe('http://api.test/v1/admin/nutrition/foods/f1/estimates/vitaminB9/accept');
    expect(calls[8]).toMatchObject({
      url: 'http://api.test/v1/admin/nutrition/foods/f1/calories',
      method: 'POST',
      body: { calories: 80 },
    });
  });

  it('003/FR-031 identifies the selected contribution even when the number and rank agree', async () => {
    const sourceKey = '71359dc1-c89f-40a8-9234-6a3dec092b74';
    const option = {
      value: 47,
      rank: 'community' as const,
      source: 'Report B',
      sourceKey,
      importedAt: '2026-12-25T14:17:21.010Z',
      confirmed: false,
      selectable: true,
    };
    const provenance = {
      fields: [],
      flags: [],
      estimates: [],
      servingMarkedDefault: false,
      origin: 'imported' as const,
      glycemicOptions: [
        {
          ...option, source: 'Report A', sourceKey: '8cf17d0a-553f-4cd6-aa14-ab61443037dd', importedAt: null,
        },
        option,
      ],
    };
    const { api, calls } = client([[200, provenance], [200, food]]);
    expect(await api.adminFoodProvenance('adm', 'f1')).toEqual(provenance);
    const choice = {
      field: 'glycemicIndex',
      chosen: 'working' as const,
      glycemic: { value: option.value, rank: option.rank, sourceKey },
    };
    await api.adminConfirmFoodField('adm', 'f1', confirmFoodFieldSchema.parse(choice));
    expect(calls[1]).toMatchObject({ body: choice, auth: 'Bearer adm', method: 'POST' });
    expect(confirmFoodFieldSchema.safeParse({
      ...choice, glycemic: { value: option.value, rank: option.rank },
    }).success).toBe(true);
    expect(confirmFoodFieldSchema.safeParse({
      ...choice, glycemic: { ...choice.glycemic, sourceKey: 'example.test' },
    }).success).toBe(false);
    [{ sourceKey: undefined }, { importedAt: 'yesterday' }, { selectable: undefined }].forEach((change) => {
      expect(provenanceSchema.safeParse({
        ...provenance, glycemicOptions: [{ ...option, ...change }],
      }).success).toBe(false);
    });
  });

  it('008/AC-014.12 keeps public distinctions and drops private keys', async () => {
    const value = {
      namePt: 'Arroz',
      nameEn: null,
      category: 'Grãos',
      glycemicIndex: 49,
      glycemicCommunity: true,
      duplicateName: true,
    };
    const payload = {
      ...value, sourceKey: 'internal', glycemicOptions: [{ sourceKey: 'internal', source: 'Report B' }],
    };
    const { api } = client([
      [200, { foods: [{ ...payload, id: 'f1' }] }],
      [200, {
        ...payload, listed: true, noindex: false, nameGaps: [], fields: [],
      }],
    ]);
    const foods = await api.publicFoods();
    const item = await api.publicFoodPage('f1');
    [foods[0], item].forEach((reading) => {
      expect(reading).toMatchObject(value);
      expect(reading).not.toHaveProperty('sourceKey');
      expect(reading).not.toHaveProperty('glycemicOptions');
    });
  });

  it('reads the public food bank without a session', async () => {
    const row = {
      id: 'f1', namePt: 'Arroz', nameEn: null, category: 'Grãos' as const, macros: null,
    };
    const { api, calls } = client([[200, { foods: [row] }]]);
    expect(await api.publicFoods('arroz')).toEqual([{
      ...row, scientificName: null, glycemicIndex: null, aliases: [], diets: null,
    }]);
    expect(calls[0]!.url).toBe('http://api.test/v1/public/alimentos?q=arroz');
    expect(calls[0]!.auth).toBeNull();
  });

  it('reads the public food page, answers null on 404, and lists the sitemap', async () => {
    const page = {
      noindex: false,
      listed: true,
      namePt: 'Arroz',
      nameEn: null,
      nameGaps: [],
      category: 'Grãos',
      fields: [{
        field: 'calories',
        values: [{ kind: 'confirmed', value: 100 }],
        gap: false,
        conflict: false,
      }],
    };
    const { api, calls } = client([
      [200, page],
      [404, { code: 'not_found', fields: [] }],
      [200, { entries: ['/alimentos/f1'] }],
    ]);

    const opened = await api.publicFoodPage('f1');
    expect(opened?.namePt).toBe('Arroz');
    expect(opened?.diets).toBeNull();
    expect(await api.publicFoodPage('f2')).toBeNull();
    expect(await api.publicNutritionSitemap()).toEqual(['/alimentos/f1']);
    expect(calls[0]!.url).toBe('http://api.test/v1/public/alimentos/f1');
    expect(calls[0]!.auth).toBeNull();
    expect(calls[2]!.url).toBe('http://api.test/v1/public/nutrition/sitemap');
  });

  it('reads diet pages, copies a recipe, and saves the choice (020)', async () => {
    const recipe = {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      slug: 'vegana-meal-1',
      name: 'Arroz',
      occasion: 'meal' as const,
      yieldPortions: 2,
      diets: ['vegana' as const],
      calories: 100,
      protein: 2,
      carbohydrate: 20,
      fat: 1,
      phase: null,
      plate: [],
    };
    const detail = {
      ...recipe,
      steps: [{ text: 'Cozinhe.', minutes: 10 }],
      items: [{
        foodId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        foodName: 'Arroz',
        grams: 100,
        retired: false,
      }],
    };
    const { api, calls } = client([
      [200, {
        diets: [{
          slug: 'vegana', name: 'Vegana', summary: 'Sem animal.', dishes: [],
        }],
        choice: { dietSlug: null, fastingWindow: null, fastingLowDays: [] },
        suggestion: null,
        trainingToday: false,
        shortcut: [],
      }],
      [200, {
        slug: 'vegana',
        name: 'Vegana',
        summary: 'Sem animal.',
        body: 'Sem carne.',
        recipes: [recipe],
        menus: [],
        lowEnergyToday: false,
      }],
      [200, { recipes: [recipe], total: 1, next: null }],
      [200, { recipes: [recipe], total: 30, next: recipe.id }],
      [200, detail],
      [201, { id: 'ffffffff-ffff-4fff-8fff-ffffffffffff' }],
      [200, {}],
      [200, {}],
      [200, { meals: [{ id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', diets: ['vegana'] }] }],
      [200, {}],
    ]);

    expect((await api.nutritionDiets('tok')).diets[0]?.slug).toBe('vegana');
    expect((await api.nutritionDiet('tok', 'vegana')).name).toBe('Vegana');
    expect((await api.nutritionDietRecipes('tok')).recipes).toHaveLength(1);
    expect(await api.nutritionDietRecipes('tok', {
      diet: 'vegana', occasion: 'meal', q: 'Arroz', after: recipe.id, limit: 24,
    })).toMatchObject({ total: 30, next: recipe.id });
    expect((await api.nutritionDietRecipe('tok', recipe.id)).steps)
      .toEqual([{ text: 'Cozinhe.', minutes: 10 }]);
    expect((await api.copyDietRecipe('tok', recipe.id)).id)
      .toBe('ffffffff-ffff-4fff-8fff-ffffffffffff');
    await api.saveDietChoice('tok', { dietSlug: 'vegana', fastingWindow: null });
    await api.dismissDietSuggestion('tok');
    expect((await api.dietTags('tok')).meals).toHaveLength(1);
    await api.saveDietTags('tok', 'ffffffff-ffff-4fff-8fff-ffffffffffff', { diets: ['vegana'] });
    expect(calls[2]!.url).toBe('http://api.test/v1/app/nutrition/diet-recipes');
    expect(calls[3]!.url).toContain('diet=vegana');
    expect(calls[3]!.url).toContain(`after=${recipe.id}&limit=24`);
    expect(calls[5]!.method).toBe('POST');
    expect(calls[6]!.method).toBe('PUT');
  });

  it('rethrows non-404 failures of the public page readers', async () => {
    const api = new ApiClient('http://api.test', async () => {
      throw new TypeError('offline');
    });
    await expect(api.publicProgramPage('p1')).rejects.toThrow('offline');
    await expect(api.publicExercisePage('squat')).rejects.toThrow('offline');
    await expect(api.publicFoodPage('f1')).rejects.toThrow('offline');
  });
});
