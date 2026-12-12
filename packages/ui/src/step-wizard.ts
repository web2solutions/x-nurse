/** A guide wizard always has four steps. Content arrives later; this only moves between them. */
export const WIZARD_LENGTH = 4;

/** Keeps the reader inside the four steps. A missing or wild index starts at the first. */
export function wizardIndex(current: number, count = WIZARD_LENGTH): number {
  if (!Number.isInteger(count) || count < 1) return 0;
  if (!Number.isInteger(current)) return 0;
  return Math.min(Math.max(current, 0), count - 1);
}

/** One step back or forward, stopping at the ends. */
export function wizardMove(current: number, direction: -1 | 1, count = WIZARD_LENGTH): number {
  return wizardIndex(current + direction, count);
}

/** Splits published prose into sentences without rewriting them. */
export function publishedSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/u)
    .map((part) => part.trim())
    .filter((part) => part.length > 1);
}

/** Step named by a guide anchor, or null when the anchor belongs to another section. */
export function wizardHash(hash: string): number | null {
  if (hash === '#armazenamento') return 0;
  if (hash.startsWith('#calculo')) return 3;
  if (hash === '#tecnica' || hash === '#passo-3') return 2;
  const match = /^#passo-([1-4])$/u.exec(hash);
  return match ? wizardIndex(Number(match[1]) - 1) : null;
}

/** Step opened by a guide anchor. An unknown hash stays on the first step. */
export function wizardFromHash(hash: string): number {
  return wizardHash(hash) ?? 0;
}
