import { expect, it } from 'bun:test';
import type { Live } from '../../../live.ts';
import type { PassingPart, PassingView } from '../../../passing.ts';
import { allPassing, pointScale } from './traffic-map.tsx';

const part = (requests: number) => ({ requests, failed: 0, averageMs: 1 });
const stateOf = (passing: PassingView | null) => ({ nginx: { passing } as Live['nginx'] });

it('040/FR-025 the title of the drawing is the sum of its parts, and nothing when unread', () => {
  const parts: Record<PassingPart, ReturnType<typeof part>> = {
    pages: part(5), app: part(4), office: part(3), site: part(2), api: part(1), nginx: part(10),
  };
  expect(allPassing(stateOf({ minutes: 5, visitors: 2, parts } as PassingView))).toBe(25);
  expect(allPassing(stateOf(null))).toBeNull();
  expect(allPassing({})).toBeNull();
});

it('040/FR-025 gives one scale to the whole drawing, and never divides by nothing', () => {
  expect(pointScale([null, 0])).toBe(1);
  expect(pointScale([6, 0.1])).toBe(1);
  expect(pointScale([61, 0.1])).toBe(100);
});
