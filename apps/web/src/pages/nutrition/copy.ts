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
