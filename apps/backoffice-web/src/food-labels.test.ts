import { expect, test } from 'bun:test';
import { foodCategories } from '@x-nurse/contracts';
import foodLabel from './food-labels';

test('003/T-103 FR-023 food keys change language without translating free text', () => {
  const pt = (text: string) => text;
  const en = (_text: string, english: string) => english;
  foodCategories.forEach((name) => {
    expect(foodLabel(name, pt)).toBe(name);
    expect(foodLabel(name, en)).not.toBe(name);
  });
  expect(foodLabel('vitaminB9', pt)).toBe('Vitamina B9');
  expect(foodLabel('vitaminB9', en)).toBe('Vitamin B9');
  expect(foodLabel('calorie-mismatch', pt)).toBe('Calorias divergentes');
  expect(foodLabel('scoop', en)).toBe('Scoop');
  expect(foodLabel('Açaí integral', en)).toBe('Açaí integral');
  expect(foodLabel('constructor', pt)).toBe('constructor');
});
