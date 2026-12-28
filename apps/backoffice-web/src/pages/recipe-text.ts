import type {
  RecipeReviewDetailView, RecipeReviewFilterInput, RecipeReviewListView, RecipeReviewStateName,
} from '@x-nurse/contracts';

type Translate = (pt: string, en: string) => string;
type Label = readonly [string, string];

export const occasionLabels: Readonly<Record<string, Label>> = {
  breakfast: ['Desjejum', 'Breakfast'],
  meal: ['Refeição', 'Meal'],
  snack: ['Lanche', 'Snack'],
  dessert: ['Sobremesa', 'Dessert'],
  'pre-training': ['Pré-treino', 'Pre-training'],
  'post-training': ['Pós-treino', 'Post-training'],
};

export const dietLabels: Readonly<Record<string, Label>> = {
  cetogenica: ['Cetogênica', 'Ketogenic'],
  'low-carb': ['Low carb', 'Low carb'],
  mediterranea: ['Mediterrânea', 'Mediterranean'],
  'jejum-intermitente': ['Jejum intermitente', 'Intermittent fasting'],
  paleo: ['Paleo', 'Paleo'],
  vegana: ['Vegana', 'Vegan'],
  iifym: ['IIFYM', 'IIFYM'],
  detox: ['Detox', 'Detox'],
  dash: ['DASH', 'DASH'],
  atkins: ['Atkins', 'Atkins'],
};

export const stateLabels: Readonly<Record<RecipeReviewStateName, Label>> = {
  reread: ['Reler', 'Read again'],
  waiting: ['Aguarda revisão', 'Waiting'],
  correct: ['Corrigir', 'To correct'],
  blocked: ['Bloqueada', 'Blocked'],
  approved: ['Aprovada', 'Approved'],
  refused: ['Recusada', 'Refused'],
  retired: ['Retirada', 'Retired'],
};

export const nutrientLabels: Readonly<Record<string, Label>> = {
  calories: ['Energia', 'Energy'],
  protein: ['Proteína', 'Protein'],
  carbohydrate: ['Carboidrato', 'Carbohydrate'],
  fat: ['Gordura', 'Fat'],
  fiber: ['Fibra', 'Fiber'],
  sodium: ['Sódio', 'Sodium'],
};

const units: Readonly<Record<string, string>> = { calories: 'kcal', sodium: 'mg' };

export const unitOf = (nutrient: string): string => units[nutrient] ?? 'g';

/** The label of a key, or the key itself when a newer server sends one that is not here. */
export function labelOf(
  labels: Readonly<Record<string, Label>>,
  key: string,
  t: Translate,
): string {
  const label = labels[key];
  return label === undefined ? key : t(label[0], label[1]);
}

/** One decimal below 100, and none above it, written as the interface language writes it. */
export function amountText(value: number, language: string): string {
  return value.toLocaleString(language === 'en' ? 'en-US' : 'pt-BR', {
    maximumFractionDigits: value < 100 ? 1 : 0,
  });
}

export const dayLabel = (dayKind: string, t: Translate): string => (
  dayKind === 'training' ? t('dia de treino', 'training day') : t('dia de descanso', 'rest day')
);

export type Point = {
  key: string;
  tone: 'danger' | 'warning' | 'note' | 'info';
  title: string;
  detail: string;
};

/** The rule of 029 that a recipe breaks, in words (037/FR-008). */
export function ruleText(reason: string, detail: string, t: Translate): Omit<Point, 'key' | 'tone'> {
  const [diet = '', what = ''] = detail.split(': ');
  const dietName = labelOf(dietLabels, diet, t);
  const [has = '', least = ''] = detail.replace(' kcal', '').split(' of ');
  const known: Record<string, Omit<Point, 'key' | 'tone'>> = {
    food: {
      title: t('Alimento fora do catálogo', 'Food missing from the catalog'), detail,
    },
    energy: {
      title: t('Energia abaixo do mínimo', 'Energy below the minimum'),
      detail: has === 'unknown'
        ? t(`Falta a energia de um alimento. O mínimo é ${least} kcal.`, `A food has no energy value. The minimum is ${least} kcal.`)
        : t(`Tem ${has} kcal e o mínimo é ${least} kcal.`, `It has ${has} kcal and the minimum is ${least} kcal.`),
    },
    occasion: { title: t('Momento desconhecido', 'Unknown occasion'), detail },
    diet: {
      title: t(`Não cabe na dieta ${dietName}`, `Does not fit the ${dietName} diet`),
      detail: ({
        carbohydrate: t('Passa do limite de carboidrato, ou falta o valor.', 'It is over the carbohydrate limit, or the value is missing.'),
        sodium: t('Passa do limite de sódio, ou falta o valor.', 'It is over the sodium limit, or the value is missing.'),
        phase: t('Não cabe na fase indicada.', 'It does not fit the phase it names.'),
      } as Record<string, string>)[what] ?? what,
    },
    steps: {
      title: t('Alimento sem passo', 'Food without a step'),
      detail: t(`Nenhum passo cita ${detail}.`, `No step names ${detail}.`),
    },
    duplicate: {
      title: t('Repete outra receita', 'Repeats another recipe'), detail: detail.replaceAll('-', ' '),
    },
  };
  return known[reason] ?? { title: reason, detail };
}

/** What deserves attention, the most serious first (037/FR-006). */
export function pointsOf(
  recipe: Pick<RecipeReviewDetailView, 'broken' | 'findings' | 'notes' | 'differences'>,
  t: Translate,
  language: string,
): Point[] {
  const { broken, findings, notes } = recipe;
  const said = (nutrient: string) => labelOf(nutrientLabels, nutrient, t);
  const limits = findings.limits.filter(({ standing }) => standing !== 'kept')
    .sort((one, other) => Number(other.standing === 'broken') - Number(one.standing === 'broken'));
  return [
    ...broken === null ? [] : [{
      key: 'rule', tone: 'danger' as const, ...ruleText(broken.reason, broken.detail, t),
    }],
    ...recipe.differences.length === 0 ? [] : [{
      key: 'version',
      tone: 'info' as const,
      title: t('Versão nova', 'New version'),
      detail: t(
        `Difere em ${recipe.differences.length} do que os membros leem hoje. Veja em Mudanças.`,
        `It differs in ${recipe.differences.length} from what members read today. See Changes.`,
      ),
    }],
    ...notes.map((note, index) => ({
      key: `note-${index}`, tone: 'note' as const, title: t('Anotação', 'Note'), detail: note,
    })),
    ...limits.map((one): Point => {
      const amount = one.amount === null ? '?' : amountText(one.amount, language);
      const unit = unitOf(one.nutrient);
      const bound = one.kind === 'least' ? t('mínimo', 'minimum') : t('limite', 'limit');
      const where = one.diet === null ? '' : ` · ${labelOf(dietLabels, one.diet, t)}`;
      return {
        key: `${one.nutrient}-${one.diet}`,
        tone: one.standing === 'broken' ? 'danger' : 'warning',
        title: one.standing === 'broken'
          ? t(`${said(one.nutrient)} fora do limite`, `${said(one.nutrient)} outside the limit`)
          : t(`${said(one.nutrient)} perto do limite`, `${said(one.nutrient)} close to the limit`),
        detail: `${amount} ${unit} · ${bound} ${amountText(one.limit, language)} ${unit}${where}`,
      };
    }),
    ...findings.amounts.filter(({ unknownIn }) => unknownIn.length > 0).map((one): Point => ({
      key: `unknown-${one.nutrient}`,
      tone: 'info',
      title: t(`${said(one.nutrient)} sem valor completo`, `${said(one.nutrient)} is incomplete`),
      detail: t(`Falta em: ${one.unknownIn.join(', ')}.`, `Missing for: ${one.unknownIn.join(', ')}.`),
    })),
  ];
}

const names = {
  q: 'busca', state: 'estado', occasion: 'momento', diet: 'dieta',
} as const;

export type RecipeAddress = { filter: RecipeReviewFilterInput; recipe: string | null };

/** What the address says is open (037/FR-003). An unknown state, occasion, or diet is left out. */
export function readAddress(search: string): RecipeAddress {
  const query = new URLSearchParams(search);
  const known = (name: string, labels: Readonly<Record<string, Label>>) => {
    const value = query.get(name) ?? '';
    return value in labels ? value : undefined;
  };
  const q = query.get(names.q)?.slice(0, 120) || undefined;
  return {
    filter: {
      q,
      state: known(names.state, stateLabels) as RecipeReviewFilterInput['state'],
      occasion: known(names.occasion, occasionLabels) as RecipeReviewFilterInput['occasion'],
      diet: known(names.diet, dietLabels) as RecipeReviewFilterInput['diet'],
    },
    recipe: query.get('receita'),
  };
}

export function writeAddress({ filter, recipe }: RecipeAddress): string {
  const query = new URLSearchParams();
  (Object.keys(names) as (keyof typeof names)[]).forEach((key) => {
    const value = filter[key];
    if (value) query.set(names[key], value);
  });
  // Every state is a choice too: an address with nothing opens the filter used last.
  if (!filter.state) query.set(names.state, 'todas');
  if (recipe !== null) query.set('receita', recipe);
  return `?${query.toString()}`;
}

/** The recipe to open after this one: the next in the list, or the one before the last. */
export function nextAfter(recipes: RecipeReviewListView['recipes'], id: string): string | null {
  const index = recipes.findIndex((one) => one.id === id);
  return recipes[index + 1]?.id ?? recipes[index - 1]?.id ?? null;
}
