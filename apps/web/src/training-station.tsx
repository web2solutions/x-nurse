import { useId } from 'react';
import type { PublicExerciseCatalog } from '@x-nurse/contracts';
import { muscles, type Muscle } from '@x-nurse/ui/scene-layout';
import { MusclePlate } from './anatomy-plate';

const groups: Record<Muscle, { label: string; words: string[] }> = {
  chest: { label: 'Peito', words: ['chest', 'peito', 'peitoral', 'pectorals'] },
  back: { label: 'Costas', words: ['back', 'costas', 'lats', 'dorsais', 'dorsal', 'traps', 'trapezio'] },
  shoulders: { label: 'Ombros', words: ['shoulders', 'shoulder', 'ombros', 'ombro', 'deltoides', 'delts'] },
  arms: { label: 'Braços', words: ['arms', 'bracos', 'biceps', 'triceps', 'forearms', 'antebracos'] },
  core: { label: 'Abdômen', words: ['core', 'abs', 'abdomen', 'abdominais', 'abdominals'] },
  glutes: { label: 'Glúteos', words: ['glutes', 'gluteos'] },
  legs: {
    label: 'Pernas',
    words: ['legs', 'pernas', 'quads', 'quadriceps', 'hamstrings', 'posteriores', 'calves', 'panturrilhas'],
  },
};

const loadedTools = new Set(['barbell', 'dumbbell', 'kettlebell']);

const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

const keyOf = (text: string): string => text.trim().toLowerCase().replace(/-/gu, ' ').replace(/\s+/gu, ' ');

export type ExerciseFacts = {
  muscle: Muscle | null;
  loaded: boolean;
  key: string | null;
};

/** The published exercise behind a typed name. An unknown name stays unlabeled. */
export function exerciseFacts(
  catalog: PublicExerciseCatalog | undefined,
  name: string,
): ExerciseFacts {
  const key = keyOf(name);
  const found = catalog?.exercises.find((exercise) => (
    exercise.normalizedName === key || keyOf(exercise.name) === key
  ));
  const muscleWord = fold(found?.primaryMuscle ?? '');
  const muscle = muscles.find((item) => groups[item].words.includes(muscleWord)) ?? null;
  return {
    muscle,
    loaded: loadedTools.has(fold(found?.equipment ?? '')),
    key: found ? keyOf(found.name) : null,
  };
}

/** Outside in: 25 red, 20 blue, 15 yellow, 10 green, 5 white. Size names the disc. */
const discs = [
  { fill: '#e23b32', h: 72, w: 16 },
  { fill: '#2f6fe0', h: 64, w: 14 },
  { fill: '#e6b325', h: 56, w: 12 },
  { fill: '#2f9e57', h: 46, w: 10 },
  { fill: '#f4f1ea', h: 36, w: 8 },
];

const barBox = { w: 360, h: 84 };

type Disc = (typeof discs)[number];

function discAt(index: number): Disc {
  const found = discs[index % discs.length] ?? discs[0];
  if (!found) {
    return { fill: '#e23b32', h: 72, w: 16 };
  }
  return found;
}

function platesOn(count: number, from: number, inward: 1 | -1) {
  const placed: { x: number; disc: Disc }[] = [];
  let edge = from;
  for (let index = 0; index < count; index += 1) {
    const disc = discAt(index);
    const x = inward === 1 ? edge : edge - disc.w;
    placed.push({ x, disc });
    edge += inward * (disc.w + 3);
  }
  return placed;
}

function LoadedBar({ count, size }: { count: number; size: 'sheet' | 'row' }) {
  const shaftId = `bar-shaft-${useId().replace(/[^a-zA-Z0-9]/gu, '')}`;
  const left = platesOn(Math.ceil(count / 2), 8, 1);
  const right = platesOn(Math.floor(count / 2), barBox.w - 8, -1);
  const leftEnd = left.reduce((end, plate) => Math.max(end, plate.x + plate.disc.w), 16);
  const rightStart = right.reduce((start, plate) => Math.min(start, plate.x), barBox.w - 16);
  const frame = size === 'row' ? 'h-auto w-28' : 'h-auto w-full';
  return (
    <svg viewBox={`0 0 ${barBox.w} ${barBox.h}`} aria-hidden className={frame}>
      <defs>
        <linearGradient id={shaftId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4f7fa" />
          <stop offset="0.45" stopColor="#8e98a3" />
          <stop offset="1" stopColor="#d5dbe2" />
        </linearGradient>
      </defs>
      <rect x="6" y="38" width={barBox.w - 12} height="8" rx="2" fill={`url(#${shaftId})`} />
      <rect x={leftEnd + 2} y="32" width="7" height="20" rx="1" fill="#6e7781" />
      <rect x={rightStart - 9} y="32" width="7" height="20" rx="1" fill="#6e7781" />
      {[...left, ...right].map((plate) => (
        <g key={`${plate.x}`}>
          <rect
            x={plate.x}
            y={(barBox.h - plate.disc.h) / 2}
            width={plate.disc.w}
            height={plate.disc.h}
            rx="1.5"
            fill={plate.disc.fill}
            stroke="#1c1917"
            strokeWidth="0.8"
          />
          <rect x={plate.x} y="38" width={plate.disc.w} height="8" fill={`url(#${shaftId})`} />
        </g>
      ))}
    </svg>
  );
}

/** The whole course figure, plus a bar when the tool carries plates. */
export function ExerciseFigure({
  facts, sets, size = 'sheet',
}: {
  facts: ExerciseFacts;
  sets: number | null;
  size?: 'sheet' | 'row';
}) {
  const count = facts.loaded && sets !== null && sets > 0 ? Math.min(sets, 8) : 0;
  if (!facts.muscle && !facts.loaded) {
    return null;
  }
  const label = facts.muscle ? groups[facts.muscle].label : '';
  const stack = size === 'row' ? 'flex flex-col items-start gap-1' : 'flex w-full flex-col gap-3';
  return (
    <div className={stack}>
      <MusclePlate muscle={facts.muscle} label={label} size={size} />
      {facts.loaded ? <LoadedBar count={count} size={size} /> : null}
    </div>
  );
}
