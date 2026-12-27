import { describe, expect, test } from 'bun:test';
import type { RecipeSummaryView } from '@x-nurse/contracts';
import {
  arrange, dishName, drawingOf, drawnSize, energyShares, groupDishes, plateOf, waysInto,
} from './dish-data';

const food = (foodName: string, category: string | null, grams = 100) => ({
  foodName, category, grams,
});

describe('029/FR-004 a dish drawn from its foods and grams', () => {
  test('a food has its drawing, then the one of its category, then a plain one', () => {
    expect(drawingOf(food('Salmão', 'Frutos do Mar'))).toBe('salmon');
    expect(drawingOf(food('Óleo de Abacate', 'Óleos e Gorduras'))).toBe('oil');
    expect(drawingOf(food('Clara de ovo', 'Carnes'))).toBe('eggWhite');
    expect(drawingOf(food('Couve-flor', 'Vegetais'))).toBe('cauliflower');
    expect(drawingOf(food('Suco de Maçã', 'Bebidas'))).toBe('drink');
    expect(drawingOf(food('Tainha', 'Frutos do Mar'))).toBe('fish');
    expect(drawingOf(food('Maracujá', 'Frutas'))).toBe('apple');
    // A food of the catalog never borrows the drawing of another one the member can tell apart.
    expect([
      ['Atum', 'Carnes'], ['Laranja', 'Frutas'], ['Limão', 'Frutas'], ['Alho', 'Vegetais'],
      ['Cebolinha', 'Vegetais'], ['Pimentão vermelho', 'Vegetais'], ['Pimentão verde', 'Vegetais'],
      ['Milho Verde', 'Grãos'], ['Ervilha', 'Leguminosas'], ['Amêndoas', 'Oleaginosas'],
      ['Manga', 'Frutas'], ['Uva rubi', 'Frutas'], ['Shiitake', 'Vegetais'], ['Mel', 'Doces'],
      ['Berinjela', 'Vegetais'], ['Melancia', 'Frutas'], ['Suco de Uva', 'Bebidas'],
    ].map(([name, category]) => drawingOf(food(name!, category!)))).toEqual([
      'fish', 'orange', 'citrus', 'garlic', 'spinach', 'redPepper', 'greenPepper', 'corn', 'pea',
      'almond', 'mango', 'grape', 'mushroom', 'honey', 'eggplant', 'watermelon', 'drink',
    ]);
    expect([
      ['Pera', 'Frutas'], ['Semente de Chia', 'Oleaginosas'], ['Leite Integral', 'Bebidas'],
      ['Manteiga', 'Óleos e Gorduras'], ['Pasta de amêndoa', 'Oleaginosas'], ['Figo', 'Frutas'],
    ].map(([name, category]) => drawingOf(food(name!, category!))))
      .toEqual(['pear', 'seed', 'yogurt', 'cheese', 'mound', 'fig']);
    expect(drawingOf(food('Whey', 'Suplementos'))).toBe('scoop');
    expect([
      'Chã de Dentro', 'Chá Preto', 'Carne Moída Bovina 10% Gordura', 'Linguiça de Frango', 'Bacon',
      'Bacon canadense', 'Gordura de galinha', 'Carne de Codorna',
    ].map((name) => drawingOf(food(name, 'Carnes')))).toEqual([
      'beef', 'drink', 'mince', 'sausage', 'bacon', 'coldCut', 'oil', 'chicken',
    ]);
    expect(drawingOf(food('Saiu', null))).toBe('mound');
  });

  test('twice the grams is twice the area, and nothing leaves the plate', () => {
    const one = drawnSize('rice', 40);
    expect(drawnSize('rice', 80) ** 2).toBeCloseTo(2 * one ** 2);
    expect(drawnSize('rice', 100_000)).toBe(6);
    expect(drawnSize('rice', 0.01)).toBe(0.3);
  });

  test('the largest food goes first, a liquid under it, and one food in the middle', () => {
    const placed = arrange([
      food('Tomate', 'Vegetais', 30), food('Salmão', 'Frutos do Mar', 150), food('Iogurte Natural', 'Laticínios', 100),
    ], 1);
    expect(placed.map(({ drawing }) => drawing)).toEqual(['yogurt', 'salmon', 'tomato']);
    expect(arrange([food('Banana', 'Frutas')], 1)).toMatchObject([{ x: 0, y: 0 }]);
    expect(arrange([], 1)).toEqual([]);
  });

  test('a heaped plate keeps growing and stays on the plate', () => {
    const dinner = [food('Salmão', 'Frutos do Mar', 150), food('Arroz Branco', 'Grãos', 150)];
    const [two, four] = [arrange(dinner, 2)[0]!.size, arrange(dinner, 4)[0]!.size];
    expect(four).toBeGreaterThan(two);
    expect(arrange(dinner, 40)[0]!.size).toBeLessThan(1.7);
  });

  test('in a list a light dish fills the plate and keeps its proportion', () => {
    const light = [food('Salmão', 'Frutos do Mar', 20), food('Batata Doce', 'Vegetais', 10)];
    const [large, small] = arrange(light, null);
    expect(large!.size).toBeGreaterThan(arrange(light, 1)[0]!.size);
    expect(large!.size / small!.size).toBeCloseTo(Math.SQRT2);
  });

  test('the same dish in other sizes is one group, and other foods make another', () => {
    const recipe = (name: string, calories: number, foodName: string) => ({
      name, calories, plate: [food(foodName, null)],
    }) as unknown as RecipeSummaryView;
    const groups = groupDishes([
      recipe('Ovo com Couve, lanche 1', 80, 'Ovo'), recipe('Ovo com Couve, refeição 1', 200, 'Ovo'),
      recipe('Ovo com Couve, lanche 2', 80, 'Clara de ovo'),
    ]);
    expect(groups.map(({ recipes }) => recipes.length)).toEqual([2, 1]);
    expect(groups[0]).toMatchObject({ dish: 'Ovo com Couve', shown: { calories: 200 } });
  });

  test('equal recipes of one occasion share a way in, and another size has its own', () => {
    const recipe = (id: string, occasion: string, grams: number) => ({
      id, occasion, name: `Ovo com Couve, ${occasion} ${id}`, calories: grams, plate: [food('Ovo', null, grams)],
    }) as unknown as RecipeSummaryView;
    const [group] = groupDishes([
      recipe('1', 'snack', 50), recipe('2', 'snack', 50), recipe('3', 'snack', 80), recipe('4', 'meal', 50),
    ]);
    expect(waysInto(group!, ['meal', 'snack']).map(({ id }) => id)).toEqual(['4', '1', '3']);
  });

  test('shares of the energy need the three macronutrients', () => {
    expect(energyShares({ protein: 9, carbohydrate: 0, fat: 4 }))
      .toEqual({ protein: 0.5, carbohydrate: 0, fat: 0.5 });
    expect(energyShares({ protein: 9, carbohydrate: null, fat: 4 })).toBeNull();
    expect(energyShares({ protein: 0, carbohydrate: 0, fat: 0 })).toBeNull();
  });

  test('only a numbered ending leaves the name', () => {
    expect(dishName('Salmão com Pepino, desjejum 1')).toEqual({ dish: 'Salmão com Pepino', variant: 'desjejum 1' });
    expect(dishName('Arroz, feijão e patinho')).toEqual({ dish: 'Arroz, feijão e patinho', variant: null });
  });

  test('a day on one plate joins the same food and keeps the seven heaviest', () => {
    const day = [
      food('Arroz', 'Grãos', 40), food('Arroz', 'Grãos', 80),
      ...Array.from({ length: 8 }, (_, index) => food(`Fruta ${index}`, 'Frutas', 10 + index)),
      { foodName: null, grams: 5 },
    ];
    const plate = plateOf(day);
    expect(plate).toHaveLength(7);
    expect(plate[0]).toEqual({ foodName: 'Arroz', category: 'Grãos', grams: 120 });
    expect(plate.at(-1)?.foodName).toBe('Fruta 2');
    expect(plateOf([{ foodName: null, grams: 5 }])).toEqual([{ foodName: '', category: null, grams: 5 }]);
    expect(plateOf([])).toEqual([]);
  });
});
