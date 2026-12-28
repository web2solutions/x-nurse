import { Check, X } from 'lucide-react';
import type { DietPageView } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { ColumnChart, DataTable, seriesColors } from './chart';
import { DietQuiz } from './diet-quiz';
import {
  carbColumns, illustratedMeal, macroMeans, menuEnergies,
} from './diet-understand-data';
import { menusInReview } from './diet-text';
import { DishStage } from './dish-stage';
import { FoodThumb } from './food-thumb';
import { say, spoken } from '../../say';

const macroLabel = spoken({
  protein: 'Proteína',
  carbohydrate: 'Carboidrato',
  fat: 'Gordura',
} as const);

/** Each paragraph under its statement, which says if it is true or a myth (029/AC-046.3). */
function ParagraphCards({ page }: { page: DietPageView }) {
  return (
    <ul className="grid gap-3 lg:grid-cols-2" data-testid="diet-body">
      {page.body.split('\n\n').map((paragraph, index) => {
        const said = page.quiz[index];
        return (
          <li key={paragraph} className="space-y-2 rounded-2xl border border-border bg-surface p-4">
            {said === undefined ? null : (
              <h3 className="font-semibold leading-snug">
                <span className={cn('mr-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 align-middle text-xs', said.holds ? 'border-success/50 text-success' : 'border-warning/50 text-warning')}>
                  {said.holds ? <Check className="size-3" aria-hidden /> : <X className="size-3" aria-hidden />}
                  {said.holds ? say('Verdade') : say('Mito')}
                </span>
                {said.statement}
              </h3>
            )}
            <p className="leading-relaxed">{paragraph}</p>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Entenda a dieta (029/FR-046): the published pattern, the catalog numbers, the benefits and
 * limits already written, the true-or-false game, and the whole text one touch away.
 */
export function DietUnderstand({ page }: { page: DietPageView }) {
  const dish = illustratedMeal(page);
  const leftOut = page.tray?.foods.filter(({ leftOut: out }) => out) ?? [];
  const means = macroMeans(page);
  const carbs = carbColumns(page);
  const ceiling = page.tray?.maxCarbohydrate ?? null;
  const energies = menuEnergies(page);
  const review = menusInReview(page);
  const paragraphs = page.body.split('\n\n');
  const hasGame = page.quiz.length > 0 && paragraphs.length > 0;
  return (
    <section className="space-y-8" aria-labelledby="diet-understand-title" data-testid="diet-understand">
      <div className="grid items-center gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <h2 id="diet-understand-title" className="text-2xl font-bold tracking-tight">{say('Entenda a dieta')}</h2>
          <p className="text-lg leading-relaxed" data-testid="diet-understand-summary">{page.summary}</p>
        </div>
        {dish === undefined ? null : (
          <div data-testid="diet-understand-plate">
            <DishStage foods={dish.plate} className="mx-auto w-full max-w-sm" />
            <p className="mt-2 text-center text-sm text-muted">{dish.name}</p>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h3 className="text-lg font-semibold">{say('O que entra e o que sai')}</h3>
        {page.slug === 'jejum-intermitente' ? (
          <p className="text-sm text-muted">{say('Esta dieta é um horário de comer, não uma lista de alimentos.')}</p>
        ) : null}
        {dish === undefined ? null : <p className="text-sm font-medium text-success">{say('Entra, como neste prato')}</p>}
        {dish === undefined ? null : (
          <ul className="flex flex-wrap gap-2" aria-label={say('Alimentos do prato desta dieta')}>
            {dish.plate.map((food) => (
              <li key={food.foodName} className="flex items-center gap-2 rounded-xl border border-border bg-surface px-2 py-1 text-sm">
                <FoodThumb name={food.foodName} category={food.category} className="size-8" />
                {food.foodName}
              </li>
            ))}
          </ul>
        )}
        {leftOut.length === 0 ? null : <p className="pt-2 text-sm font-medium text-warning">{say('Fica fora')}</p>}
        {leftOut.length === 0 ? null : (
          <ul className="flex flex-wrap gap-2" aria-label={say('Alimentos que esta dieta deixa de fora')} data-testid="diet-understand-left-out">
            {leftOut.slice(0, 12).map(({ food }) => (
              <li key={food.foodId} className="flex items-center gap-2 rounded-xl border border-dashed border-border px-2 py-1 text-sm text-muted">
                <FoodThumb name={food.name} category={food.category} className="size-8 opacity-40" />
                <span>
                  <span className="block leading-tight text-foreground">{food.name}</span>
                  <span className="text-xs">{food.category ?? say('Sem classificação')}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2" data-testid="diet-understand-charts">
        <h3 className="text-lg font-semibold lg:col-span-2">{say('Números do catálogo')}</h3>
        <div className="space-y-2" data-testid="diet-understand-macros">
          <p className="text-sm text-muted">{say('Média das refeições desta dieta, em gramas.')}</p>
          <ColumnChart
            columns={means.map(({ key, grams }) => ({
              key,
              label: macroLabel[key],
              spoken: grams === null
                ? `${macroLabel[key]}: ${say('valor não publicado')}`
                : `${macroLabel[key]}: ${formatNumber(grams)} g`,
              value: grams,
              target: null,
            }))}
            color={seriesColors[0] ?? 'var(--series-blue)'}
            format={(value) => formatNumber(value, 0)}
          />
          <DataTable
            caption={say('Média de proteína, carboidrato e gordura das refeições')}
            head={[say('Nutriente'), say('Gramas')]}
            rows={means.map(({ key, grams }) => [
              macroLabel[key],
              grams === null ? say('não publicado') : formatNumber(grams),
            ])}
            testId="diet-understand-macros-table"
          />
        </div>
        {carbs === null || ceiling === null ? null : (
          <div className="space-y-3 lg:order-last lg:col-span-2" data-testid="diet-understand-carb">
            <p className="text-sm text-muted">{`${say('Carboidrato de cada refeição, contra o teto de')} ${formatNumber(ceiling, 0)} ${say('g da porção.')}`}</p>
            <ul className="grid gap-x-10 gap-y-3 lg:grid-cols-2">
              {carbs.map(({ id, name, grams }) => (
                <li key={id} className="space-y-1 text-sm">
                  <p className="flex justify-between gap-3">
                    <span>{name}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{grams === null ? say('não publicado') : `${formatNumber(grams)} g`}</span>
                  </p>
                  <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-elevated">
                    <span className="block h-full rounded-full bg-(--series-orange)" style={{ width: `${Math.min(100, ((grams ?? 0) / ceiling) * 100)}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {review === null ? null : (
          <p className="text-sm text-muted" data-testid="diet-understand-menus-review">{review}</p>
        )}
        {energies === null ? null : (
          <div className="space-y-2" data-testid="diet-understand-energy">
            <p className="text-sm text-muted">{say('Energia do dia de treino e do dia de descanso, antes de ajustar à meta.')}</p>
            <ColumnChart
              columns={energies.map(({ kind, kcal }) => ({
                key: kind,
                label: kind === 'training' ? say('Treino') : say('Descanso'),
                spoken: kcal === null
                  ? `${kind === 'training' ? say('Treino') : say('Descanso')}: ${say('energia não publicada')}`
                  : `${kind === 'training' ? say('Treino') : say('Descanso')}: ${formatNumber(kcal, 0)} kcal`,
                value: kcal,
                target: null,
              }))}
              color={seriesColors[2] ?? 'var(--series-green)'}
              format={(value) => formatNumber(value, 0)}
            />
            <DataTable
              caption={say('Energia dos cardápios de treino e de descanso')}
              head={[say('Dia'), say('Energia')]}
              rows={energies.map(({ kind, kcal }) => [
                kind === 'training' ? say('Treino') : say('Descanso'),
                kcal === null ? say('não publicado') : `${formatNumber(kcal, 0)} kcal`,
              ])}
              testId="diet-understand-energy-table"
            />
          </div>
        )}
      </div>

      {hasGame ? <DietQuiz page={page} /> : null}

      <details className="rounded-2xl border border-border px-5 py-4">
        <summary className="cursor-pointer font-medium">{say('Ler o texto inteiro')}</summary>
        <div className="mt-4">
          <ParagraphCards page={page} />
        </div>
      </details>
    </section>
  );
}
