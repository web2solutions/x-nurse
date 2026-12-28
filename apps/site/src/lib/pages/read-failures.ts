/**
 * Counts the reads of the API that failed (039/AC-004.1). A page may show a failed read as an empty
 * list to a visitor who waits. A generated page may not: it would stay that way. The count belongs
 * to the process, because Next loads this file once for each of its bundles.
 */
const key = Symbol.for('x-coach.read-failures');
const shared = globalThis as unknown as Record<symbol, number | undefined>;

export const readFailures = (): number => shared[key] ?? 0;

export const countReadFailure = (): void => { shared[key] = readFailures() + 1; };
