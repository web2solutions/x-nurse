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

export type TrainingCatalogsView = {
  robots: 'noindex' | 'index';
  programs: { id: string; title: string; volume: { days: number; sets: number } | null }[];
  exercises: {
    name: string; normalizedName: string; primaryMuscle: string | null; equipment: string | null;
  }[];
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

  /**
   * Navigation summaries for both public catalogs (007/FR-015). The stores exclude retired rows;
   * after launch the same confirmation rules drive the catalogs, detail eligibility, and sitemap.
   */
  async catalogs(): Promise<TrainingCatalogsView> {
    const launched = await this.#launched();
    const programs = (await this.#programs.listCatalog())
      .filter((program) => !launched || program.confirmedFields.length > 0)
      .map((program) => ({
        id: program.id,
        title: !launched || program.confirmedFields.includes('title')
          ? program.title
          : 'Programa de treino',
        volume: !launched || program.confirmedFields.includes('days')
          ? PublicTrainingPages.#volume(program.days)
          : null,
      }))
      .sort((left, right) => left.title.localeCompare(right.title, 'pt-BR'));
    // The operator-made library name is already a confirmed public field (FR-009); muscle
    // confirmation controls that value, never whether the exercise can be listed. The equipment is
    // imported and has no confirmation, so it leaves the list at launch, as on the detail.
    const exercises = (await this.#exercises.listLibrary())
      .map((exercise) => ({
        name: exercise.name,
        normalizedName: exercise.normalizedName,
        primaryMuscle: PublicTrainingPages.#settledMuscle(exercise, launched),
        equipment: launched ? null : exercise.equipment,
      }))
      .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'));
    return { robots: launched ? 'index' : 'noindex', programs, exercises };
  }

  /** Empty while off; afterwards only nonempty catalogs and their eligible detail pages. */
  async sitemapEntries(): Promise<string[]> {
    const catalogs = await this.catalogs();
    if (catalogs.robots === 'noindex') {
      return [];
    }
    return [
      ...(catalogs.programs.length > 0 ? ['/programas'] : []),
      ...catalogs.programs.map((program) => `/programas/${program.id}`),
      ...(catalogs.exercises.length > 0 ? ['/exercicios'] : []),
      ...catalogs.exercises.map((exercise) => `/exercicios/${exercise.normalizedName}`),
    ];
  }

  async #launched(): Promise<boolean> {
    return (await this.#launch.read())?.launched ?? false;
  }

  /** The muscle a list may draw: confirmed after launch, and never one of two disputed values. */
  static #settledMuscle(
    exercise: {
      primaryMuscle: string | null;
      conflictingMuscle: string | null;
      muscleConfirmed: boolean;
    },
    launched: boolean,
  ): string | null {
    const settled = launched ? exercise.muscleConfirmed : exercise.conflictingMuscle === null;
    return settled ? exercise.primaryMuscle : null;
  }

  static #volume(days: { lines: ProgramLineView[] }[]): { days: number; sets: number } {
    return {
      days: days.length,
      sets: days.flatMap(({ lines }) => lines).reduce((sum, { setCount }) => sum + setCount, 0),
    };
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
