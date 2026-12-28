import type { ReactNode } from 'react';
import {
  Ban, Check, CircleHelp, Eye, EyeOff, GitCompareArrows, History, Info, OctagonAlert, PenLine,
  RotateCw, StickyNote, TriangleAlert, Undo2, Clock, FileDown, Archive, X, type LucideIcon,
} from 'lucide-react';
import type { RecipeReviewDetailView, RecipeReviewStateName } from '@x-nurse/contracts';
import { Badge, cn, type BadgeProps } from '@x-nurse/ui';
import { DishPlate, FoodDrawing } from '@x-nurse/ui/dish';
import { useLanguage } from '../language';
import {
  amountText, dayLabel, dietLabels, labelOf, nutrientLabels, occasionLabels, pointsOf,
  stateLabels, unitOf, type Point,
} from './recipe-text';

const stateLooks: Record<RecipeReviewStateName, [LucideIcon, BadgeProps['variant']]> = {
  reread: [RotateCw, 'info'],
  waiting: [Clock, 'info'],
  correct: [PenLine, 'warning'],
  blocked: [Ban, 'danger'],
  approved: [Check, 'success'],
  refused: [X, 'danger'],
  retired: [Archive, 'secondary'],
};

export function StateIcon({ state, className }: {
  state: RecipeReviewStateName; className?: string;
}) {
  const [Icon] = stateLooks[state];
  return <Icon className={cn('size-3.5 shrink-0', className)} aria-hidden />;
}

export function StateBadge({ state }: { state: RecipeReviewStateName }) {
  const { t } = useLanguage();
  return (
    <Badge variant={stateLooks[state][1]} data-testid="recipe-state">
      <StateIcon state={state} />
      {labelOf(stateLabels, state, t)}
    </Badge>
  );
}

export function Block({
  title, icon, children, testId,
}: {
  title: string; icon?: ReactNode; children: ReactNode; testId?: string;
}) {
  return (
    <section
      aria-label={title}
      data-testid={testId}
      className="min-w-0 rounded-xl border border-border bg-card p-4"
    >
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold [&_svg]:size-4 [&_svg]:text-muted">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

const pointLooks: Record<Point['tone'], [LucideIcon, string]> = {
  danger: [OctagonAlert, 'border-danger/40 bg-danger/10 [&_svg]:text-danger'],
  warning: [TriangleAlert, 'border-warning/40 bg-warning/10 [&_svg]:text-warning'],
  note: [StickyNote, 'border-primary/40 bg-primary/10 [&_svg]:text-primary'],
  info: [Info, 'border-border bg-elevated/60 [&_svg]:text-muted'],
};

function Points({ recipe }: { recipe: RecipeReviewDetailView }) {
  const { t, language } = useLanguage();
  const points = pointsOf(recipe, t, language);
  if (points.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-sm" data-testid="recipe-points">
        <Check className="size-4 shrink-0 text-success" aria-hidden />
        {t('Nada fora do lugar. Confira o preparo.', 'Nothing out of place. Check the preparation.')}
      </p>
    );
  }
  return (
    <ul className="grid gap-2" data-testid="recipe-points" aria-label={t('O que olhar', 'What to look at')}>
      {points.map(({
        key, tone, title, detail,
      }) => {
        const [Icon, look] = pointLooks[tone];
        return (
          <li key={key} className={cn('flex gap-2.5 rounded-lg border px-3 py-2 text-sm', look)}>
            <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">
              <strong className="font-semibold">{title}</strong>
              <span className="block text-muted">{detail}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The dish at a glance: what it is, who sees it, and what to look at before anything else. */
export function RecipeGlance({ recipe }: { recipe: RecipeReviewDetailView }) {
  const { t, language } = useLanguage();
  const { content, categories } = recipe;
  const plate = content.items.map(({ foodName, grams }) => ({
    foodName, category: categories[foodName] ?? null, grams: grams / content.yieldPortions,
  }));
  const seen = recipe.published;
  return (
    <div className="grid gap-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-[13rem_minmax(0,1fr)]">
      <figure className="mx-auto w-44 sm:w-full">
        <DishPlate foods={plate} portions={1} />
        <figcaption className="sr-only">
          {t('Uma porção: ', 'One portion: ')}
          {plate.map(({ foodName, grams }) => `${foodName} ${amountText(grams, language)} g`).join(', ')}
        </figcaption>
        <dl className="mt-3 grid grid-cols-3 gap-1 text-center" data-testid="recipe-glance-numbers">
          {recipe.findings.amounts.slice(0, 4).map(({ nutrient, amount }) => (
            <div key={nutrient} className={cn('min-w-0', nutrient === 'calories' && 'col-span-3')}>
              <dt className={cn('truncate text-[11px] text-muted', nutrient === 'calories' && 'sr-only')}>{labelOf(nutrientLabels, nutrient, t)}</dt>
              <dd className={cn('font-mono text-sm font-semibold tabular-nums', nutrient === 'calories' && 'text-xl')}>
                {amount === null ? '?' : `${amountText(amount, language)} ${unitOf(nutrient)}`}
              </dd>
            </div>
          ))}
        </dl>
      </figure>
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <StateBadge state={recipe.state} />
          <Badge variant={seen ? 'success' : 'secondary'} data-testid="recipe-visible">
            {seen ? <Eye className="size-3.5" aria-hidden /> : <EyeOff className="size-3.5" aria-hidden />}
            {seen ? t('Membros veem', 'Members see it') : t('Membros não veem', 'Hidden from members')}
          </Badge>
          <Badge variant="outline">{labelOf(occasionLabels, content.occasion, t)}</Badge>
        </div>
        <h2 className="text-xl font-semibold leading-tight tracking-tight" data-testid="recipe-name">{content.name}</h2>
        <p className="text-sm text-muted">
          {content.diets.map((diet) => labelOf(dietLabels, diet, t)).join(' · ')}
          {content.phase === null ? '' : t(` · Fase ${content.phase} da Atkins`, ` · Atkins phase ${content.phase}`)}
        </p>
        <Points recipe={recipe} />
      </div>
    </div>
  );
}

type Findings = RecipeReviewDetailView['findings'];

function LimitGauge({ limit }: { limit: Findings['limits'][number] }) {
  const { t, language } = useLanguage();
  const top = limit.kind === 'least' ? limit.limit * 2 : limit.limit * 1.25;
  const share = Math.min(1, (limit.amount ?? 0) / top);
  const looks = {
    kept: [Check, 'bg-success', t('dentro', 'inside')],
    close: [TriangleAlert, 'bg-warning', t('perto', 'close')],
    broken: [OctagonAlert, 'bg-danger', t('fora', 'outside')],
  } as const;
  const [Icon, bar, word] = looks[limit.standing];
  const bound = limit.kind === 'least' ? t('mín.', 'min.') : t('máx.', 'max.');
  return (
    <li className="text-xs">
      <span className="flex items-center justify-between gap-2 text-muted">
        <span className="truncate">
          {limit.diet === null ? t('Momento', 'Occasion') : labelOf(dietLabels, limit.diet, t)}
          {` · ${bound} ${amountText(limit.limit, language)} ${unitOf(limit.nutrient)}`}
        </span>
        <span className="flex shrink-0 items-center gap-1 font-medium text-foreground">
          <Icon className="size-3" aria-hidden />
          {word}
        </span>
      </span>
      <span className="relative mt-1 block h-1.5 rounded-full bg-elevated" aria-hidden>
        <span className={cn('absolute inset-y-0 left-0 rounded-full', bar)} style={{ width: `${share * 100}%` }} />
        <span className="absolute -inset-y-0.5 w-0.5 bg-foreground" style={{ left: `${(limit.limit / top) * 100}%` }} />
      </span>
    </li>
  );
}

/** The numbers of one portion, each beside the limits it must keep (037/FR-004, FR-005). */
export function RecipeNumbers({ findings }: { findings: Findings }) {
  const { t, language } = useLanguage();
  return (
    <Block title={t('Uma porção', 'One portion')} testId="recipe-numbers">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {findings.amounts.map(({ nutrient, amount, unknownIn }) => {
          const limits = findings.limits.filter((one) => one.nutrient === nutrient);
          return (
            <div key={nutrient} className="min-w-0 rounded-lg bg-elevated/50 p-3" data-testid={`number-${nutrient}`}>
              <dt className="text-xs text-muted">{labelOf(nutrientLabels, nutrient, t)}</dt>
              <dd>
                {amount === null ? (
                  <span className="flex items-start gap-1 text-sm">
                    <CircleHelp className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                    <span className="min-w-0 break-words">
                      {t('Sem valor em ', 'No value for ')}
                      {unknownIn.join(', ')}
                    </span>
                  </span>
                ) : (
                  <span className="font-mono text-xl font-semibold tabular-nums">
                    {amountText(amount, language)}
                    <span className="ml-1 text-xs font-normal text-muted">{unitOf(nutrient)}</span>
                  </span>
                )}
                {limits.length === 0 ? null : (
                  <ul className="mt-2 grid gap-2">
                    {limits.map((limit) => <LimitGauge key={limit.diet ?? 'occasion'} limit={limit} />)}
                  </ul>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </Block>
  );
}

export function RecipeFoods({ recipe }: { recipe: RecipeReviewDetailView }) {
  const { t, language } = useLanguage();
  const { items, yieldPortions } = recipe.content;
  const many = yieldPortions !== 1;
  return (
    <Block title={t('Alimentos', 'Foods')} testId="recipe-foods">
      {many ? (
        <p className="mb-2 text-xs text-muted">
          {t(
            `A receita rende ${amountText(yieldPortions, language)} porções.`,
            `The recipe makes ${amountText(yieldPortions, language)} portions.`,
          )}
        </p>
      ) : null}
      <ul className="divide-y divide-border">
        {items.map(({ foodName, grams }) => (
          <li key={foodName} className="flex items-center gap-3 py-2 text-sm">
            <FoodDrawing
              food={{ foodName, category: recipe.categories[foodName] ?? null }}
              className="size-9 shrink-0"
            />
            <span className="min-w-0 flex-1 break-words">{foodName}</span>
            <span className="shrink-0 text-right font-mono tabular-nums">
              {`${amountText(grams / yieldPortions, language)} g`}
              {many ? (
                <span className="block text-xs text-muted">
                  {t(`${amountText(grams, language)} g na receita`, `${amountText(grams, language)} g in the recipe`)}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

/** What this version changes for the members who read the earlier one (037/FR-017). */
export function RecipeChanges({ recipe }: { recipe: RecipeReviewDetailView }) {
  const { t } = useLanguage();
  if (recipe.differences.length === 0) return null;
  const parts = {
    name: t('Nome', 'Name'),
    occasion: t('Momento', 'Occasion'),
    yield: t('Porções', 'Portions'),
    diets: t('Dietas', 'Diets'),
    phase: t('Fase', 'Phase'),
    food: t('Alimento', 'Food'),
    step: t('Passo', 'Step'),
  };
  const shown = (part: keyof typeof parts, value: string): string => {
    if (part === 'food') return `${value} g`;
    return part === 'occasion' ? labelOf(occasionLabels, value, t) : value;
  };
  return (
    <Block title={t('Mudanças', 'Changes')} icon={<GitCompareArrows aria-hidden />} testId="recipe-changes">
      <ul className="grid gap-2 text-sm">
        {recipe.differences.map(({
          part, of, before, after,
        }) => (
          <li key={`${part}-${of}`} className="rounded-lg bg-elevated/50 p-3">
            <p className="text-xs font-medium text-muted">{of === null ? parts[part] : `${parts[part]} ${of}`}</p>
            {before === null ? null : (
              <p className="break-words">
                <span className="mr-1.5 text-xs font-semibold text-danger">{t('Sai', 'Out')}</span>
                <del className="text-muted">{shown(part, before)}</del>
              </p>
            )}
            {after === null ? null : (
              <p className="break-words">
                <span className="mr-1.5 text-xs font-semibold text-success">{t('Entra', 'In')}</span>
                <ins className="no-underline">{shown(part, after)}</ins>
              </p>
            )}
          </li>
        ))}
      </ul>
    </Block>
  );
}

/** Who decided what, when, and about which version (037/FR-014). */
export function RecipeHistory({ recipe }: { recipe: RecipeReviewDetailView }) {
  const { t, language } = useLanguage();
  const kinds: Record<RecipeReviewDetailView['history'][number]['kind'], [LucideIcon, string]> = {
    approve: [Check, t('Aprovou', 'Approved')],
    correct: [PenLine, t('Pediu correção', 'Asked for a correction')],
    refuse: [X, t('Recusou', 'Refused')],
    undo: [Undo2, t('Desfez a decisão', 'Undid the decision')],
    written: [PenLine, t('Escreveu o preparo', 'Wrote the preparation')],
    arrived: [FileDown, t('Chegou com o arquivo', 'Arrived with the file')],
  };
  const versions = [...new Set([...recipe.history].reverse().map(({ versionId }) => versionId))];
  return (
    <Block title={t('Histórico', 'History')} icon={<History aria-hidden />} testId="recipe-history">
      <ol className="grid gap-3 text-sm">
        {recipe.history.map((one) => {
          const [Icon, word] = kinds[one.kind];
          return (
            <li key={one.id} className="flex gap-3">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-elevated"><Icon className="size-3.5" aria-hidden /></span>
              <span className="min-w-0">
                <span className="font-medium">{word}</span>
                {one.undone ? <span className="text-muted">{t(' (desfeita)', ' (undone)')}</span> : null}
                {one.note === null ? null : <q className="block break-words text-foreground">{one.note}</q>}
                <span className="block break-words text-xs text-muted">
                  {[
                    one.operator,
                    new Date(one.at).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short' }),
                    t(`versão ${versions.indexOf(one.versionId) + 1}`, `version ${versions.indexOf(one.versionId) + 1}`),
                  ].filter((part) => part !== null).join(' · ')}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </Block>
  );
}

export function RecipeMenus({ recipe }: { recipe: RecipeReviewDetailView }) {
  const { t } = useLanguage();
  return recipe.menus.length === 0 ? null : (
    <Block title={t('Nos cardápios', 'In the menus')}>
      <ul className="flex flex-wrap gap-1.5">
        {recipe.menus.map(({ diet, dayKind, occasion }) => (
          <li key={`${diet}-${dayKind}-${occasion}`}>
            <Badge variant="secondary">{`${labelOf(dietLabels, diet, t)} · ${dayLabel(dayKind, t)}`}</Badge>
          </li>
        ))}
      </ul>
    </Block>
  );
}
