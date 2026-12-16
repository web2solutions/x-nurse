/**
 * The order of a hoop of strands (005/FR-029): the longest in front, and each side going down to
 * the shortest at the back, so the lamp is even from any size of list. Takes the shortest first.
 */
export function lampOrder<T>(byLength: readonly T[]): T[] {
  const longestFirst = [...byLength].reverse();
  return [
    ...longestFirst.filter((_, index) => index % 2 === 0),
    ...longestFirst.filter((_, index) => index % 2 === 1).reverse(),
  ];
}
