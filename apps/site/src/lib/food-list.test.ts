import { describe, expect, it } from 'bun:test';
import type { PublicFoodSummary } from '@x-nurse/contracts';
import {
  foodHref, foodNameGap, foodOtherName, foodTitle, narrowFoods, readFoodQuery,
  type FoodSort,
} from './food-list';

const food = (
  namePt: string | null,
  nameEn: string | null,
  category: PublicFoodSummary['category'] = 'Grãos',
): PublicFoodSummary => ({
  id: namePt ?? nameEn ?? 'vazio',
  namePt,
  nameEn,
  category,
  macros: null,
});

describe('food list', () => {
  it('reads names without inventing a missing language', () => {
    const both = food('Arroz', 'Rice');
    expect(foodTitle(both)).toBe('Arroz');
    expect(foodOtherName(both)).toBe('Rice');
    expect(foodNameGap(both)).toBeNull();
    expect(foodNameGap(food('Abacate', null))).toBe('inglês');
    expect(foodTitle(food(null, 'Apple'))).toBe('Apple');
    expect(foodNameGap(food(null, 'Apple'))).toBe('português');
    expect(foodTitle(food(null, null))).toBe('Alimento');
    expect(foodNameGap(food(null, null))).toBeNull();
    expect(foodOtherName(food('Arroz', 'Arroz'))).toBeNull();
  });

  it('drops an unknown category and keeps an alias row the API already returned', () => {
    expect(readFoodQuery({ categoria: 'Inventada', vista: 'tabela', ordem: 'categoria' })).toEqual({
      q: '', categoria: '', ordem: 'categoria', vista: 'tabela',
    });
    const rows = [
      food('Aveia', 'Oats', 'Grãos'),
      food(null, 'Whey', 'Suplementos'),
    ];
    expect(narrowFoods(rows, { categoria: 'Suplementos', ordem: 'nome' }).map(foodTitle)).toEqual(['Whey']);
    expect(foodHref(
      {
        q: 'aveia', categoria: 'Grãos', ordem: 'nome', vista: 'grade',
      },
      { categoria: '' },
    )).toBe('/alimentos?q=aveia');
  });

  it('orders by protein and by energy, with the unknown foods last', () => {
    const of = (name: string, protein: number, calories: number): PublicFoodSummary => ({
      ...food(name, null),
      macros: {
        calories, protein, carbohydrate: 0, fat: 0,
      },
    });
    const rows = [food('Sem dado', null), of('Aveia', 14, 390), of('Atum', 25, 110), of('Alface', 14, 15)];
    const names = (ordem: FoodSort) => narrowFoods(rows, { categoria: '', ordem }).map(foodTitle);
    expect(names('proteina')).toEqual(['Atum', 'Alface', 'Aveia', 'Sem dado']);
    expect(names('leveza')).toEqual(['Alface', 'Atum', 'Aveia', 'Sem dado']);
    expect(readFoodQuery({ ordem: 'proteina' }).ordem).toBe('proteina');
    expect(readFoodQuery({ ordem: 'toString' }).ordem).toBe('nome');
  });
});
