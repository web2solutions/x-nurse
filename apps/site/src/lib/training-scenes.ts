import type { ProgramPage, PublicExerciseCatalog, PublicProgramCatalog } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { muscles, type Muscle, type Prop } from '@x-nurse/ui/scene-layout';
import SiteLocale from './site-locale';

const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

const groups: Record<Muscle, { label: string; words: string[] }> = {
  chest: { label: 'Peito', words: ['chest', 'peito', 'peitoral', 'pectorals'] },
  back: { label: 'Costas', words: ['back', 'costas', 'lats', 'dorsais', 'dorsal', 'traps', 'trapezio'] },
  shoulders: { label: 'Ombros', words: ['shoulders', 'shoulder', 'ombros', 'ombro', 'deltoides', 'delts'] },
  arms: {
    label: 'Braços', words: ['arms', 'bracos', 'biceps', 'triceps', 'forearms', 'antebracos'],
  },
  core: { label: 'Abdômen', words: ['core', 'abs', 'abdomen', 'abdominais', 'abdominals'] },
  glutes: { label: 'Glúteos', words: ['glutes', 'gluteos'] },
  legs: {
    label: 'Pernas',
    words: ['legs', 'pernas', 'quads', 'quadriceps', 'hamstrings', 'posteriores', 'calves', 'panturrilhas'],
  },
};

export const muscleLabel = (muscle: Muscle): string => groups[muscle].label;

/** The group of a published muscle name; null when the drawn body has no place for it. */
export function muscleOf(name: string | null): Muscle | null {
  const word = fold(name ?? '');
  return muscles.find((muscle) => groups[muscle].words.includes(word)) ?? null;
}

const tools: Record<string, string> = {
  barbell: 'Barra', dumbbell: 'Halteres', machine: 'Máquina', cable: 'Cabo', plate: 'Anilha', bodyweight: 'Peso do corpo', kettlebell: 'Kettlebell', band: 'Elástico',
};

export const equipmentLabel = (name: string | null): string => (
  name ? tools[fold(name)] ?? name : ''
);

export type BodyExercise = {
  name: string; href: string; muscle: Muscle | null; equipment: string;
};

export function bodyExercises(catalog: PublicExerciseCatalog, locale?: Locale): BodyExercise[] {
  return catalog.exercises.map((exercise) => ({
    name: exercise.name,
    href: locale
      ? SiteLocale.publicPath(locale, `/exercicios/${encodeURIComponent(exercise.normalizedName)}`)
      : `/exercicios/${encodeURIComponent(exercise.normalizedName)}`,
    muscle: muscleOf(exercise.primaryMuscle),
    equipment: equipmentLabel(exercise.equipment),
  }));
}

/** One part of the body with its exercises. `muscle` is null for those without a place on it. */
export type BodyPart = { muscle: Muscle | null; label: string; exercises: BodyExercise[] };

/** The address of a group inside the list page. */
export const partId = (muscle: Muscle | null): string => `musculo-${muscle ?? 'outros'}`;

/** The groups that have an exercise, from the top of the body down; the others come last. */
export function bodyGroups(exercises: readonly BodyExercise[]): BodyPart[] {
  return [...muscles, null].flatMap((muscle) => {
    const own = exercises.filter((exercise) => exercise.muscle === muscle);
    return own.length
      ? [{ muscle, label: muscle ? muscleLabel(muscle) : 'Outros', exercises: own }] : [];
  });
}

/** The colors of the plates: one for each exercise of a day. */
export const plateColors = [
  '#ff7a66', '#38bdf8', '#ffcf5c', '#7ddc5a', '#c084fc', '#f472b6', '#2dd4bf', '#c8d3e6',
] as const;

export const plateColor = (index: number): string => plateColors[index % plateColors.length]!;

type Day = ProgramPage['structure'][number];

/** The bar of one day: one plate for each set, in the color of its exercise. */
export const dayBar = (day: Day, color: string): Prop => ({
  kind: 'bar',
  color,
  plates: day.lines.flatMap(({ setCount }, index) => (
    Array.from({ length: setCount }, () => plateColor(index))
  )),
});

/** The bar of a program in a list: one plate for each set of all its days. */
export function programBar(
  { volume }: Pick<PublicProgramCatalog['programs'][number], 'volume'>,
  color: string,
): Prop | null {
  if (!volume || volume.sets === 0) return null;
  return {
    kind: 'bar', color, plates: Array.from({ length: volume.sets }, (_, index) => plateColor(Math.floor(index / 2))),
  };
}

/** A rest in minutes and seconds: 150 is 2 min 30 s. */
export function restLabel(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes ? `${minutes} min` : '', rest ? `${rest} s` : ''].filter(Boolean).join(' ') || '0 s';
}
