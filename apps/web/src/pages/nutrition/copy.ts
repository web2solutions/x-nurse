import type { MealSlot } from '@x-nurse/contracts';

/**
 * Every Portuguese text of the nutrition follow-up (spec 014), in one place, so a change of
 * language touches one file.
 */
export const mealNames: Record<MealSlot, string> = {
  breakfast: 'Café da manhã',
  'morning-snack': 'Lanche da manhã',
  lunch: 'Almoço',
  'afternoon-snack': 'Lanche da tarde',
  dinner: 'Jantar',
  supper: 'Ceia',
};

export const noMeal = 'Sem refeição';

export const macroNames = { protein: 'Proteína', carbohydrate: 'Carboidrato', fat: 'Gordura' } as const;

export const unitNames: Record<string, string> = {
  g: 'g', unit: 'porção', scoop: 'medida (scoop)', oz: 'onça (oz)', lb: 'libra (lb)',
};

export const weightSources = { training: 'Treinos', progress: 'Progresso' } as const;

export const missingNames: Record<string, string> = {
  biologicalSex: 'sexo biológico',
  dateOfBirth: 'data de nascimento',
  height: 'altura',
  weight: 'peso',
  age: 'idade de 9 anos ou mais',
};

/** What stopped a write, in words the member can act on. */
export const refusals: Record<string, string> = {
  'day-invalid': 'Escolha um dia até hoje.',
  'invalid-quantity': 'Informe uma quantidade maior que zero.',
  'serving-missing': 'Este alimento só aceita gramas, onças ou libras.',
  'serving-default': 'Este alimento só aceita gramas, onças ou libras.',
  'food-retired': 'Este alimento saiu do catálogo.',
  'nothing-to-copy': 'Não há nada para copiar nesse dia.',
  'portion-invalid': 'Informe a porção do rótulo em gramas.',
  'nutrient-missing': 'Preencha calorias, proteína, carboidrato e gordura.',
  'nutrient-invalid': 'Os valores do rótulo não podem ser negativos.',
  'macros-over-portion': 'Proteína, carboidrato e gordura somam mais que a porção. Confira o rótulo.',
};

export const genericFailure = 'Não foi possível salvar. Verifique a conexão e tente de novo.';

/** Evolução. */
export const evolutionCopy = {
  unlogged: 'sem registro',
  status: {
    inside: 'dentro da faixa',
    outside: 'fora da faixa',
    open: 'em andamento',
    logged: 'registrado, sem meta',
    gap: 'sem registro',
  },
  rangeRule: 'Dentro da faixa: energia entre 90% e 110% da meta do dia.',
  gapRule: 'Dia sem registro não vira zero e não entra nas médias.',
  expenditure: 'Cálculo: consumo médio menos 7.700 kcal por quilo ganho, dividido pelos dias entre os pesos. Não é uma prescrição.',
  labs: 'Valores como você registrou, sem faixa de referência e sem interpretação. Leve ao profissional que acompanha você.',
  reference: 'Referência: Dietary Reference Intakes por sexo e idade, tabelas publicadas pela Health Canada. Serve de comparação, não de prescrição.',
} as const;

/** Alimentos. */
export const foodsCopy = {
  allergens: 'O catálogo não informa alergênicos. A marca Evitar mostra só o que você marcou: confira sempre o rótulo.',
  noData: 'sem dado',
  measureSource: 'https://biblioteca.ibge.gov.br/visualizacao/livros/liv50000.pdf',
} as const;

export const measureNames: Record<string, string> = {
  waistCm: 'Cintura',
  hipCm: 'Quadril',
  neckCm: 'Pescoço',
  chestMm: 'Peitoral',
  midaxillaryMm: 'Axilar média',
  tricepsMm: 'Tríceps',
  subscapularMm: 'Subescapular',
  abdomenMm: 'Abdominal',
  suprailiacMm: 'Supra-ilíaca',
  thighMm: 'Coxa',
};

export const angleNames = { front: 'Frente', side: 'Lado', back: 'Costas' } as const;

export const weekdayNames = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'] as const;
