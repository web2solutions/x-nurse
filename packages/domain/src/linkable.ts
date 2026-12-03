export type LinkCandidate = {
  id: string;
  state: string;
  expired: boolean;
  remaining: number;
};

export const linkableState = 'in use';

export function linkableItems(items: readonly LinkCandidate[]): LinkCandidate[] {
  return items.filter((item) => (
    item.state === linkableState && !item.expired && item.remaining > 0
  ));
}
