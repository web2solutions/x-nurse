import type { MealSlot } from '@x-nurse/contracts';
import { say, spoken } from '../../say';

/** The English names the professional area shows (decision 0027); the member app keeps its own. */
export const mealNames: Record<MealSlot, string> = spoken({
  breakfast: 'Breakfast',
  'morning-snack': 'Morning snack',
  lunch: 'Lunch',
  'afternoon-snack': 'Afternoon snack',
  dinner: 'Dinner',
  supper: 'Supper',
});

export const macroNames = spoken({ protein: 'Protein', carbohydrate: 'Carbohydrate', fat: 'Fat' });

export const measureNames: Record<string, string> = spoken({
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
});

export const outcomeNames = spoken({ eaten: 'eaten as planned', replaced: 'replaced' });

export const scaleNames = {
  hunger: {
    get name() { return say('Hunger'); },
    get levels() { return ['Not hungry', 'A little', 'Normal', 'Hungry', 'Very hungry'].map((level) => say(level)); },
  },
  energy: {
    get name() { return say('Energy'); },
    get levels() { return ['Exhausted', 'Low', 'Normal', 'Good', 'Great'].map((level) => say(level)); },
  },
  digestion: {
    get name() { return say('Digestion'); },
    get levels() { return ['Very bad', 'Bad', 'Fair', 'Good', 'Great'].map((level) => say(level)); },
  },
};

export const assessmentNames = spoken({
  reason: 'Goal and reason',
  history: 'Health history',
  allergies: 'Allergies and intolerances',
  restrictions: 'Restrictions and preferences',
  routine: 'Routine',
});

export const passwordCopy = {
  get show() { return say('Show password'); },
  get hide() { return say('Hide password'); },
  get strength() { return say('Password strength'); },
  levels: {
    get danger() { return say('Weak'); },
    get accent() { return say('Good'); },
    get success() { return say('Strong'); },
  },
};
