import { describe, expect, test } from 'bun:test';
import {
  isDrink, organShapes, plateShapeOf, vesselOf,
} from './plate-layout';

describe('029/T-029 what each food looks like', () => {
  test.each([
    ['Fígado Bovino', 'liver'], ['Fígado de Frango', 'liver'], ['Coração Bovino', 'heart'],
    ['Coração de Frango', 'hearts'], ['Coração de peru', 'hearts'], ['Rim de porco', 'kidney'],
    ['Língua Bovina', 'tongue'], ['Bucho/Dobradinha', 'tripe'], ['Miolo bovino', 'brain'],
    ['Moela de peru', 'gizzard'], ['Pulmão bovino', 'lung'], ['Baço bovino', 'spleen'],
    ['Timo bovino', 'sweetbread'], ['Pâncreas bovino', 'sweetbread'], ['Orelha de porco', 'ear'],
    ['Pé de Porco', 'trotter'], ['Pé de Galinha', 'birdFoot'], ['Coxa de Frango', 'drumstick'],
    ['Asa de Frango', 'wing'], ['Costela Bovina', 'ribs'],
  ] as const)('draws %s as %s', (name, shape) => {
    expect(plateShapeOf(name, 'Carnes')).toBe(shape);
  });

  test.each([
    ['Ostra do Pacífico', 'oyster'], ['Mexilhão', 'mussel'], ['Amêijoa', 'clam'], ['Vieira', 'scallop'],
    ['Abalone', 'abalone'], ['Búzio', 'whelk'], ['Camarão Cozido', 'shrimp'], ['Caranguejo-real', 'crab'],
    ['Lagosta', 'lobster'], ['Lagostim', 'lobster'], ['Lagosta espinhosa', 'spinyLobster'],
    ['Lula', 'squid'], ['Sépia', 'cuttlefish'], ['Polvo', 'octopus'], ['Tainha', 'fish'],
  ] as const)('draws %s as %s', (name, shape) => {
    expect(plateShapeOf(name, 'Frutos do Mar')).toBe(shape);
  });

  test.each([
    ['Aspargos', 'asparagus'], ['Quiabo', 'okra'], ['Couve-de-bruxelas', 'sprout'], ['Couve-flor', 'cauliflower'],
    ['Repolho roxo', 'purpleCabbage'], ['Repolho', 'lettuce'], ['Nori', 'seaweed'], ['Rabanete', 'radish'],
    ['Feijão Preto', 'blackBean'], ['Feijão Branco', 'whiteBean'], ['Feijão Carioca', 'paleBean'],
    ['Soja', 'soy'], ['Óleo de Soja', 'oil'], ['Amendoim', 'peanut'], ['Óleo de Amendoim', 'oil'],
    ['Nozes', 'walnut'], ['Noz de pinho', 'almond'], ['Pão de queijo', 'cheeseBread'], ['Queijo minas frescal', 'whiteCheese'],
    ['Queijo prato', 'cheese'], ['Abacaxi', 'pineapple'], ['Suco de Abacaxi', 'drink'], ['Azeitona verde', 'greenOlive'],
    ['Gelatina', 'jelly'], ['Gelatina sem sabor', 'scoop'], ['Bolo de Chocolate', 'cake'], ['Pipoca de Micro-ondas', 'popcorn'],
  ] as const)('draws %s as %s, in any group', (name, shape) => {
    expect(plateShapeOf(name, name.startsWith('Queijo prato') ? 'Laticínios' : null)).toBe(shape);
  });

  test('gives each egg its own drawing', () => {
    const names = ['Ovo de Galinha', 'Ovo de codorna', 'Ovo de pata', 'Clara de ovo', 'Gema de ovo'];
    expect(names.map((name) => plateShapeOf(name, 'Ovos')))
      .toEqual(['egg', 'quailEgg', 'duckEgg', 'eggWhite', 'yolk']);
  });

  test('keeps the cuts of meat and the hearts of plants out of the organs', () => {
    const organs: readonly string[] = organShapes;
    ['Patinho', 'Peito de Frango', 'Coxão Mole', 'Lombo Suíno'].forEach((name) => {
      expect(organs).not.toContain(plateShapeOf(name, 'Carnes'));
    });
    ['Coração de alcachofra', 'Coração de palmito', 'Miolo de pão'].forEach((name) => {
      expect(organs).not.toContain(plateShapeOf(name, 'Vegetais'));
    });
  });

  test('serves a drink in a glass and whey in a shaker, not on the plate', () => {
    expect(vesselOf('Suco de Uva')?.kind).toBe('glass');
    expect(vesselOf('Whey Protein')?.kind).toBe('shaker');
    expect(isDrink(vesselOf('Suco de Uva') ?? undefined)).toBe(true);
    expect(isDrink('beef')).toBe(false);
    expect(vesselOf('Patinho')).toBeNull();
  });
});
