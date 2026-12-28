import { describe, expect, it } from 'bun:test';
import type { PublicFoodSummary } from '@x-nurse/contracts';
import {
  dietLabel, foldFoodChoice, foodChoiceMatches, foodHref, foodNameGap, foodOtherName,
  foodShortcut, foodTitle, narrowFoods, readFoodQuery,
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
  scientificName: null,
  glycemicIndex: null,
  aliases: [],
  diets: [],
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
    expect(dietLabel('vegana')).toBe('Vegana');
    expect(foldFoodChoice('Cetogênica')).toBe('cetogenica');
    expect(foodChoiceMatches('Cetogênica', 'Ceto')).toBe(true);
    expect(foodChoiceMatches('Grãos', 'Graos')).toBe(true);
    expect(foodChoiceMatches('Cetogênica', 'paleo')).toBe(false);
    expect(dietLabel('outra')).toBe('outra');
    expect(foodTitle(food(null, null))).toBe('Alimento');
    expect(foodNameGap(food(null, null))).toBeNull();
    expect(foodOtherName(food('Arroz', 'Arroz'))).toBeNull();
  });

  it('drops an unknown category and keeps an alias row the API already returned', () => {
    expect(readFoodQuery({ categoria: 'Inventada', vista: 'tabela', ordem: 'categoria' })).toEqual({
      q: '', categoria: '', dieta: '', glicemia: '', ordem: 'categoria', vista: 'tabela',
    });
    const rows = [
      food('Aveia', 'Oats', 'Grãos'),
      food(null, 'Whey', 'Suplementos'),
    ];
    expect(narrowFoods(rows, { categoria: 'Suplementos', ordem: 'nome' }).map(foodTitle)).toEqual(['Whey']);
    expect(foodHref(
      {
        q: 'aveia', categoria: 'Grãos', dieta: '', glicemia: '', ordem: 'nome', vista: 'grade',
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

  it('keeps a selected group on the ranking and drops a food without a published GI', () => {
    const grain = {
      ...food('Aveia', 'Oats', 'Grãos'),
      macros: {
        calories: 390, protein: 14, carbohydrate: 66, fat: 7,
      },
    };
    const meat = {
      ...food('Frango', 'Chicken', 'Carnes'),
      macros: {
        calories: 165, protein: 31, carbohydrate: 0, fat: 4,
      },
      glycemicIndex: 0,
    };
    const rows = [grain, meat];
    expect(narrowFoods(rows, { categoria: 'Grãos', ordem: 'proteina' }).map(foodTitle)).toEqual(['Aveia']);
    expect(narrowFoods(rows, {
      categoria: '', ordem: 'nome', glicemia: 'baixo',
    }).map(foodTitle)).toEqual(['Frango']);
    expect(narrowFoods([{ ...grain, glycemicIndex: 80 }, meat], {
      categoria: '', ordem: 'nome', glicemia: 'alto',
    }).map(foodTitle)).toEqual(['Aveia']);
    expect(narrowFoods([{ ...grain, diets: ['cetogenica'] }, meat], {
      categoria: '', ordem: 'nome', dieta: 'cetogenica',
    }).map(foodTitle)).toEqual(['Aveia']);
    expect(narrowFoods(rows, {
      categoria: '', ordem: 'nome', dieta: 'jejum-intermitente',
    })).toHaveLength(2);
    expect(narrowFoods(rows, { categoria: '', ordem: 'categoria' }).map(foodTitle))
      .toEqual(['Frango', 'Aveia']);
  });
});

it('019/T-010 distinguishes namesakes without inventing an energy value', () => {
  const grain = food('Arroz', null);
  expect(foodShortcut(grain)).toBe('Arroz');
  const twin = { ...grain, duplicateName: true };
  expect(foodShortcut(twin)).toBe('Arroz · composição diferente');
  const macros = {
    calories: 0, carbohydrate: 0, protein: 0, fat: 0,
  };
  expect(foodShortcut({ ...twin, macros })).toBe('Arroz · 0 kcal/100 g');
});
