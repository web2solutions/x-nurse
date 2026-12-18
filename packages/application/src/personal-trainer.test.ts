import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import type { PlanAnswers } from '@x-nurse/domain';
import PersonalTrainer from './personal-trainer';
import type { Clock } from './ports';
import {
  FakeCatalogStore, FakeRoutineStore, FakeSessionStore, fixedIds,
} from './training-fakes';
import type { CatalogEntry, SetRecord, TrainingSessionRecord } from './training-ports';

type Raw = Omit<CatalogEntry, 'name' | 'primaryMuscle'> & {
  namePt: string; primaryMuscle: CatalogEntry['primaryMuscle'];
};

const raw = JSON.parse(readFileSync(
  new URL('../../adapters/data/exercises.json', import.meta.url),
  'utf8',
)) as { exercises: Raw[] };
const entries: CatalogEntry[] = raw.exercises.map(({ namePt, ...entry }) => (
  { ...entry, name: namePt }
));

const MEMBER = '00000000-0000-4000-8000-0000000000aa';
const OTHER = '00000000-0000-4000-8000-0000000000bb';
const answers: PlanAnswers = {
  goal: 'hypertrophy', daysPerWeek: 4, sessionMinutes: 60, equipment: 'gym', level: 'intermediate',
};

const setup = (now = '2026-12-18T12:00:00Z') => {
  const routines = new FakeRoutineStore();
  const sessions = new FakeSessionStore();
  let instant = new Date(now);
  const clock: Clock = { now: () => instant };
  const weights = {
    readings: async () => [
      { localDay: '2026-09-01', weightKg: 90 }, { localDay: '2026-12-01', weightKg: 84 },
    ],
  };
  const trainer = new PersonalTrainer({
    catalog: new FakeCatalogStore(entries),
    routines,
    sessions,
    weights,
    clock,
    ids: fixedIds(),
    localDay: (at) => at.toISOString().slice(0, 10),
  });
  return {
    trainer, routines, sessions, move: (at: string) => { instant = new Date(at); },
  };
};

const session = (
  id: number,
  localDay: string,
  sets: Partial<SetRecord>[],
  patch: Partial<TrainingSessionRecord> = {},
): TrainingSessionRecord => {
  const sessionId = `00000000-0000-4000-9000-${String(id).padStart(12, '0')}`;
  return {
    id: sessionId,
    memberId: MEMBER,
    status: 'completed',
    localDay,
    routineId: null,
    routineDayId: null,
    routineTitle: null,
    updatedAt: new Date(`${localDay}T10:00:00Z`),
    completedAt: new Date(`${localDay}T10:00:00Z`),
    sets: sets.map((set, index) => ({
      id: `${sessionId}-${index}`,
      sessionId,
      position: index + 1,
      exerciseName: 'Supino reto',
      primaryMuscle: 'chest',
      loadKg: 100,
      reps: 5,
      kind: 'work',
      rpe: 8,
      supersetGroup: null,
      restSeconds: null,
      plates: null,
      ...set,
    })),
    ...patch,
  };
};

describe('PersonalTrainer plan (016/FR-005 to FR-009)', () => {
  it('previews the generated week and refuses answers out of range', async () => {
    const { trainer } = setup();
    const week = await trainer.preview(answers);
    expect(week).toHaveLength(4);
    expect(await trainer.preview({ ...answers, daysPerWeek: 9 })).toBeNull();
    expect(await trainer.catalog()).toHaveLength(entries.length);
  });

  it('AC-008.1: saves one routine day per plan day with the answers, and replaces the old plan', async () => {
    const { trainer, routines } = setup();
    const first = await trainer.savePlan(MEMBER, answers, []);
    expect(first.status).toBe('ok');
    if (first.status !== 'ok') return;
    expect(first.value.days).toHaveLength(4);
    expect(first.value.title).toBe('Hipertrofia · 4 dias');
    expect(first.value.days[0]?.lines[0]).toMatchObject({
      exerciseName: 'Supino reto', setCount: 4, repLow: 8, repHigh: 12, restSeconds: 90, targetLoadKg: null,
    });
    const second = await trainer.savePlan(MEMBER, { ...answers, goal: 'strength', daysPerWeek: 3 }, []);
    expect(second.status).toBe('ok');
    const stored = routines.stored();
    expect(stored).toHaveLength(2);
    expect(await routines.activations(MEMBER)).toEqual([
      { routineId: first.value.id, startedAt: new Date('2026-12-18T12:00:00Z'), endedAt: new Date('2026-12-18T12:00:00Z') },
      { routineId: second.status === 'ok' ? second.value.id : '', startedAt: new Date('2026-12-18T12:00:00Z'), endedAt: null },
    ]);
    expect((await trainer.plan(MEMBER))?.plan?.goal).toBe('strength');
    expect(await trainer.plan(OTHER)).toBeNull();
  });

  it('AC-007.1: applies a swap only to an alternative of the same pattern and muscle', async () => {
    const { trainer } = setup();
    const choices = await trainer.alternatives('supino-reto', 'gym');
    expect(choices).toContain('supino-reto-halteres');
    const swapped = await trainer.savePlan(MEMBER, answers, [{ day: 0, position: 0, slug: 'supino-reto-halteres' }]);
    expect(swapped.status === 'ok' && swapped.value.days[0]?.lines[0]?.exerciseName)
      .toBe('Supino reto com halteres');
    expect(await trainer.savePlan(MEMBER, answers, [{ day: 0, position: 0, slug: 'agachamento' }]))
      .toEqual({ status: 'invalid', fields: ['swaps.0'] });
    expect(await trainer.savePlan(MEMBER, answers, [{ day: 9, position: 0, slug: 'agachamento' }]))
      .toEqual({ status: 'invalid', fields: ['swaps.0'] });
    expect(await trainer.savePlan(MEMBER, { ...answers, level: 'pro' as 'beginner' }, []))
      .toEqual({ status: 'invalid', fields: ['answers'] });
  });

  it('AC-009.1: changes a line with steppers, swaps, and moves, within range', async () => {
    const { trainer } = setup();
    const saved = await trainer.savePlan(MEMBER, answers, []);
    if (saved.status !== 'ok') throw new Error('plan');
    const [first, second] = saved.value.days[0]?.lines ?? [];
    if (!first || !second) throw new Error('lines');
    const numbers = {
      kind: 'numbers', setCount: 5, repLow: 6, repHigh: 10, restSeconds: 120,
    } as const;
    const more = await trainer.changeLine(MEMBER, first.id, numbers);
    expect(more.status === 'ok' && more.value.days[0]?.lines[0]?.setCount).toBe(5);
    expect(await trainer.changeLine(MEMBER, first.id, { ...numbers, setCount: 0, repHigh: 4 }))
      .toEqual({ status: 'invalid', fields: ['setCount', 'repHigh'] });
    expect(await trainer.changeLine(MEMBER, first.id, { ...numbers, restSeconds: 1.5 }))
      .toEqual({ status: 'invalid', fields: ['restSeconds'] });

    const swap = await trainer.changeLine(MEMBER, first.id, { kind: 'swap', slug: 'flexao' });
    expect(swap.status === 'ok' && swap.value.days[0]?.lines[0]?.exerciseName).toBe('Flexão de braço');
    expect(await trainer.changeLine(MEMBER, first.id, { kind: 'swap', slug: 'agachamento' }))
      .toEqual({ status: 'invalid', fields: ['slug'] });

    const moved = await trainer.changeLine(MEMBER, first.id, { kind: 'move', direction: 'down' });
    expect(moved.status === 'ok' && moved.value.days[0]?.lines[1]?.id).toBe(first.id);
    expect(await trainer.changeLine(MEMBER, second.id, { kind: 'move', direction: 'up' }))
      .toEqual({ status: 'invalid', fields: ['direction'] });
    expect(await trainer.changeLine(MEMBER, first.id, { kind: 'move', direction: 'up' }))
      .toMatchObject({ status: 'ok' });
    expect(await trainer.changeLine(OTHER, first.id, { kind: 'move', direction: 'up' }))
      .toEqual({ status: 'not_found' });
  });
});

describe('PersonalTrainer Today, evolution, performance (016/FR-010, FR-015 to FR-017)', () => {
  it('shows no plan before the wizard, with the week and records', async () => {
    const { trainer, sessions } = setup();
    await sessions.create(session(1, '2026-12-15', [{ loadKg: 100 }]));
    await sessions.create(session(2, '2026-12-16', [{ loadKg: 110 }]));
    const today = await trainer.today(MEMBER);
    expect(today.plan).toBeNull();
    expect(today.week.map((day) => day.status))
      .toEqual(['rest', 'done', 'done', 'rest', 'rest', 'rest', 'rest']);
    expect(today.week.map((day) => day.today))
      .toEqual([false, false, false, false, true, false, false]);
    expect(today.nextOn).toBeNull();
    expect(today.records).toEqual([{
      localDay: '2026-12-16', exerciseName: 'Supino reto', measure: 'load', estimateKg: 128.3,
    }]);
  });

  it('goes to the day after the last one done, and counts the streak of full weeks', async () => {
    const { trainer, sessions, move } = setup('2026-11-30T08:00:00Z');
    const saved = await trainer.savePlan(MEMBER, { ...answers, daysPerWeek: 2 }, []);
    if (saved.status !== 'ok') throw new Error('plan');
    const [dayA] = saved.value.days;
    expect((await trainer.today(MEMBER)).next?.id).toBe(dayA?.id);
    move('2026-12-18T12:00:00Z');
    const linked = { routineId: saved.value.id, routineDayId: dayA?.id ?? null };
    await sessions.create(session(1, '2026-12-01', [{}], linked));
    await sessions.create(session(2, '2026-12-03', [{}]));
    await sessions.create(session(3, '2026-12-08', [{}]));
    await sessions.create(session(4, '2026-12-10', [{}], linked));
    await sessions.create(session(5, '2026-12-15', [{}]));
    const today = await trainer.today(MEMBER);
    expect(today.next?.id).toBe(saved.value.days[1]?.id);
    expect(today.doneThisWeek).toBe(1);
    expect(today.streakWeeks).toBe(2);
    expect(today.plan?.answers?.daysPerWeek).toBe(2);
    expect(today.plan?.weekdays).toEqual([1, 4]);
    expect(today.week.map((day) => day.status))
      .toEqual(['missed', 'done', 'rest', 'missed', 'rest', 'rest', 'rest']);
    expect(today.plannedThisWeek).toBe(2);
    expect(today.trainsToday).toBe(false);
    expect(today.trainedToday).toBe(false);
    expect(today.nextOn).toBe('2026-12-21');
  });

  it('FR-010, FR-022: keeps the streak across a switch and plans this week from the switch day', async () => {
    const { trainer, sessions, move } = setup('2026-11-30T08:00:00Z');
    const first = await trainer.savePlan(MEMBER, { ...answers, daysPerWeek: 2 }, []);
    if (first.status !== 'ok') throw new Error('plan');
    await Promise.all(([[1, '2026-11-30'], [2, '2026-12-03'], [3, '2026-12-07'], [4, '2026-12-10']] as const)
      .map(([id, day]) => sessions.create(session(id, day, [{}]))));
    // Thursday: a five-day plan starts; only Thursday and Friday of this week are planned.
    move('2026-12-17T09:00:00Z');
    const second = await trainer.savePlan(MEMBER, { ...answers, daysPerWeek: 5 }, []);
    if (second.status !== 'ok') throw new Error('plan');
    await sessions.create(session(5, '2026-12-14', [{}]));
    await sessions.create(session(6, '2026-12-17', [{}]));
    move('2026-12-18T12:00:00Z');
    const before = await trainer.today(MEMBER);
    expect(before.plannedThisWeek).toBe(2);
    expect(before.streakWeeks).toBe(2);
    await sessions.create(session(7, '2026-12-18', [{}]));
    const after = await trainer.today(MEMBER);
    expect(after.trainedToday).toBe(true);
    expect(after.trainsToday).toBe(false);
    expect(after.streakWeeks).toBe(3);
  });

  it('AC-022.1, AC-022.2: names today\'s workout on a planned day and the next one on a rest day', async () => {
    const { trainer, sessions, move } = setup('2026-12-14T08:00:00Z');
    const saved = await trainer.savePlan(MEMBER, { ...answers, daysPerWeek: 3 }, []);
    if (saved.status !== 'ok') throw new Error('plan');
    const linked = { routineId: saved.value.id, routineDayId: saved.value.days[0]?.id ?? null };
    await sessions.create(session(1, '2026-12-14', [{}], linked));
    move('2026-12-18T12:00:00Z');
    const friday = await trainer.today(MEMBER);
    expect(friday.week.map((day) => day.status))
      .toEqual(['done', 'rest', 'missed', 'rest', 'planned', 'rest', 'rest']);
    expect(friday.trainsToday).toBe(true);
    expect(friday.nextOn).toBe('2026-12-18');
    expect(friday.next?.id).toBe(saved.value.days[1]?.id);
    expect(friday.plannedThisWeek).toBe(3);
    move('2026-12-19T12:00:00Z');
    const saturday = await trainer.today(MEMBER);
    expect(saturday.trainsToday).toBe(false);
    expect(saturday.nextOn).toBe('2026-12-21');
    expect(saturday.week[4]?.status).toBe('missed');
  });

  it('AC-024.1: reads body-weight records in reps', async () => {
    const { trainer, sessions } = setup();
    await sessions.create(session(1, '2026-12-14', [{ exerciseName: 'Barra fixa', loadKg: 58, reps: 8 }]));
    await sessions.create(session(2, '2026-12-16', [{ exerciseName: 'Barra fixa', loadKg: 58, reps: 10 }]));
    await sessions.create(session(3, '2026-12-17', [{ exerciseName: 'Barra fixa assistida', loadKg: 30, reps: 8 }]));
    await sessions.create(session(4, '2026-12-18', [{ exerciseName: 'Barra fixa assistida', loadKg: 20, reps: 9 }]));
    const { records } = await trainer.today(MEMBER);
    expect(records).toEqual([
      {
        localDay: '2026-12-18', exerciseName: 'Barra fixa assistida', measure: 'reps', reps: 9,
      },
      {
        localDay: '2026-12-16', exerciseName: 'Barra fixa', measure: 'reps', reps: 10,
      },
    ]);
    expect(PersonalTrainer.measureOf(null, 'Exercício novo')).toBe('load');
    expect(PersonalTrainer.measureOf({ equipment: 'band' }, 'Remada')).toBe('reps');
  });

  it('AC-016.1: reads the period with gaps, means without them, and body weight', async () => {
    const { trainer, sessions } = setup();
    await trainer.savePlan(MEMBER, answers, []);
    await sessions.create(session(1, '2026-11-30', [{ loadKg: 100 }, { loadKg: 20, kind: 'warm-up' }]));
    await sessions.create(session(2, '2026-12-16', [{ loadKg: 105, rpe: null }]));
    await sessions.create(session(3, '2026-06-01', [{ loadKg: 50 }]));
    const view = await trainer.evolution(MEMBER, 4);
    expect(view.period).toEqual({ from: '2026-11-23', to: '2026-12-20', weeks: 4 });
    expect(view.weeks.map((row) => row.sessions)).toEqual([0, 1, 0, 1]);
    expect(view.means.sessions).toBe(1);
    expect(view.means.tonnageKg).toBe(512.5);
    expect(view.bodyWeight).toEqual([{ localDay: '2026-12-01', weightKg: 84 }]);
    expect(view.goal).toBe('hypertrophy');
    expect(view.plannedPerWeek).toBe(4);
    expect(view.weeklySetRange).toEqual({ low: 10, high: 20 });
    expect(view.records).toHaveLength(1);
  });

  it('AC-016.1: reads a period with no plan as no goal, no range, and no planned days', async () => {
    const { trainer } = setup();
    const view = await trainer.evolution(MEMBER, 12);
    expect(view).toMatchObject({ goal: null, weeklySetRange: null, plannedPerWeek: null });
    expect(view.weeks).toHaveLength(12);
  });

  it('AC-017.1: lists the plateau, the muscles below range, balance, and consistency', async () => {
    const { trainer, sessions } = setup();
    await trainer.savePlan(MEMBER, answers, []);
    const loads = [100, 105, 105, 105, 105];
    await Promise.all(loads.map((load, index) => sessions.create(
      session(index + 1, `2026-12-${String(index * 2 + 8).padStart(2, '0')}`, [{ loadKg: load }]),
    )));
    const facts = await trainer.performance(MEMBER, 4);
    expect(facts).toContainEqual({
      kind: 'plateau', exerciseName: 'Supino reto', sessions: 3, bestKg: 122.5,
    });
    expect(facts.some((fact) => fact.kind === 'below-range' && fact.muscle === 'back')).toBe(true);
    expect(facts).toContainEqual(expect.objectContaining({ kind: 'balance', push: 5, pull: 0 }));
    expect(facts).toContainEqual({
      kind: 'consistency', done: 5, planned: 16, percent: 31,
    });
    const empty = setup();
    expect(await empty.trainer.performance(OTHER, 12)).toEqual([]);
  });
});

describe('PersonalTrainer plans (016/FR-020 to FR-022)', () => {
  it('AC-020.1: lists, activates, archives, and reactivates plans, one active at a time', async () => {
    const { trainer, routines, move } = setup('2026-12-01T12:00:00Z');
    const first = await trainer.savePlan(MEMBER, answers, []);
    if (first.status !== 'ok') throw new Error('plan');
    move('2026-12-08T12:00:00Z');
    const second = await trainer.savePlan(MEMBER, { ...answers, goal: 'strength', daysPerWeek: 3 }, []);
    if (second.status !== 'ok') throw new Error('plan');
    await routines.save({
      id: 'own-1', memberId: MEMBER, title: 'Minha rotina', createdAt: new Date('2026-12-09T12:00:00Z'), origin: 'own', days: [],
    });
    move('2026-12-18T12:00:00Z');
    let plans = await trainer.plans(MEMBER);
    expect(plans.map((plan) => [plan.title, plan.active])).toEqual([
      ['Força · 3 dias', true], ['Minha rotina', false], ['Hipertrofia · 4 dias', false],
    ]);
    expect(plans[0]).toMatchObject({
      origin: 'wizard', weekdays: [1, 3, 5], firstDay: '2026-12-08', lastDay: '2026-12-18', sessionsPlanned: 5,
    });
    // The switch day belongs to the new plan, so the first plan ends the day before.
    expect(plans[2]).toMatchObject({ firstDay: '2026-12-01', lastDay: '2026-12-07', sessionsPlanned: 4 });
    expect(await trainer.activate(MEMBER, first.value.id)).toEqual({ status: 'ok' });
    expect((await trainer.plan(MEMBER))?.id).toBe(first.value.id);
    expect(await trainer.archive(MEMBER, first.value.id)).toEqual({ status: 'ok' });
    expect(await trainer.plan(MEMBER)).toBeNull();
    plans = await trainer.plans(MEMBER);
    expect(plans.at(-1)).toMatchObject({ id: first.value.id, active: false });
    expect(plans.at(-1)?.archivedAt).toEqual(new Date('2026-12-18T12:00:00Z'));
    expect(await trainer.activate(MEMBER, first.value.id)).toEqual({ status: 'ok' });
    expect((await trainer.plans(MEMBER))[0])
      .toMatchObject({ id: first.value.id, active: true, archivedAt: null });
    expect(await trainer.activate(OTHER, first.value.id)).toEqual({ status: 'not_found' });
    expect(await trainer.archive(OTHER, first.value.id)).toEqual({ status: 'not_found' });
    expect(await trainer.archive(MEMBER, second.value.id)).toEqual({ status: 'ok' });
    expect((await trainer.plan(MEMBER))?.id).toBe(first.value.id);
  });

  it('FR-022: sets weekdays by tapping and refuses invalid ones', async () => {
    const { trainer } = setup();
    const saved = await trainer.savePlan(MEMBER, answers, []);
    if (saved.status !== 'ok') throw new Error('plan');
    expect(await trainer.setWeekdays(MEMBER, saved.value.id, [6, 2])).toEqual({ status: 'ok' });
    expect((await trainer.today(MEMBER)).plan?.weekdays).toEqual([2, 6]);
    expect(await trainer.setWeekdays(MEMBER, saved.value.id, [0])).toEqual({ status: 'invalid', fields: ['weekdays'] });
    expect(await trainer.setWeekdays(MEMBER, saved.value.id, null)).toEqual({ status: 'ok' });
    expect((await trainer.today(MEMBER)).plan?.weekdays).toEqual([1, 2, 4, 5]);
    expect(await trainer.setWeekdays(OTHER, saved.value.id, [1])).toEqual({ status: 'not_found' });
  });

  it('AC-021.1: reads a plan\'s statistics from its own sessions and stretches', async () => {
    const { trainer, sessions, move } = setup('2026-11-30T12:00:00Z');
    const old = await trainer.savePlan(MEMBER, { ...answers, daysPerWeek: 3 }, []);
    if (old.status !== 'ok') throw new Error('plan');
    const linked = { routineId: old.value.id, routineDayId: old.value.days[0]?.id ?? null };
    await sessions.create(session(1, '2026-11-30', [{ loadKg: 100 }, { loadKg: 100, reps: 6 }], linked));
    await sessions.create(session(2, '2026-12-02', [{ loadKg: 105 }], linked));
    await sessions.create(session(3, '2026-12-07', [{ loadKg: 110 }], linked));
    await sessions.create(session(4, '2026-12-08', [{ loadKg: 60 }]));
    move('2026-12-09T12:00:00Z');
    await trainer.savePlan(MEMBER, answers, []);
    move('2026-12-18T12:00:00Z');
    const stats = await trainer.planStats(MEMBER, old.value.id);
    expect(stats?.plan).toMatchObject({
      active: false, firstDay: '2026-11-30', lastDay: '2026-12-08', sessionsDone: 3, sessionsPlanned: 4,
    });
    // Wednesday 9 is the switch day: it belongs to the new plan, never to both.
    expect(stats?.adherence).toEqual([
      { weekStart: '2026-11-30', done: 2, planned: 3 },
      { weekStart: '2026-12-07', done: 1, planned: 1 },
    ]);
    expect(stats?.tonnageKg).toBe(2175);
    expect(stats?.workSets).toBe(4);
    expect(stats?.setsByMuscle).toEqual({ chest: 4 });
    expect(stats?.trends[0]?.points).toHaveLength(3);
    expect(stats?.records.map((record) => record.localDay)).toEqual(['2026-12-07', '2026-12-02']);
    expect(await trainer.planStats(OTHER, old.value.id)).toBeNull();
  });
});
