/**
 * The versions of the laboratory, the oldest first. `past-files.ts` and `github.ts` read the same
 * list.
 */
export const shaOf = (index: number): string => (
  Array.from({ length: 5 }, (_, part) => ((0x4b9fb5f8 + (index + 1) * 7_919_317 + part * 104_729) % 0x1_0000_0000).toString(16).padStart(8, '0')).join(''));
export const titles = [
  'feat(021): show the weight of each food in the diary', 'fix(035): keep the copy when the disk is full', 'perf(012): add the index of the meals',
  'feat(040): turn the panel into a product', 'fix(022): do not lose a set when the phone sleeps', 'docs(040): describe the new screens',
  'feat(029): three-dimensional muscles in the workout', 'fix(018): send the alarm once', 'refactor(011): one path for the photos',
] as const;
export const people = ['Ana Example', 'Rui Example', 'Bia Example'] as const;
/** Days ago of each version that the past already has. */
export const past = [26, 19, 9, 4, 1.2] as const;
/** The one of these that did not enter. */
export const failed = 3;
