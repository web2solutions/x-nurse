import type { DietPageView, RecipeSummaryView } from '@x-nurse/contracts';
import { formatNumber } from '../../format';
import { say, spoken, spokenTree } from '../../say';

export const occasionNames: Record<string, string> = spoken({
  breakfast: 'Desjejum',
  meal: 'Refeição',
  snack: 'Lanche',
  dessert: 'Sobremesa',
  'pre-training': 'Pré-treino',
  'post-training': 'Pós-treino',
});

export const dietNames: Record<string, string> = spoken({
  cetogenica: 'Cetogênica',
  'low-carb': 'Low carb',
  mediterranea: 'Mediterrânea',
  'jejum-intermitente': 'Jejum intermitente',
  paleo: 'Paleo',
  vegana: 'Vegana',
  iifym: 'IIFYM',
  detox: 'Detox',
  dash: 'DASH',
  atkins: 'Atkins',
});

export const weekdayNames = spokenTree(['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']);

/** What one portion supplies; a nutrient with no published value stays out. */
export function portionText(recipe: RecipeSummaryView): string {
  const parts = [
    recipe.calories === null ? null : `${formatNumber(recipe.calories, 0)} kcal`,
    recipe.protein === null ? null : `P ${formatNumber(recipe.protein, 0)} g`,
    recipe.carbohydrate === null ? null : `C ${formatNumber(recipe.carbohydrate, 0)} g`,
    recipe.fat === null ? null : `G ${formatNumber(recipe.fat, 0)} g`,
  ].filter((part) => part !== null);
  return parts.length === 0 ? say('Nutrientes da porção não publicados') : parts.join(' · ');
}

export function phaseText(phase: number | null): string | null {
  return phase === null ? null : `${say('Fase ')}${phase}${say(' de Atkins')}`;
}

export function windowNote(windowChoice: '16/8' | '5/2', lowDays: readonly number[]): string {
  if (windowChoice === '16/8') {
    return say('No 16/8 as refeições ficam entre 12:00 e 20:00. O diário não trava fora dessa janela.');
  }
  if (lowDays.length < 2) {
    return say('No 5:2, marque dois dias de menor energia. O cardápio do dia de alimentação não vale nesses dias. O diário não trava.');
  }
  const names = lowDays.map((day) => weekdayNames[day]).join(' e ');
  return `${say('No 5:2 os dias de menor energia marcados são ')}${names}${say('. O cardápio do dia de alimentação não vale nesses dias, e não há outro no lugar.')}`;
}

/** Names the menu days the API held back, so an empty list has its reason (029/FR-042). */
export function menusInReview(page: DietPageView): string | null {
  if (page.lowEnergyToday) {
    return null;
  }
  const served = new Set(page.menus.map((menu) => menu.dayKind));
  if (served.size === 2) {
    return null;
  }
  const subject = served.size === 0
    ? say('Os cardápios desta dieta estão em revisão')
    : `${say('O cardápio do dia de ')}${served.has('training') ? 'descanso' : 'treino'}${say(' está em revisão')}`;
  return `${subject}${say(': ainda sem energia confirmada para um dia inteiro. As receitas continuam abaixo.')}`;
}
