import { describe, expect, it } from 'bun:test';
import TrainingPlan, {
  equipmentAllowed, equipmentSets, goals, levels, sessionLengths,
  type CatalogExercise, type PlanAnswers,
} from './training-plan';

const exercise = (
  slug: string,
  family: string,
  pattern: CatalogExercise['pattern'],
  primaryMuscle: CatalogExercise['primaryMuscle'],
  equipment: string,
  level: CatalogExercise['level'] = 'beginner',
): CatalogExercise => ({
  slug, name: slug, family, pattern, primaryMuscle, equipment, level,
});

const catalog: CatalogExercise[] = [
  exercise('back-squat', 'squat', 'squat', 'legs', 'barbell', 'intermediate'),
  exercise('front-squat', 'squat', 'squat', 'legs', 'barbell', 'advanced'),
  exercise('air-squat', 'squat', 'squat', 'legs', 'bodyweight'),
  exercise('goblet', 'squat', 'squat', 'legs', 'dumbbell'),
  exercise('lunge', 'lunge', 'lunge', 'legs', 'dumbbell'),
  exercise('bench', 'chest-press', 'horizontal-push', 'chest', 'barbell'),
  exercise('db-bench', 'chest-press', 'horizontal-push', 'chest', 'dumbbell'),
  exercise('band-press', 'chest-press', 'horizontal-push', 'chest', 'band'),
  exercise('push-up', 'push-up', 'horizontal-push', 'chest', 'bodyweight'),
  exercise('row', 'row', 'horizontal-pull', 'back', 'barbell'),
  exercise('inverted-row', 'row', 'horizontal-pull', 'back', 'bodyweight'),
  exercise('deadlift', 'hinge', 'hinge', 'back', 'barbell', 'intermediate'),
  exercise('back-ext', 'hinge', 'hinge', 'back', 'bodyweight'),
  exercise('press', 'delt-press', 'vertical-push', 'shoulders', 'barbell'),
  exercise('pull-up', 'vertical-pull', 'vertical-pull', 'back', 'bodyweight', 'intermediate'),
  exercise('pulldown', 'vertical-pull', 'vertical-pull', 'back', 'cable'),
  exercise('plank', 'anti-extension', 'core', 'core', 'bodyweight'),
  exercise('burpee', 'conditioning', 'conditioning', 'legs', 'bodyweight'),
  exercise('swing', 'power', 'conditioning', 'glutes', 'kettlebell'),
  exercise('cat-cow', 'mobility-spine', 'mobility', 'back', 'bodyweight'),
  exercise('hip-stretch', 'mobility-hip', 'mobility', 'glutes', 'bodyweight'),
  exercise('curl', 'biceps', 'isolation', 'arms', 'dumbbell'),
  exercise('pushdown', 'triceps', 'isolation', 'arms', 'cable'),
  exercise('leg-ext', 'quad', 'isolation', 'legs', 'machine'),
  exercise('leg-curl', 'hamstring', 'isolation', 'legs', 'machine'),
  exercise('calf', 'calf', 'isolation', 'legs', 'machine'),
  exercise('face-pull', 'rear-delt', 'horizontal-pull', 'shoulders', 'cable'),
  exercise('fly', 'chest-fly', 'horizontal-push', 'chest', 'machine'),
  exercise('raise', 'delt-raise', 'vertical-push', 'shoulders', 'dumbbell'),
  exercise('bridge', 'glute', 'hinge', 'glutes', 'bodyweight'),
];

const answers = (patch: Partial<PlanAnswers> = {}): PlanAnswers => ({
  goal: 'hypertrophy',
  daysPerWeek: 4,
  sessionMinutes: 60,
  equipment: 'gym',
  level: 'intermediate',
  ...patch,
});

const used = (plan: ReturnType<typeof TrainingPlan.generate>) => (
  plan.flatMap((day) => day.lines.map((line) => catalog.find((entry) => entry.slug === line.slug)))
);

describe('TrainingPlan (016/FR-005, FR-006, FR-007)', () => {
  it('AC-006.1: the same answers always give the same plan', () => {
    const first = TrainingPlan.generate(answers(), catalog);
    expect(TrainingPlan.generate(answers(), catalog)).toEqual(first);
    expect(TrainingPlan.generate(answers(), [...catalog].reverse()))
      .toEqual(TrainingPlan.generate(answers(), catalog));
  });

  it('gives one day per day of the week, with the split of that count', () => {
    const focus = (days: number) => TrainingPlan.generate(answers({ daysPerWeek: days }), catalog)
      .map((day) => day.focus);
    expect(focus(2)).toEqual(['full', 'full']);
    expect(focus(3)).toEqual(['full', 'full', 'full']);
    expect(focus(4)).toEqual(['upper', 'lower', 'upper', 'lower']);
    expect(focus(5)).toEqual(['push', 'pull', 'legs', 'upper', 'lower']);
    expect(focus(6)).toEqual(['push', 'pull', 'legs', 'push', 'pull', 'legs']);
    expect(TrainingPlan.generate(answers({ goal: 'mobility', daysPerWeek: 3 }), catalog)
      .map((day) => day.focus)).toEqual(['mobility', 'mobility', 'mobility']);
  });

  it('labels days with a letter and the focus', () => {
    const plan = TrainingPlan.generate(answers(), catalog);
    expect(plan.map((day) => day.label)).toEqual([
      'A · Superiores', 'B · Inferiores', 'C · Superiores', 'D · Inferiores',
    ]);
  });

  it('AC-006.2: home with body weight never asks for a barbell, a machine, or a cable', () => {
    const plan = TrainingPlan.generate(answers({ equipment: 'home', goal: 'fat-loss' }), catalog);
    used(plan).forEach((entry) => { expect(entry?.equipment).toBe('bodyweight'); });
    expect(plan.every((day) => day.lines.length > 0)).toBe(true);
  });

  it('keeps every set of answers within the equipment it allows', () => {
    equipmentSets.forEach((equipment) => {
      goals.forEach((goal) => {
        const plan = TrainingPlan.generate(answers({ equipment, goal, daysPerWeek: 3 }), catalog);
        used(plan).forEach((entry) => {
          expect(equipmentAllowed[equipment]).toContain(entry?.equipment ?? 'missing');
        });
      });
    });
  });

  it('fits the number of exercises to the session length', () => {
    sessionLengths.forEach((minutes, index) => {
      const picked = answers({ sessionMinutes: minutes, daysPerWeek: 2 });
      const plan = TrainingPlan.generate(picked, catalog);
      plan.forEach((day) => { expect(day.lines.length).toBeLessThanOrEqual(4 + index); });
    });
  });

  it('uses the goal rule for sets and reps, and keeps core and mobility light', () => {
    const strength = TrainingPlan.generate(answers({
      goal: 'strength',
      level: 'advanced',
      daysPerWeek: 2,
      sessionMinutes: 75,
    }), catalog);
    const squat = strength[0]?.lines[0];
    expect(squat).toMatchObject({
      setCount: 5, repLow: 3, repHigh: 6, restSeconds: 180,
    });
    const plank = strength.flatMap((day) => day.lines).find((line) => line.slug === 'plank');
    expect(plank).toMatchObject({
      setCount: 3, repLow: 8, repHigh: 12, restSeconds: 60,
    });
  });

  it('puts a conditioning finisher in fat-loss and a power one in athletic', () => {
    const fat = TrainingPlan.generate(
      answers({ goal: 'fat-loss', daysPerWeek: 2, sessionMinutes: 30 }),
      catalog,
    );
    expect(fat[0]?.lines.at(-1)?.slug).toBe('burpee');
    const athletic = TrainingPlan.generate(answers({
      goal: 'athletic',
      daysPerWeek: 2,
      sessionMinutes: 30,
    }), catalog);
    expect(athletic[0]?.lines.at(-1)?.slug).toBe('swing');
  });

  it('gives a repeated session another variation', () => {
    const plan = TrainingPlan.generate(answers({ daysPerWeek: 3, level: 'beginner' }), catalog);
    expect(plan[0]?.lines[0]?.slug).not.toBe(plan[1]?.lines[0]?.slug);
  });

  it('prefers exercises at or below the level, and falls back when none fits', () => {
    const plan = TrainingPlan.generate(answers({ level: 'beginner', daysPerWeek: 2 }), catalog);
    used(plan).forEach((entry) => { expect(entry?.level).toBe('beginner'); });
    const onlyHard = catalog.filter((entry) => entry.slug === 'front-squat');
    const hard = TrainingPlan.generate(answers({ level: 'beginner', daysPerWeek: 2 }), onlyHard);
    expect(hard[0]?.lines.map((line) => line.slug)).toEqual(['front-squat']);
  });

  it('refuses answers out of range', () => {
    expect(() => TrainingPlan.generate(answers({ daysPerWeek: 7 }), catalog)).toThrow(expect.objectContaining({ kind: 'internal' }));
    expect(TrainingPlan.validAnswers(answers({ daysPerWeek: 1 }))).toBe(false);
    expect(TrainingPlan.validAnswers(answers({ daysPerWeek: 2.5 }))).toBe(false);
    expect(TrainingPlan.validAnswers({ ...answers(), sessionMinutes: 50 as 30 })).toBe(false);
    expect(TrainingPlan.validAnswers({ ...answers(), level: 'elite' as 'beginner' })).toBe(false);
    expect(TrainingPlan.validAnswers(answers())).toBe(true);
    expect(TrainingPlan.isGoal('strength')).toBe(true);
    expect(TrainingPlan.isGoal('magic')).toBe(false);
    expect(levels).toHaveLength(3);
  });

  it('AC-007.1: alternatives share pattern and primary muscle and respect equipment', () => {
    const gym = TrainingPlan.alternatives('bench', catalog, 'gym').map((entry) => entry.slug);
    expect(gym).toEqual(['band-press', 'db-bench', 'fly', 'push-up']);
    const home = TrainingPlan.alternatives('bench', catalog, 'home').map((entry) => entry.slug);
    expect(home).toEqual(['push-up']);
    expect(TrainingPlan.alternatives('missing', catalog, 'gym')).toEqual([]);
  });
});
