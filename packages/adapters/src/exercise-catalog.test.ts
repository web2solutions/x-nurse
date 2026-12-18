import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';

type Entry = {
  slug: string; namePt: string; primaryMuscle: string; secondaryMuscles: string[];
  equipment: string; level: string; movement: string; load: string;
  steps: string[]; tips: string[]; mistakes: string[]; alternatives: string[];
};

const catalog = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8')) as {
  exercises: Entry[];
};
const muscles = ['chest', 'back', 'shoulders', 'arms', 'core', 'glutes', 'legs'];
const equipment = ['barbell', 'dumbbell', 'kettlebell', 'cable', 'band', 'machine', 'bodyweight', 'plate'];

describe('exercise catalog data (016/FR-001)', () => {
  const { exercises } = catalog;
  const slugs = new Set(exercises.map(({ slug }) => slug));

  it('holds about 150 exercises with unique slugs and names', () => {
    expect(exercises.length).toBeGreaterThanOrEqual(150);
    expect(slugs.size).toBe(exercises.length);
    const names = new Set(exercises.map(({ namePt }) => namePt.toLowerCase()));
    expect(names.size).toBe(exercises.length);
  });

  it('keeps the twelve names already in the library so history still links', () => {
    const names = new Set(exercises.map(({ namePt }) => namePt));
    ['Supino reto', 'Agachamento', 'Levantamento terra', 'Remada curvada', 'Desenvolvimento', 'Barra fixa',
      'Leg press', 'Rosca direta', 'Tríceps corda', 'Elevação lateral', 'Afundo', 'Prancha', 'Crucifixo',
      'Puxada alta', 'Remada sentada', 'Supino inclinado']
      .forEach((name) => { expect(names.has(name)).toBe(true); });
  });

  it('gives every exercise a drawing, real muscles, equipment, text and reachable alternatives', () => {
    exercises.forEach((entry) => {
      expect(entry.movement).toMatch(/^[a-z]+(-[a-z]+)*$/u);
      expect(muscles).toContain(entry.primaryMuscle);
      entry.secondaryMuscles.forEach((muscle) => { expect(muscles).toContain(muscle); });
      expect(entry.secondaryMuscles).not.toContain(entry.primaryMuscle);
      expect(equipment).toContain(entry.equipment);
      expect(['beginner', 'intermediate', 'advanced']).toContain(entry.level);
      expect(entry.steps.length).toBeGreaterThanOrEqual(3);
      expect(entry.tips.length + entry.mistakes.length).toBeGreaterThanOrEqual(2);
      expect(entry.alternatives.length).toBeGreaterThan(0);
      entry.alternatives.forEach((slug) => { expect(slugs.has(slug)).toBe(true); });
    });
  });

  it('covers every muscle group and equipment kind', () => {
    muscles.forEach((muscle) => {
      expect(exercises.some(({ primaryMuscle }) => primaryMuscle === muscle)).toBe(true);
    });
    equipment.forEach((kind) => {
      expect(exercises.some((entry) => entry.equipment === kind)).toBe(true);
    });
  });
});
