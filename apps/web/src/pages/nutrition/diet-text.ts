import type { DietDayView, DietPageView, RecipeSummaryView } from '@x-nurse/contracts';
import { formatNumber } from '../../format';

export const occasionNames: Record<string, string> = {
  breakfast: 'Desjejum',
  meal: 'Refeição',
  snack: 'Lanche',
  dessert: 'Sobremesa',
  'pre-training': 'Pré-treino',
  'post-training': 'Pós-treino',
};

export const dietNames: Record<string, string> = {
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
};

export const weekdayNames = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

/** What one portion supplies; a nutrient with no published value stays out. */
export function portionText(recipe: RecipeSummaryView): string {
  const parts = [
    recipe.calories === null ? null : `${formatNumber(recipe.calories, 0)} kcal`,
    recipe.protein === null ? null : `P ${formatNumber(recipe.protein, 0)} g`,
    recipe.carbohydrate === null ? null : `C ${formatNumber(recipe.carbohydrate, 0)} g`,
    recipe.fat === null ? null : `G ${formatNumber(recipe.fat, 0)} g`,
  ].filter((part) => part !== null);
  return parts.length === 0 ? 'Nutrientes da porção não publicados' : parts.join(' · ');
}

export function phaseText(phase: number | null): string | null {
  return phase === null ? null : `Fase ${phase} de Atkins`;
}

/** The hours of the 16/8 window, and the last whole hour at which it can start (029/FR-045). */
export const windowHours = 8;
export const latestStart = 24 - windowHours;

/** An hour of the day as a clock shows it; 12.5 is 12:30. */
export const hourText = (hour: number): string => (
  `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`
);

/**
 * The hour of each meal for the window on the screen. The server answers for the stored one,
 * which starts with the breakfast.
 */
export function mealHours(
  menus: DietPageView['menus'],
  windowStart: number,
): Map<string, number> {
  const hours = new Map(menus.flatMap(({ occasion, serveAt }) => {
    const [hour, minute] = serveAt?.split(':') ?? [];
    return hour === undefined || minute === undefined
      ? [] : [[occasion as string, Number(hour) + Number(minute) / 60] as const];
  }));
  const stored = hours.get('breakfast');
  return stored === undefined ? hours : new Map([...hours].map(([occasion, hour]) => (
    [occasion, hour + windowStart - stored]
  )));
}

export function windowNote(
  windowChoice: '16/8' | '5/2',
  lowDays: readonly number[],
  windowStart = 12,
): string {
  if (windowChoice === '16/8') {
    const start = hourText(windowStart);
    const end = hourText(windowStart + windowHours);
    return `No 16/8 as refeições ficam entre ${start} e ${end}. O diário não trava fora dessa janela.`;
  }
  if (lowDays.length < 2) {
    return 'No 5:2, marque dois dias de menor energia. O cardápio do dia de alimentação não vale nesses dias. O diário não trava.';
  }
  const names = lowDays.map((day) => weekdayNames[day]).join(' e ');
  return `No 5:2 os dias de menor energia marcados são ${names}. O cardápio do dia de alimentação não vale nesses dias, e não há outro no lugar.`;
}

/** What the strip says of today's diary against the diet (029/FR-040). */
export function diaryStrip(day: DietDayView): string {
  if (day.diaryEmpty) {
    return 'Nada registrado hoje.';
  }
  if (day.leftOut.length === 0) {
    return 'Nenhum alimento de hoje sai desta dieta.';
  }
  return day.leftOut.map((food) => {
    if (food.reason === 'unclassified') {
      return `${food.name} não tem classificação.`;
    }
    return `${food.name} sai desta dieta.`;
  }).join(' ');
}

/** Energy of the scaled day against the target (029/FR-041). */
export function energyStrip(day: DietDayView): string {
  if (day.energy === 'no-target') {
    return 'Sem meta guardada. O dia aparece sem escala.';
  }
  if (day.energy === 'unknown' || day.totals.calories === null) {
    return 'A energia do dia não está publicada.';
  }
  if (day.energy === 'fits') {
    return `O dia cabe na meta: ${formatNumber(day.totals.calories, 0)} kcal.`;
  }
  if (day.energy === 'short') {
    return `Faltam ${formatNumber(day.energyGap ?? 0, 0)} kcal para a meta.`;
  }
  return `O dia passa ${formatNumber(day.energyGap ?? 0, 0)} kcal da meta.`;
}

/** The numeric ceiling of the diet, after the scale (029/FR-043). */
export function limitStrip(day: DietDayView): string | null {
  if (day.limit.kind === 'none') {
    return null;
  }
  if (day.limit.kind === 'unknown') {
    if (day.limit.nutrient === 'fiber') {
      return 'Não dá para calcular o carboidrato líquido: falta a fibra.';
    }
    if (day.limit.nutrient === 'sodium') {
      return 'Falta o sódio de algum alimento.';
    }
    return 'Falta o carboidrato de algum alimento.';
  }
  const unit = day.limit.nutrient === 'sodium' ? 'mg' : 'g';
  const amount = formatNumber(day.limit.amount, 0);
  const ceiling = formatNumber(day.limit.ceiling, 0);
  if (day.limit.kind === 'fits') {
    return `O limite cabe: ${amount} de ${ceiling} ${unit}.`;
  }
  return `O limite passa: ${amount} de ${ceiling} ${unit}.`;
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
    ? 'Os cardápios desta dieta estão em revisão'
    : `O cardápio do dia de ${served.has('training') ? 'descanso' : 'treino'} está em revisão`;
  return `${subject}: ainda sem energia confirmada para um dia inteiro. As receitas continuam abaixo.`;
}
