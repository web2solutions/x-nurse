import { describe, expect, it } from 'bun:test';
import type { PublicFoodSummary } from '@x-nurse/contracts';
import {
  activeFoodFilters, chosenFood, clearFoodFilters, dietLabel, foodDiets, foodHref, foodNameGap,
  foodOptions, foodOrders, foodOtherName, foodTitle, listStart, moreHref, narrowFoods, pageHref,
  plateHref, readFoodQuery, shownFoods,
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
    // 032/FR-004: the active language wins; the other published name remains available.
    expect(foodTitle(both, 'en')).toBe('Rice');
    expect(foodOtherName(both, 'en')).toBe('Arroz');
    expect(foodTitle(food('Abacate', null), 'en')).toBe('Abacate');
    expect(foodNameGap(both)).toBeNull();
    expect(foodNameGap(food('Abacate', null))).toBe('inglês');
    expect(foodTitle(food(null, 'Apple'))).toBe('Apple');
    expect(foodNameGap(food(null, 'Apple'))).toBe('português');
    expect(dietLabel('vegana')).toBe('Vegana');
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
    expect(narrowFoods(rows, { categoria: 'Suplementos', ordem: 'nome' }).map((row) => foodTitle(row))).toEqual(['Whey']);
    expect(foodHref(
      {
        q: 'aveia', categoria: 'Grãos', dieta: '', glicemia: '', ordem: 'proteina', vista: 'grade',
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
    const names = (ordem: FoodSort) => narrowFoods(rows, { categoria: '', ordem }).map((row) => foodTitle(row));
    expect(names('proteina')).toEqual(['Atum', 'Alface', 'Aveia', 'Sem dado']);
    expect(names('leveza')).toEqual(['Alface', 'Atum', 'Aveia', 'Sem dado']);
    expect(readFoodQuery({ ordem: 'proteina' }).ordem).toBe('proteina');
    expect(readFoodQuery({ ordem: 'toString' }).ordem).toBe('proteina');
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
    expect(narrowFoods(rows, { categoria: 'Grãos', ordem: 'proteina' }).map((row) => foodTitle(row))).toEqual(['Aveia']);
    expect(narrowFoods(rows, {
      categoria: '', ordem: 'nome', glicemia: 'baixo',
    }).map((row) => foodTitle(row))).toEqual(['Frango']);
    expect(narrowFoods([{ ...grain, glycemicIndex: 80 }, meat], {
      categoria: '', ordem: 'nome', glicemia: 'alto',
    }).map((row) => foodTitle(row))).toEqual(['Aveia']);
    expect(narrowFoods([{ ...grain, diets: ['cetogenica'] }, meat], {
      categoria: '', ordem: 'nome', dieta: 'cetogenica',
    }).map((row) => foodTitle(row))).toEqual(['Aveia']);
    expect(narrowFoods(rows, { categoria: '', ordem: 'categoria' }).map((row) => foodTitle(row)))
      .toEqual(['Frango', 'Aveia']);
  });
});

describe('food groups, options, and filters (023/FR-002)', () => {
  const one = (
    name: string,
    category: PublicFoodSummary['category'],
    diets: string[] | null,
    glycemicIndex: number | null = null,
  ): PublicFoodSummary => ({ ...food(name, null, category), diets, glycemicIndex });
  const bank = [
    one('Cogumelo', 'Outros', ['vegana', 'cetogenica']),
    one('Frango', 'Carnes', ['cetogenica']),
    one('Bacon', 'Carnes', ['cetogenica']),
    one('Aveia', 'Grãos', ['vegana'], 55),
    one('Arroz', 'Grãos', ['vegana'], 73),
    one('Novo', 'Grãos', null),
    one('Bala', 'Doces', []),
  ];

  it('AC-002.1 counts what each choice lists, for every combination of filters', () => {
    const groups = ['', 'Carnes', 'Doces', 'Grãos', 'Outros'];
    const diets = ['', 'cetogenica', 'vegana'];
    const bands = ['', 'baixo', 'alto'];
    const searches = [bank, bank.slice(2, 5), []];
    let checked = 0;
    searches.forEach((matched) => groups.forEach((categoria) => diets.forEach((dieta) => {
      bands.forEach((glicemia) => {
        const query = readFoodQuery({ categoria, dieta, glicemia });
        const options = foodOptions(bank, matched, query);
        [...options.groups, ...options.diets, ...options.glycemic].forEach((option) => {
          if (option.value === '') {
            expect(option.count).toBeNull();
            return;
          }
          const params = Object.fromEntries(new URL(option.href, 'http://site').searchParams);
          expect(narrowFoods(matched, readFoodQuery(params))).toHaveLength(option.count ?? -1);
          checked += 1;
        });
      });
    })));
    expect(checked).toBe(3 * 5 * 3 * 3 * (4 + 2 + 2));
  });

  it('finds the milk to drink in Bebidas too, and counts it there', () => {
    const milk = [
      one('Leite Integral', 'Laticínios', []), one('Kefir natural', 'Laticínios', []),
      one('Leitelho', 'Laticínios', []), one('Queijo prato', 'Laticínios', []),
      one('Leite condensado', 'Doces', []), one('Café preto', 'Bebidas', []),
    ];
    const names = (categoria: string) => (
      narrowFoods(milk, readFoodQuery({ categoria })).map((row) => foodTitle(row)).sort()
    );
    expect(names('Bebidas')).toEqual(['Café preto', 'Kefir natural', 'Leite Integral', 'Leitelho']);
    expect(names('Laticínios')).toHaveLength(4);
    const { groups } = foodOptions(milk, milk, readFoodQuery({}));
    expect(groups.map(({ label, count }) => [label, count])).toEqual([
      ['Bebidas', 4], ['Doces', 1], ['Leite e laticínios', 4],
    ]);
  });

  it('keeps every group in one order, with Outros last and the empty ones in place', () => {
    const { groups, diets, glycemic } = foodOptions(bank, bank, readFoodQuery({ dieta: 'cetogenica' }));
    expect(groups.map(({ label, count }) => [label, count])).toEqual([
      ['Carnes', 2], ['Doces', 0], ['Grãos', 0], ['Outros', 1],
    ]);
    expect(diets.map(({ label }) => label)).toEqual(['Todas', 'Cetogênica', 'Vegana']);
    expect(diets.filter(({ chosen }) => chosen).map(({ value }) => value)).toEqual(['cetogenica']);
    expect(glycemic).toHaveLength(3);
    const plain = foodOptions([one('Novo', 'Grãos', null)], [], readFoodQuery({}));
    expect(plain.diets).toEqual([]);
    expect(plain.glycemic).toEqual([]);
  });

  it('AC-002.3 removes one filter or all of them, and keeps the order and the view', () => {
    const query = readFoodQuery({
      q: 'fran', categoria: 'Carnes', dieta: 'atkins', glicemia: 'baixo', ordem: 'leveza', vista: 'tabela',
    });
    const filters = activeFoodFilters(query);
    expect(filters.map(({ label }) => label)).toEqual([
      'Busca: fran', 'Carnes', 'Cabe na Atkins', 'Índice glicêmico baixo',
    ]);
    expect(filters[1]?.href).toBe('/alimentos?q=fran&dieta=atkins&glicemia=baixo&ordem=leveza&vista=tabela');
    expect(clearFoodFilters(query)).toBe('/alimentos?ordem=leveza&vista=tabela');
    expect(activeFoodFilters(readFoodQuery({ ordem: 'leveza' }))).toEqual([]);
    expect(foodOrders(query).filter(({ chosen }) => chosen).map(({ label }) => label)).toEqual(['Menos kcal']);
  });

  it('AC-002.4 drops a diet that leaves no food out, and one nobody knows', () => {
    ['iifym', 'jejum-intermitente', 'inventada', 'toString'].forEach((dieta) => {
      expect(readFoodQuery({ dieta }).dieta).toBe('');
    });
    expect(Object.keys(foodDiets)).toHaveLength(8);
  });

  it('AC-004.3 never lists a food without a review under a diet', () => {
    Object.keys(foodDiets).forEach((dieta) => {
      expect(narrowFoods([one('Novo', 'Grãos', null)], { categoria: '', ordem: 'nome', dieta })).toEqual([]);
    });
  });

  it('keeps the page, the food in focus, and the number of cards in the address (023/AC-002.5)', () => {
    const query = readFoodQuery({ categoria: 'Ovos' });
    expect(pageHref(query, 0)).toBe('/alimentos?categoria=Ovos');
    expect(pageHref(query, 10)).toBe('/alimentos?categoria=Ovos&inicio=11');
    expect(listStart({ inicio: '11' })).toBe(10);
    ['', '-3', '1', 'x', '2.5'].forEach((inicio) => expect(listStart({ inicio })).toBe(0));
    expect(plateHref(query, 'a b')).toBe('/alimentos?categoria=Ovos&alimento=a+b');
    expect(chosenFood({ alimento: ['um', 'dois'] })).toBe('um');
    expect(moreHref(query, 24)).toBe('/alimentos?categoria=Ovos&mostrar=48');
    expect(shownFoods({ mostrar: '48' })).toBe(48);
    ['', '3', 'x', '1e99'].forEach((mostrar) => expect(shownFoods({ mostrar })).toBe(24));
  });

  it('offers the drinks when milk is the only one (023/AC-002.9)', () => {
    const dairy = [food('Leite integral', null, 'Laticínios'), food('Queijo', null, 'Laticínios')];
    const groups = (foods: PublicFoodSummary[]) => foodOptions(foods, foods, readFoodQuery({}))
      .groups.map(({ value, count }) => [value, count]);
    expect(groups(dairy)).toEqual([['Bebidas', 1], ['Laticínios', 2]]);
    expect(groups(dairy.slice(1))).toEqual([['Laticínios', 1]]);
  });
});

it('032/FR-004 the displayed English name also determines the alphabetic order', () => {
  const rows = [food('Abacate', 'Zucchini'), food('Beterraba', 'Apple')];
  const query = { categoria: '', ordem: 'nome' as const };
  expect(narrowFoods(rows, query).map((row) => row.namePt)).toEqual(['Abacate', 'Beterraba']);
  expect(narrowFoods(rows, query, 'en').map((row) => row.nameEn)).toEqual(['Apple', 'Zucchini']);
});

it('023/FR-002 same-result board navigation preserves expanded foods', () => {
  const query = readFoodQuery({ q: 'rice', vista: 'tabela' });
  expect(pageHref(query, 10, { mostrar: '72' })).toContain('mostrar=72');
  expect(pageHref(query, 0, { mostrar: '72' })).toContain('mostrar=72');
  expect(plateHref(query, 'food-1', { mostrar: '72' })).toContain('mostrar=72');
  expect(plateHref(query, 'food-1', { mostrar: 'invalid' })).not.toContain('mostrar');
  expect(foodHref(query, { q: 'beans' })).not.toContain('mostrar');
});
