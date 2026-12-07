import type {
  ExerciseStore,
  LaunchStore,
  ProgramStore,
} from './training-ports';

export type LabeledValue = {
  field: string;
  label: 'working' | 'snapshot' | 'default' | 'estimate' | 'conflict' | 'gap';
  value: string | null;
};

export type ProgramLineView = {
  exerciseName: string;
  setCount: number;
  repLow: number;
  repHigh: number;
  restSeconds: number | null;
};

export type ProgramPageView = {
  robots: 'noindex' | 'index';
  values: LabeledValue[];
  structure: { label: string; lines: ProgramLineView[] }[];
};

export type ExercisePageView = {
  robots: 'noindex' | 'index';
  values: LabeledValue[];
};

export type PageResult<T> = { status: 'ok'; value: T } | { status: 'not_found' };

/**
 * Public exercise and program pages (007/FR-009): reachable without an account; while the
 * launch switch is off they send noindex, stay out of the sitemap, and show every kind of
 * value the record holds, labeled. Once launched they show only operator-confirmed fields, and
 * a page with no confirmed field is not found. They never show a source key, a host, a raw
 * page, or media. A program page is the title and the structure only.
 */
export default class PublicTrainingPages {
  readonly #programs: ProgramStore;

  readonly #exercises: ExerciseStore;

  readonly #launch: LaunchStore;

  constructor(programs: ProgramStore, exercises: ExerciseStore, launch: LaunchStore) {
    this.#programs = programs;
    this.#exercises = exercises;
    this.#launch = launch;
  }

  async programPage(id: string): Promise<PageResult<ProgramPageView>> {
    const program = await this.#programs.find(id);
    if (!program || program.retiredAt !== null) {
      return { status: 'not_found' };
    }
    const launched = await this.#launched();
    const values: LabeledValue[] = [
      { field: 'title', label: 'working', value: program.title },
      { field: 'days', label: 'working', value: program.days[0]?.label ?? null },
    ];
    if (launched) {
      const confirmed = values.filter((value) => program.confirmedFields.includes(value.field));
      if (confirmed.length === 0) {
        return { status: 'not_found' };
      }
      const structure = program.confirmedFields.includes('days')
        ? PublicTrainingPages.#structure(program.days)
        : [];
      return {
        status: 'ok',
        value: { robots: 'index', values: confirmed, structure },
      };
    }
    return {
      status: 'ok',
      value: {
        robots: 'noindex',
        values,
        structure: PublicTrainingPages.#structure(program.days),
      },
    };
  }

  async exercisePage(normalizedName: string): Promise<PageResult<ExercisePageView>> {
    const exercise = await this.#exercises.findByNormalized(normalizedName);
    if (!exercise || exercise.retiredAt !== null) {
      return { status: 'not_found' };
    }
    const launched = await this.#launched();
    if (launched) {
      // The library name is operator-made, so it counts as confirmed; imported fields do not.
      const confirmed: LabeledValue[] = [
        { field: 'name', label: 'working', value: exercise.name },
      ];
      if (exercise.muscleConfirmed && exercise.primaryMuscle !== null) {
        confirmed.push({ field: 'primaryMuscle', label: 'working', value: exercise.primaryMuscle });
      }
      return { status: 'ok', value: { robots: 'index', values: confirmed } };
    }
    const values: LabeledValue[] = [
      { field: 'name', label: 'working', value: exercise.name },
      exercise.primaryMuscle === null
        ? { field: 'primaryMuscle', label: 'gap', value: null }
        : { field: 'primaryMuscle', label: 'working', value: exercise.primaryMuscle },
    ];
    if (exercise.conflictingMuscle !== null) {
      values.push({ field: 'primaryMuscle', label: 'conflict', value: exercise.conflictingMuscle });
    }
    if (exercise.equipment !== null) {
      values.push({ field: 'equipment', label: 'working', value: exercise.equipment });
    }
    return { status: 'ok', value: { robots: 'noindex', values } };
  }

  /** Empty while the switch is off; afterwards only pages with a confirmed field. */
  async sitemapEntries(): Promise<string[]> {
    if (!await this.#launched()) {
      return [];
    }
    const entries: string[] = [];
    const programs = await this.#programs.listCatalog();
    programs.forEach((program) => {
      if (program.confirmedFields.length > 0) {
        entries.push(`/programas/${program.id}`);
      }
    });
    const exercises = await this.#exercises.listLibrary();
    exercises.forEach((exercise) => {
      if (exercise.muscleConfirmed) {
        entries.push(`/exercicios/${exercise.normalizedName}`);
      }
    });
    return entries;
  }

  async #launched(): Promise<boolean> {
    return (await this.#launch.read())?.launched ?? false;
  }

  static #structure(
    days: { label: string; lines: ProgramLineView[] }[],
  ): { label: string; lines: ProgramLineView[] }[] {
    return days.map((day) => ({
      label: day.label,
      lines: day.lines.map((line) => ({
        exerciseName: line.exerciseName,
        setCount: line.setCount,
        repLow: line.repLow,
        repHigh: line.repHigh,
        restSeconds: line.restSeconds,
      })),
    }));
  }
}
