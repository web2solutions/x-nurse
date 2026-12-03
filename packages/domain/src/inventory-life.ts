export type ItemDraft = { sourceId: string; name: string };

export const duplicateRefusal = 'cycle_already_open';

export function finishItem(item: { id: string; history: string[] }): {
  id: string;
  state: 'finished';
  active: false;
  history: string[];
} {
  return {
    id: item.id,
    state: 'finished',
    active: false,
    history: item.history,
  };
}

export function confirmDuplicate(
  openCycle: boolean,
  draft: ItemDraft,
): { created: ItemDraft | null; code: typeof duplicateRefusal | null } {
  if (openCycle) {
    return { created: null, code: duplicateRefusal };
  }
  return { created: draft, code: null };
}
