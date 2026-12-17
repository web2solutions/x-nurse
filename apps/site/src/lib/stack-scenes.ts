import type { Stack, StackSummary } from '@x-nurse/contracts';
import type { Prop } from '@x-nurse/ui/scene-layout';
import { horizon, memberHref } from './stack-timeline';

/** The colors of the blocks of a tower, in the order the compounds appear. */
export const blockColors = [
  '#818cf8', '#38bdf8', '#2dd4bf', '#a3e635', '#ffb454', '#ff7a66', '#f472b6', '#c084fc',
] as const;

const blockColor = (index: number): string => blockColors[index % blockColors.length]!;

/** How long a stack lasts, in weeks; null when its record states no weeks. */
export function weeksOf(stack: Pick<StackSummary, 'weekFrom' | 'weekTo' | 'span'>): number | null {
  if (stack.weekFrom === null || stack.weekTo === null) return null;
  const length = stack.weekTo - stack.weekFrom + 1;
  return stack.span === 'day' ? length / 7 : length;
}

/**
 * The tower of a stack in a list (005/FR-029): as tall as its weeks, one block for each compound.
 * Null when the record states no compounds or no weeks.
 */
export function stackTower(stack: StackSummary, tallest: number, color: string): Prop | null {
  const weeks = weeksOf(stack);
  if (!weeks || stack.compounds === 0) return null;
  return {
    kind: 'tower',
    color,
    // A year and a week stay in one picture: the height grows with the root of the time.
    height: Math.sqrt(weeks / Math.max(tallest, weeks)),
    floors: Array.from({ length: stack.compounds }, (_, index) => ({
      color: blockColor(index), on: true,
    })),
  };
}

/** One compound of a stack and when it is in; an empty list of times means all the time. */
export type StackBlock = {
  slug: string; name: string; href: string | null; color: string; times: [number, number][];
};
export type StackPlan = {
  name: string; href: string; span: 'week' | 'day'; length: number; blocks: StackBlock[];
};

/** The blocks of a stack over its time. It never carries a dose (005/AC-028.4). */
export function stackPlan(stack: Stack): StackPlan | null {
  const span = stack.members.find(({ weekFrom }) => weekFrom !== null)?.span ?? null;
  const length = horizon(stack.members.map(({ weekTo }) => weekTo));
  // Weeks and days in one record have no common ruler.
  const mixed = stack.members.some((member) => member.weekFrom !== null && member.span !== span);
  if (!span || !length || mixed) return null;
  const blocks = new Map<string, StackBlock>();
  stack.members.forEach(({
    slug, name, productType, weekFrom, weekTo,
  }) => {
    const block = blocks.get(slug) ?? {
      slug, name, href: memberHref(slug, productType), color: blockColor(blocks.size), times: [],
    };
    if (weekFrom !== null && weekTo !== null) block.times.push([weekFrom, weekTo]);
    blocks.set(slug, block);
  });
  return {
    name: stack.name, href: `/stacks/${stack.slug}`, span, length, blocks: [...blocks.values()],
  };
}

/** True when the compound is in at that week or day. */
export const isIn = ({ times }: StackBlock, at: number): boolean => (
  times.length === 0 || times.some(([from, to]) => at >= from && at <= to)
);

/** The stacks that open the guide: those whose blocks change most over the time. */
export function movingPlans(plans: readonly StackPlan[], limit = 6): StackPlan[] {
  const moves = (plan: StackPlan) => new Set(plan.blocks.flatMap(({ times }) => times.flat())).size;
  return [...plans]
    .sort((a, b) => moves(b) - moves(a) || b.blocks.length - a.blocks.length
      || a.name.localeCompare(b.name, 'pt-BR'))
    .slice(0, limit);
}
