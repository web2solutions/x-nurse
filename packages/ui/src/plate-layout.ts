/** The parts of an animal that a fillet does not stand for: organs, feet, and meat on the bone. */
export const organShapes = [
  'liver', 'heart', 'hearts', 'kidney', 'tongue', 'tripe', 'brain', 'gizzard', 'lung', 'spleen',
  'sweetbread', 'ear', 'trotter', 'birdFoot', 'drumstick', 'wing', 'ribs',
] as const;

export type OrganShape = (typeof organShapes)[number];

/** What comes from the sea and is not a fish. */
export const seaShapes = [
  'oyster', 'mussel', 'clam', 'scallop', 'abalone', 'whelk', 'shrimp', 'crab', 'lobster',
  'spinyLobster', 'squid', 'cuttlefish', 'octopus',
] as const;

export type SeaShape = (typeof seaShapes)[number];

/** What grows, or is baked, and has a form that no other food has. */
export const gardenShapes = [
  'asparagus', 'okra', 'sprout', 'celery', 'radish', 'pistachio', 'walnut', 'peanut', 'cheeseBread',
  'roll', 'flatbread', 'pineapple', 'fig', 'guava', 'olive', 'greenOlive', 'popcorn', 'jelly',
] as const;

export type GardenShape = (typeof gardenShapes)[number];

/** The eggs that are not the fried egg of a hen. */
export const eggShapes = ['eggWhite', 'yolk', 'quailEgg', 'duckEgg'] as const;

export type EggShape = (typeof eggShapes)[number];

/** What the plate in 3D draws (decision 0050). Kept apart from Three.js, so a page can plan it. */
export const plateShapes = [
  'salmon', 'fish', 'chicken', 'beef', 'egg', 'tofu', 'cheese', 'yogurt',
  'drink', 'chickpea', 'bean', 'rice', 'quinoa', 'oat', 'bread', 'pasta', 'sweetPotato', 'potato',
  'broccoli', 'cauliflower', 'spinach', 'kale', 'lettuce', 'tomato', 'cucumber', 'zucchini', 'onion', 'carrot',
  'avocado', 'banana', 'apple', 'pear', 'strawberry', 'citrus', 'orange', 'mango', 'grape',
  'garlic', 'redPepper', 'greenPepper', 'eggplant', 'mushroom', 'corn', 'pea', 'almond', 'cashew',
  'chocolate', 'seed', 'oil', 'honey', 'mound', 'scoop', 'sausage', 'coldCut', 'bacon', 'mince',
  'candy', 'cake', 'pudding', 'watermelon', 'vanillaCake',
  'blackBean', 'whiteBean', 'paleBean', 'lentil', 'soy', 'hazelnut', 'whiteCheese', 'papaya', 'plum',
  'purpleCabbage', 'seaweed', ...eggShapes, ...gardenShapes, ...organShapes, ...seaShapes,
] as const;

export type PlateShape = (typeof plateShapes)[number];

/** The first name that matches wins, so a narrower name comes before a wider one. */
const byName: readonly [RegExp, PlateShape][] = [
  // Powders are measured with their scoop.
  [/^(whey|albumina|caseina|gelatina sem sabor)/u, 'scoop'],
  // An organ looks like itself, whatever the animal.
  [/^figado/u, 'liver'],
  [/^coracao de (frango|galinha|peru|pato)/u, 'hearts'],
  [/^coracao (bovino|suino|de (boi|cordeiro|porco|vitela))/u, 'heart'],
  [/^(rim|rins)\b/u, 'kidney'],
  [/^lingua\b/u, 'tongue'],
  [/^(bucho|dobradinha)/u, 'tripe'],
  [/^miolos? (bovino|suino|de (boi|cordeiro|porco|vitela))/u, 'brain'],
  [/^moela/u, 'gizzard'],
  [/^pulmao/u, 'lung'],
  [/^baco\b/u, 'spleen'],
  [/^(timo|pancreas)\b/u, 'sweetbread'],
  [/^orelha de porco/u, 'ear'],
  [/^pe de porco/u, 'trotter'],
  [/^pe de (galinha|frango)/u, 'birdFoot'],
  [/^(coxa|sobrecoxa) de/u, 'drumstick'],
  [/^asa de/u, 'wing'],
  [/^(costela|carre)\b/u, 'ribs'],
  // What was done to the meat comes before the animal it came from.
  [/^(gordura|sebo)/u, 'oil'],
  [/moid[ao]/u, 'mince'],
  [/^(linguica|salsicha|bratwurst|kielbasa)/u, 'sausage'],
  [/^(salame|pepperoni|mortadela|presunto|pastrami|carne curada|bacon canadense)/u, 'coldCut'],
  [/^(bacon|pancetta|toucinho|torresmo|barriga de porco|papada)/u, 'bacon'],
  [/^(pato|file de pato|pombo|faisao|carne de (codorna|galo|ganso))/u, 'chicken'],
  [/^file de peixe/u, 'fish'],
  [/^clara de ovo/u, 'eggWhite'],
  [/^gema/u, 'yolk'],
  [/^ovos? de codorna/u, 'quailEgg'],
  [/^ovos? de pat[ao]/u, 'duckEgg'],
  [/^ovo/u, 'egg'],
  // Milk is white in the glass and on the plate, as yogurt is.
  [/^(leite|kefir|leitelho)\b/u, 'yogurt'],
  // Without accents, the cuts of beef "chã de dentro" and "chã de fora" read as tea.
  [/^(suco|refrigerante|cafe|vinagre|cha(?! de (dentro|fora)))\b/u, 'drink'],
  [/^(mel|melado)\b/u, 'honey'],
  [/^manteiga/u, 'cheese'],
  [/^(oleo|azeite|banha)/u, 'oil'],
  [/^(creme|meio a meio|requeijao)/u, 'yogurt'],
  [/^(atum|bacalhau|sardinha)/u, 'fish'],
  [/^(salmao|truta)/u, 'salmon'],
  [/^ostra/u, 'oyster'],
  [/^mexilh(ao|oes)/u, 'mussel'],
  [/^ameijoa/u, 'clam'],
  [/^vieira/u, 'scallop'],
  [/^abalone/u, 'abalone'],
  [/^buzio/u, 'whelk'],
  [/^camarao/u, 'shrimp'],
  [/^(caranguejo|siri)/u, 'crab'],
  [/^lagosta espinhosa/u, 'spinyLobster'],
  [/^lagost(a|im)/u, 'lobster'],
  [/^lula/u, 'squid'],
  [/^sepia/u, 'cuttlefish'],
  [/^polvo/u, 'octopus'],
  [/^(tofu)/u, 'tofu'],
  [/^aspargo/u, 'asparagus'],
  [/^quiabo/u, 'okra'],
  [/^couve-de-bruxelas/u, 'sprout'],
  [/^aipo/u, 'celery'],
  [/^rabanete/u, 'radish'],
  [/^(repolho roxo|radicchio)/u, 'purpleCabbage'],
  [/^(kelp|nori|wakame)/u, 'seaweed'],
  [/^feijao preto/u, 'blackBean'],
  [/^feijao branco/u, 'whiteBean'],
  [/^feijao (carioca|fradinho)/u, 'paleBean'],
  [/^lentilha/u, 'lentil'],
  [/^soja\b/u, 'soy'],
  [/^pistache/u, 'pistachio'],
  [/^(nozes|noz peca)/u, 'walnut'],
  [/^(avela|macadamia)/u, 'hazelnut'],
  [/^amendoim/u, 'peanut'],
  [/^pao de queijo/u, 'cheeseBread'],
  [/^pao frances/u, 'roll'],
  [/^(pao sirio|tapioca)/u, 'flatbread'],
  [/^abacaxi/u, 'pineapple'],
  [/^mamao/u, 'papaya'],
  [/^goiaba/u, 'guava'],
  [/^figo/u, 'fig'],
  [/^ameixa/u, 'plum'],
  [/^azeitona verde/u, 'greenOlive'],
  [/^azeitona/u, 'olive'],
  [/^(queijo )?mussarela|^ricota|^queijo (minas|coalho|feta|de cabra|cottage|brie|camembert|neufchatel)/u, 'whiteCheese'],
  [/^pipoca/u, 'popcorn'],
  [/^gelatina/u, 'jelly'],
  [/^bolo de baunilha/u, 'vanillaCake'],
  [/^iogurte/u, 'yogurt'],
  [/frango|galinha|peru/u, 'chicken'],
  [/^grao-de-bico/u, 'chickpea'],
  [/^arroz/u, 'rice'],
  [/^quinoa/u, 'quinoa'],
  [/^(aveia|cevada|centeio|trigo)/u, 'oat'],
  [/^macarrao/u, 'pasta'],
  [/^batata doce/u, 'sweetPotato'],
  [/^(batata|mandioca|nabo|daikon|couve-rabano)/u, 'potato'],
  [/^brocolis/u, 'broccoli'],
  [/^couve-flor/u, 'cauliflower'],
  [/^(espinafre|rucula|agriao)/u, 'spinach'],
  [/^couve/u, 'kale'],
  [/^(alface|repolho|acelga|escarola|chucrute)/u, 'lettuce'],
  [/^alcachofra/u, 'kale'],
  [/^tomate/u, 'tomato'],
  [/^(pepino|picles)/u, 'cucumber'],
  [/^(abobrinha|chuchu)/u, 'zucchini'],
  [/^(cebolinha|alho poro)/u, 'spinach'],
  [/^cebola/u, 'onion'],
  [/^alho/u, 'garlic'],
  [/^pimentao verde/u, 'greenPepper'],
  [/^(pimentao|pimenta (malagueta|caiena))/u, 'redPepper'],
  [/^berinjela/u, 'eggplant'],
  [/^(cogumelo|shiitake|champignon|portobello)/u, 'mushroom'],
  [/^(milho|cuscuz de milho)/u, 'corn'],
  [/^ervilha/u, 'pea'],
  [/^cenoura/u, 'carrot'],
  [/^abacate/u, 'avocado'],
  [/^banana/u, 'banana'],
  [/^maca\b/u, 'apple'],
  [/^pera\b/u, 'pear'],
  [/^morango/u, 'strawberry'],
  [/^(limao|lima)\b/u, 'citrus'],
  [/^(laranja|tangerina|mexerica)/u, 'orange'],
  [/^manga/u, 'mango'],
  [/^uva/u, 'grape'],
  [/^melancia/u, 'watermelon'],
  [/^(semente|papoula|caviar|ovas)/u, 'seed'],
  [/^pasta de/u, 'mound'],
  [/^castanha de caju/u, 'cashew'],
  [/^(amendoa|noz|castanha)/u, 'almond'],
  [/^chocolate/u, 'chocolate'],
  [/^bala\b/u, 'candy'],
  [/^bolo/u, 'cake'],
  [/^pudim/u, 'pudding'],
  [/^doce de/u, 'mound'],
];

const byCategory: Readonly<Record<string, PlateShape>> = {
  Carnes: 'beef',
  Laticínios: 'cheese',
  Ovos: 'egg',
  Grãos: 'bread',
  Frutas: 'apple',
  Vegetais: 'spinach',
  Leguminosas: 'bean',
  Oleaginosas: 'cashew',
  'Óleos e Gorduras': 'oil',
  Bebidas: 'drink',
  Doces: 'chocolate',
  'Frutos do Mar': 'fish',
};

const plain = (text: string): string => (
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
);

/** The shape of a food by its name, or the one of its category when it has none of its own. */
export function plateShapeOf(name: string, category: string | null): PlateShape {
  const own = plain(name);
  return byName.find(([pattern]) => pattern.test(own))?.[1] ?? byCategory[category ?? ''] ?? 'mound';
}

/** What holds a food that does not stand on a plate by itself, and the color of what is inside. */
export type Vessel = { readonly kind: 'glass' | 'shaker' | 'bowl'; readonly tone: string };

/** A drink stands on the table. Everything else is served on a plate. */
export const isDrink = (food: PlateShape | Vessel | undefined): food is Vessel => (
  typeof food === 'object' && food.kind !== 'bowl'
);

/** The first name that matches wins. */
const vessels: readonly [RegExp, Vessel][] = [
  // Protein powders are drunk, from the cup they are shaken in.
  [/^(whey|albumina|caseina)/u, { kind: 'shaker', tone: '#f0dcb8' }],
  [/^cafe/u, { kind: 'glass', tone: '#2b1609' }],
  [/^cha verde/u, { kind: 'glass', tone: '#b9b45a' }],
  [/^cha(?! de (dentro|fora))\b/u, { kind: 'glass', tone: '#8a3b12' }],
  [/^refrigerante/u, { kind: 'glass', tone: '#35160b' }],
  [/^suco de laranja/u, { kind: 'glass', tone: '#f7a21b' }],
  [/^suco de (melancia|tomate)/u, { kind: 'glass', tone: '#dc4430' }],
  [/^suco de morango/u, { kind: 'glass', tone: '#e5405e' }],
  [/^suco de uva/u, { kind: 'glass', tone: '#5b2360' }],
  [/^suco/u, { kind: 'glass', tone: '#e9bd45' }],
  [/^vinagre/u, { kind: 'bowl', tone: '#c98f3a' }],
  [/^(leite|kefir|leitelho|meio a meio)\b/u, { kind: 'glass', tone: '#fffdf6' }],
  [/^(iogurte|creme|requeijao)/u, { kind: 'bowl', tone: '#fffaf0' }],
  [/^oleo de dende/u, { kind: 'bowl', tone: '#d9531e' }],
  [/^(oleo de coco|banha|sebo|gordura)/u, { kind: 'bowl', tone: '#f7f1e3' }],
  [/^(oleo|azeite|manteiga de garrafa)/u, { kind: 'bowl', tone: '#e0b11f' }],
  [/^(mel|melado)\b/u, { kind: 'bowl', tone: '#d98a14' }],
  [/^maionese/u, { kind: 'bowl', tone: '#f6ecc2' }],
  [/^mostarda$/u, { kind: 'bowl', tone: '#d9a516' }],
  [/^raiz-forte/u, { kind: 'bowl', tone: '#efe9d8' }],
  [/^pasta de/u, { kind: 'bowl', tone: '#b07a45' }],
  [/^doce de leite/u, { kind: 'bowl', tone: '#b3692a' }],
  [/^doce de abobora/u, { kind: 'bowl', tone: '#e07a1f' }],
];

/** What a food served alone comes in; null for a food that goes on the plate. */
export function vesselOf(name: string): Vessel | null {
  const own = plain(name);
  return vessels.find(([pattern]) => pattern.test(own))?.[1] ?? null;
}

/** One food on the plate. `x` and `y` go from the center, and 100 is the edge of the plate. */
export type PlateItem = {
  readonly key: string;
  readonly name: string;
  readonly shape: PlateShape;
  readonly x: number;
  readonly y: number;
  readonly size: number;
};

export type Spot = {
  readonly x: number; readonly z: number; readonly turn: number; readonly tone: number;
  /** From 0 at the center to 1 at the edge of the food. */
  readonly out: number;
};

/** Pieces spread like seeds in a flower: even, and the same on every drawing. */
export function spots(count: number, reach: number): Spot[] {
  const length = Math.max(1, Math.round(count));
  return Array.from({ length }, (_, index) => {
    const out = length === 1 ? 0 : Math.sqrt((index + 0.5) / length);
    const angle = index * 2.39996 + 0.6;
    return {
      x: Math.cos(angle) * out * reach,
      z: Math.sin(angle) * out * reach,
      turn: index * 1.344,
      tone: (index * 7) % 5,
      out,
    };
  });
}
