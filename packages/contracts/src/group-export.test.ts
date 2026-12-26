import { expect, test } from 'bun:test';
import { groupExportPayloadSchema } from './group';

const { records } = groupExportPayloadSchema.shape;
const now = Object.fromEntries(Object.keys(records.shape).map((name) => [name, []]));
const without = (name: string) => (
  Object.fromEntries(Object.entries(now).filter(([key]) => key !== name))
);

test('029/FR-021 an export made before the plan kept its dishes still opens', () => {
  expect(records.parse(without('plannedDishes')).plannedDishes).toEqual([]);
  expect(records.parse({ ...now, plannedDishes: [{ name: 'Prato' }] }).plannedDishes)
    .toEqual([{ name: 'Prato' }]);
  expect(records.safeParse({ ...now, plannedDishes: null }).success).toBe(false);
  expect(records.safeParse({ ...now, plannedDishes: 'x' }).success).toBe(false);
  expect(records.safeParse(without('planItems')).success).toBe(false);
});
