/** The six meals a diary entry can belong to, in the order of the day (014/FR-001). */
export const mealSlots = [
  'breakfast',
  'morning-snack',
  'lunch',
  'afternoon-snack',
  'dinner',
  'supper',
] as const;

export type MealSlot = (typeof mealSlots)[number];
