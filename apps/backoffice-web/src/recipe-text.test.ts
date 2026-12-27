import { describe, expect, test } from 'bun:test';
import {
  amountText, dayLabel, labelOf, nextAfter, pointsOf, readAddress, ruleText, stateLabels, unitOf,
  writeAddress,
} from './pages/recipe-text';
import { officeAddress } from './pages/sign-in';

const pt = (text: string) => text;
const en = (_text: string, text: string) => text;

describe('037/FR-006 what deserves attention, in words', () => {
  test('each rule says what breaks it', () => {
    const said = (reason: string, detail: string) => Object.values(ruleText(reason, detail, pt)).join('. ');
    expect([
      ['energy', '400 of 450 kcal'], ['energy', 'unknown of 450 kcal'], ['food', 'Tainha'],
      ['occasion', 'ceia'], ['diet', 'dash: sodium'], ['diet', 'cetogenica: carbohydrate'],
      ['diet', 'atkins: phase'], ['diet', 'vegana: Ovo'], ['steps', 'Alho'],
      ['duplicate', 'pao-com-ovo'], ['other', 'x'],
    ].map(([reason, detail]) => said(reason!, detail!))).toEqual([
      'Energia abaixo do mínimo. Tem 400 kcal e o mínimo é 450 kcal.',
      'Energia abaixo do mínimo. Falta a energia de um alimento. O mínimo é 450 kcal.',
      'Alimento fora do catálogo. Tainha',
      'Momento desconhecido. ceia',
      'Não cabe na dieta DASH. Passa do limite de sódio, ou falta o valor.',
      'Não cabe na dieta Cetogênica. Passa do limite de carboidrato, ou falta o valor.',
      'Não cabe na dieta Atkins. Não cabe na fase indicada.',
      'Não cabe na dieta Vegana. Ovo',
      'Alimento sem passo. Nenhum passo cita Alho.',
      'Repete outra receita. pao com ovo',
      'other. x',
    ]);
  });

  test('the most serious point comes first, and what is kept is not said', () => {
    const limit = {
      nutrient: 'sodium', diet: 'dash', kind: 'most', limit: 600, amount: 590,
    } as const;
    const points = pointsOf({
      broken: { reason: 'steps', detail: 'Alho' },
      notes: ['Olhe o sal.'],
      differences: [{
        part: 'name', of: null, before: 'A', after: 'B',
      }],
      findings: {
        amounts: [{ nutrient: 'fiber', amount: null, unknownIn: ['Alho'] }],
        limits: [
          { ...limit, standing: 'close' },
          { ...limit, diet: 'vegana', standing: 'kept' },
          {
            nutrient: 'calories', diet: null, kind: 'least', limit: 450, amount: null, standing: 'broken',
          },
        ],
      },
    }, pt, 'pt');
    expect(points.map(({ tone, title, detail }) => [tone, title, detail])).toEqual([
      ['danger', 'Alimento sem passo', 'Nenhum passo cita Alho.'],
      ['info', 'Versão nova', 'Difere em 1 do que os membros leem hoje. Veja em Mudanças.'],
      ['note', 'Anotação', 'Olhe o sal.'],
      ['danger', 'Energia fora do limite', '? kcal · mínimo 450 kcal'],
      ['warning', 'Sódio perto do limite', '590 mg · limite 600 mg · DASH'],
      ['info', 'Fibra sem valor completo', 'Falta em: Alho.'],
    ]);
  });

  test('numbers, days, and unknown keys', () => {
    expect([amountText(9.84, 'pt'), amountText(9.84, 'en'), amountText(1234.5, 'pt')])
      .toEqual(['9,8', '9.8', '1.235']);
    expect([unitOf('sodium'), unitOf('fat')]).toEqual(['mg', 'g']);
    expect([dayLabel('rest', en), dayLabel('training', pt)]).toEqual(['rest day', 'dia de treino']);
    expect([labelOf(stateLabels, 'reread', en), labelOf(stateLabels, 'later', pt)])
      .toEqual(['Read again', 'later']);
  });
});

describe('037/FR-003 the address says what is open', () => {
  test('a filter and a recipe come back from the address, and an unknown value does not', () => {
    const place = {
      filter: {
        q: 'pão', state: 'correct', occasion: 'meal', diet: 'dash',
      },
      recipe: 'id-1',
    } as const;
    expect(readAddress(writeAddress(place))).toEqual(place);
    expect(writeAddress({ filter: {}, recipe: null })).toBe('?estado=todas');
    expect(readAddress('?estado=todas&momento=ceia&dieta=x')).toEqual({
      filter: {
        q: undefined, state: undefined, occasion: undefined, diet: undefined,
      },
      recipe: null,
    });
  });

  test('the recipe after the last one is the one before it', () => {
    const entry = (id: string) => ({
      id, name: id, state: 'reread' as const, occasion: 'meal' as const, calories: 1, published: true,
    });
    const recipes = ['a', 'b', 'c'].map(entry);
    expect([nextAfter(recipes, 'a'), nextAfter(recipes, 'c'), nextAfter([entry('a')], 'a')])
      .toEqual(['b', 'b', null]);
  });
});

describe('037/FR-003 sign-in goes back only to an address of the backoffice', () => {
  test('anything else opens the panel', () => {
    expect(officeAddress('/receitas?estado=todas')).toBe('/receitas?estado=todas');
    ['//site.example', '/\\site.example', 'https://site.example', 'receitas', '', undefined, 7]
      .forEach((asked) => expect(officeAddress(asked)).toBe('/painel'));
  });
});
