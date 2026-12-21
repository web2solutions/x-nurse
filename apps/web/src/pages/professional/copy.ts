import type { MealSlot } from '@x-nurse/contracts';

/** The English names the professional area shows (decision 0027); the member app keeps its own. */
export const mealNames: Record<MealSlot, string> = {
  breakfast: 'Breakfast',
  'morning-snack': 'Morning snack',
  lunch: 'Lunch',
  'afternoon-snack': 'Afternoon snack',
  dinner: 'Dinner',
  supper: 'Supper',
};

export const macroNames = { protein: 'Protein', carbohydrate: 'Carbohydrate', fat: 'Fat' } as const;

export const measureNames: Record<string, string> = {
  waistCm: 'Waist',
  hipCm: 'Hip',
  neckCm: 'Neck',
  chestMm: 'Chest',
  midaxillaryMm: 'Midaxillary',
  tricepsMm: 'Triceps',
  subscapularMm: 'Subscapular',
  abdomenMm: 'Abdomen',
  suprailiacMm: 'Suprailiac',
  thighMm: 'Thigh',
};

export const outcomeNames = { eaten: 'eaten as planned', replaced: 'replaced' } as const;

export const scaleNames = {
  hunger: { name: 'Hunger', levels: ['Not hungry', 'A little', 'Normal', 'Hungry', 'Very hungry'] },
  energy: { name: 'Energy', levels: ['Exhausted', 'Low', 'Normal', 'Good', 'Great'] },
  digestion: { name: 'Digestion', levels: ['Very bad', 'Bad', 'Fair', 'Good', 'Great'] },
} as const;

export const assessmentNames = {
  reason: 'Goal and reason',
  history: 'Health history',
  allergies: 'Allergies and intolerances',
  restrictions: 'Restrictions and preferences',
  routine: 'Routine',
} as const;

export const passwordCopy = {
  show: 'Show password',
  hide: 'Hide password',
  strength: 'Password strength',
  levels: { danger: 'Weak', accent: 'Good', success: 'Strong' },
} as const;
