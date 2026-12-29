import BackendError from './backend-error';

/**
 * The plan wizard rules (016/FR-005, FR-006, FR-007). The same answers and the same catalog
 * always give the same plan: no randomness and no clock.
 */

export const goals = [
  'hypertrophy', 'strength', 'fat-loss', 'health', 'endurance', 'athletic', 'mobility',
] as const;
export type Goal = (typeof goals)[number];

export const equipmentSets = ['gym', 'dumbbells', 'home', 'bands'] as const;
export type EquipmentSet = (typeof equipmentSets)[number];

export const levels = ['beginner', 'intermediate', 'advanced'] as const;
export type Level = (typeof levels)[number];

export const sessionLengths = [30, 45, 60, 75] as const;
export type SessionLength = (typeof sessionLengths)[number];

export const muscles = ['chest', 'back', 'shoulders', 'arms', 'core', 'glutes', 'legs'] as const;
export type Muscle = (typeof muscles)[number];

export const patterns = [
  'horizontal-push', 'vertical-push', 'horizontal-pull', 'vertical-pull', 'squat', 'hinge',
  'lunge', 'isolation', 'core', 'carry', 'conditioning', 'mobility',
] as const;
export type Pattern = (typeof patterns)[number];

export type PlanAnswers = {
  goal: Goal;
  daysPerWeek: number;
  sessionMinutes: SessionLength;
  equipment: EquipmentSet;
  level: Level;
};

/** What the rules read from one catalog exercise. */
export type CatalogExercise = {
  slug: string;
  name: string;
  family: string;
  pattern: Pattern;
  primaryMuscle: Muscle;
  equipment: string;
  level: Level;
};

export type PlanLine = {
  slug: string;
  setCount: number;
  repLow: number;
  repHigh: number;
  restSeconds: number;
};

export type PlanDay = { label: string; focus: Focus; lines: PlanLine[] };

export type GoalRule = {
  sets: Record<Level, number>;
  reps: readonly [low: number, high: number];
  restSeconds: number;
  /** Weekly work sets per trained muscle that the goal aims for. */
  weeklySets: readonly [low: number, high: number];
  /** A last slot of conditioning, when the session has room. */
  finisher: boolean;
};

export const goalRules: Record<Goal, GoalRule> = {
  hypertrophy: {
    sets: { beginner: 3, intermediate: 4, advanced: 4 },
    reps: [8, 12],
    restSeconds: 90,
    weeklySets: [10, 20],
    finisher: false,
  },
  strength: {
    sets: { beginner: 3, intermediate: 4, advanced: 5 },
    reps: [3, 6],
    restSeconds: 180,
    weeklySets: [6, 12],
    finisher: false,
  },
  'fat-loss': {
    sets: { beginner: 2, intermediate: 3, advanced: 3 },
    reps: [12, 15],
    restSeconds: 45,
    weeklySets: [8, 14],
    finisher: true,
  },
  health: {
    sets: { beginner: 2, intermediate: 3, advanced: 3 },
    reps: [10, 12],
    restSeconds: 60,
    weeklySets: [4, 10],
    finisher: false,
  },
  endurance: {
    sets: { beginner: 2, intermediate: 3, advanced: 3 },
    reps: [15, 20],
    restSeconds: 30,
    weeklySets: [8, 16],
    finisher: false,
  },
  athletic: {
    sets: { beginner: 3, intermediate: 4, advanced: 4 },
    reps: [5, 8],
    restSeconds: 120,
    weeklySets: [8, 14],
    finisher: true,
  },
  mobility: {
    sets: { beginner: 2, intermediate: 2, advanced: 3 },
    reps: [8, 12],
    restSeconds: 30,
    weeklySets: [2, 8],
    finisher: false,
  },
};

/** The equipment each answer allows (016/FR-006, AC-006.2). */
export const equipmentAllowed: Record<EquipmentSet, readonly string[]> = {
  gym: ['barbell', 'dumbbell', 'kettlebell', 'cable', 'band', 'machine', 'bodyweight', 'plate'],
  dumbbells: ['dumbbell', 'bodyweight'],
  home: ['bodyweight'],
  bands: ['band', 'bodyweight'],
};

/** One place in a session: the families that fill it, best first. */
type Slot = readonly string[];

const slot = {
  squat: ['squat', 'lunge'],
  hinge: ['hinge', 'glute'],
  lunge: ['lunge', 'squat'],
  horizontalPush: ['chest-press', 'push-up', 'dip'],
  verticalPush: ['delt-press'],
  horizontalPull: ['row'],
  verticalPull: ['vertical-pull', 'row'],
  chestFly: ['chest-fly', 'push-up'],
  raise: ['delt-raise', 'delt-press'],
  rearDelt: ['rear-delt', 'row'],
  biceps: ['biceps', 'row'],
  triceps: ['triceps', 'push-up'],
  quad: ['quad', 'isometric-legs', 'squat'],
  hamstring: ['hamstring', 'hinge'],
  calf: ['calf'],
  glute: ['glute', 'abduction'],
  core: ['anti-extension', 'abs', 'oblique'],
  carry: ['carry', 'anti-extension'],
  power: ['power', 'conditioning'],
  conditioning: ['conditioning', 'power'],
  spine: ['mobility-spine'],
  hip: ['mobility-hip'],
  shoulder: ['mobility-shoulder', 'rear-delt'],
} as const satisfies Record<string, Slot>;

export const focuses = ['full', 'upper', 'lower', 'push', 'pull', 'legs', 'mobility'] as const;
export type Focus = (typeof focuses)[number];

/** Slots of each kind of session, most important first; short sessions keep the head. */
const sessionSlots: Record<Focus, readonly Slot[]> = {
  full: [slot.squat, slot.horizontalPush, slot.horizontalPull, slot.hinge, slot.verticalPush,
    slot.verticalPull, slot.core, slot.lunge],
  upper: [slot.horizontalPush, slot.horizontalPull, slot.verticalPush, slot.verticalPull,
    slot.biceps, slot.triceps, slot.rearDelt, slot.core],
  lower: [slot.squat, slot.hinge, slot.lunge, slot.quad, slot.hamstring, slot.calf, slot.core,
    slot.glute],
  push: [slot.horizontalPush, slot.verticalPush, slot.chestFly, slot.raise, slot.triceps,
    slot.core, slot.horizontalPush],
  pull: [slot.verticalPull, slot.horizontalPull, slot.rearDelt, slot.biceps, slot.hinge,
    slot.core, slot.horizontalPull],
  legs: [slot.squat, slot.hinge, slot.lunge, slot.quad, slot.hamstring, slot.glute, slot.calf,
    slot.core],
  mobility: [slot.spine, slot.hip, slot.shoulder, slot.core, slot.glute, slot.hip, slot.spine,
    slot.carry],
};

const focusLabel: Record<Focus, string> = {
  full: 'Corpo inteiro',
  upper: 'Superiores',
  lower: 'Inferiores',
  push: 'Empurrar',
  pull: 'Puxar',
  legs: 'Pernas',
  mobility: 'Mobilidade',
};

const splits: Record<number, readonly Focus[]> = {
  2: ['full', 'full'],
  3: ['full', 'full', 'full'],
  4: ['upper', 'lower', 'upper', 'lower'],
  5: ['push', 'pull', 'legs', 'upper', 'lower'],
  6: ['push', 'pull', 'legs', 'push', 'pull', 'legs'],
};

const lineCount: Record<SessionLength, number> = {
  30: 4, 45: 5, 60: 6, 75: 7,
};

const levelRank: Record<Level, number> = { beginner: 0, intermediate: 1, advanced: 2 };

export default class TrainingPlan {
  static isGoal(value: string): value is Goal {
    return (goals as readonly string[]).includes(value);
  }

  /** Whether a set of answers is one the wizard can offer. */
  static validAnswers(answers: PlanAnswers): boolean {
    return goals.includes(answers.goal)
      && Number.isInteger(answers.daysPerWeek) && answers.daysPerWeek >= 2
      && answers.daysPerWeek <= 6
      && sessionLengths.includes(answers.sessionMinutes)
      && equipmentSets.includes(answers.equipment)
      && levels.includes(answers.level);
  }

  /** The exercises the answers allow, in a fixed order. */
  static usable(catalog: readonly CatalogExercise[], answers: PlanAnswers): CatalogExercise[] {
    const allowed = equipmentAllowed[answers.equipment];
    return catalog
      .filter((exercise) => allowed.includes(exercise.equipment))
      .sort((left, right) => TrainingPlan.#rank(left, answers) - TrainingPlan.#rank(right, answers)
        || left.slug.localeCompare(right.slug));
  }

  /** The week the answers give (016/FR-006). */
  static generate(answers: PlanAnswers, catalog: readonly CatalogExercise[]): PlanDay[] {
    if (!TrainingPlan.validAnswers(answers)) {
      throw new BackendError('internal', 'plan.answers', 'The plan answers are out of range.');
    }
    const usable = TrainingPlan.usable(catalog, answers);
    const rule = goalRules[answers.goal];
    const week = answers.goal === 'mobility'
      ? Array.from({ length: answers.daysPerWeek }, (): Focus => 'mobility')
      : splits[answers.daysPerWeek] ?? [];
    const seen = new Map<Focus, number>();
    return week.map((focus, index) => {
      const round = seen.get(focus) ?? 0;
      seen.set(focus, round + 1);
      const count = lineCount[answers.sessionMinutes];
      const wanted = [...sessionSlots[focus]];
      if (rule.finisher) {
        wanted.splice(count - 1, 0, answers.goal === 'athletic' ? slot.power : slot.conditioning);
      }
      const chosen: CatalogExercise[] = [];
      wanted.forEach((families) => {
        if (chosen.length >= count) return;
        const pick = TrainingPlan.#pick(usable, families, chosen, round, answers.level);
        if (pick) chosen.push(pick);
      });
      const letter = String.fromCharCode(65 + index);
      return {
        label: `${letter} · ${focusLabel[focus]}`,
        focus,
        lines: chosen.map((exercise) => TrainingPlan.line(exercise, answers)),
      };
    });
  }

  /** Sets, reps, and rest of one exercise for the goal; core, mobility, and holds stay light. */
  static line(exercise: CatalogExercise, answers: PlanAnswers): PlanLine {
    const rule = goalRules[answers.goal];
    const light = (['mobility', 'conditioning', 'carry', 'core'] as const)
      .some((pattern) => pattern === exercise.pattern);
    return {
      slug: exercise.slug,
      setCount: light ? Math.min(rule.sets[answers.level], 3) : rule.sets[answers.level],
      repLow: light ? 8 : rule.reps[0],
      repHigh: light ? 12 : rule.reps[1],
      restSeconds: light ? Math.min(rule.restSeconds, 60) : rule.restSeconds,
    };
  }

  /**
   * The exercises that can take the place of another (016/FR-007, AC-007.1): the same pattern
   * and primary muscle, allowed by the equipment, the same family first.
   */
  static alternatives(
    slug: string,
    catalog: readonly CatalogExercise[],
    equipment: EquipmentSet,
  ): CatalogExercise[] {
    const current = catalog.find((exercise) => exercise.slug === slug);
    if (!current) return [];
    const allowed = equipmentAllowed[equipment];
    return catalog
      .filter((exercise) => exercise.slug !== slug && exercise.pattern === current.pattern
        && exercise.primaryMuscle === current.primaryMuscle
        && allowed.includes(exercise.equipment))
      .sort((left, right) => Number(right.family === current.family)
        - Number(left.family === current.family) || left.name.localeCompare(right.name, 'pt-BR'));
  }

  /** The first exercise of the families not yet in the day; `turn` rotates repeated days. */
  static #pick(
    usable: readonly CatalogExercise[],
    families: Slot,
    taken: readonly CatalogExercise[],
    turn: number,
    level: Level,
  ): CatalogExercise | null {
    const free = (exercise: CatalogExercise) => !taken.some((other) => other.slug === exercise.slug
      || (other.family === exercise.family && other.primaryMuscle === exercise.primaryMuscle));
    const fits = (exercise: CatalogExercise) => levelRank[exercise.level] <= levelRank[level];
    const found = families
      .map((family) => usable.filter((exercise) => exercise.family === family && free(exercise)))
      .find((list) => list.length > 0) ?? [];
    const pool = found.some(fits) ? found.filter(fits) : found;
    if (pool.length === 0) return null;
    // A repeated session takes the next variation, so A and C differ.
    return pool[turn % pool.length] ?? null;
  }

  /** Lower comes first: free weights for strength, machines and body weight for beginners. */
  static #rank(exercise: CatalogExercise, answers: PlanAnswers): number {
    const order = answers.level === 'beginner'
      ? ['machine', 'dumbbell', 'cable', 'bodyweight', 'band', 'kettlebell', 'barbell', 'plate']
      : ['barbell', 'dumbbell', 'machine', 'cable', 'kettlebell', 'bodyweight', 'band', 'plate'];
    const place = order.indexOf(exercise.equipment);
    return (place === -1 ? order.length : place) * levels.length + levelRank[exercise.level];
  }
}
