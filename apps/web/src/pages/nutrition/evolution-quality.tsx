import { useState } from 'react';
import { Link } from 'react-router';
import type { EvolutionView, NutritionDayView } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { formatNumber, formatNutrient } from '../../format';
import { isSummed, nutrientName } from '../../nutrients';
import { seriesColors } from './chart';
import { evolutionCopy, missingNames } from './copy';
import {
  Choice, DayTag, Nothing, Section, type PartProps,
} from './evolution-parts';
import { useFoodShelf } from './use-nutrition';
import { say } from '../../say';

type Nutrient = EvolutionView['nutrients'][number];

type Line = Pick<Nutrient, 'key' | 'unit' | 'known' | 'foods' | 'sources'> & {
  value: number | null;
  reference: Pick<NonNullable<Nutrient['reference']>, 'amount'> | null;
};

/** From a hundred up, a decimal says nothing. */
const readable = (value: number) => (value >= 100 ? formatNumber(value, 0) : formatNutrient(value));

const amount = (value: number | null, unit: string) => (value === null ? say('sem dado') : `${readable(value)} ${unit}`);

function NutrientRow({ line }: { line: Line }) {
  const { value, sources } = line;
  // A sum that misses most of the foods says nothing against a reference (014/FR-024).
  const scarce = line.known * 2 < line.foods;
  const reference = scarce ? null : line.reference;
  const share = reference === null || value === null ? null : (value / reference.amount) * 100;
  return (
    <li className="py-3" data-testid={`nutrient-${line.key}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
        <span className="font-medium">{nutrientName(line.key)}</span>
        <span className="tabular-nums">
          <span className="font-semibold">{amount(value, line.unit)}</span>
          {reference === null ? null : <span className="text-muted">{` ${say('de')} ${readable(reference.amount)} ${line.unit}`}</span>}
        </span>
      </div>
      {share === null ? null : (
        <span aria-hidden className="relative mt-1.5 block h-2 rounded-full bg-elevated">
          {/* Twice the reference fills the track, so the middle line is the reference. */}
          <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, share / 2)}%`, background: seriesColors[2] }} />
          <span className="absolute -inset-y-0.5 left-1/2 border-l-2 border-foreground" />
        </span>
      )}
      <div className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-xs text-muted">
        {line.known === line.foods ? null : <span>{`${line.known} ${say('de')} ${line.foods}${say(' alimentos com o dado')}`}</span>}
        {scarce && line.reference !== null ? <span>{say('Poucos dados para comparar')}</span> : null}
        {share === null ? null : <span className="tabular-nums">{`${formatNumber(share, 0)}${say('% da referência')}`}</span>}
      </div>
      {sources.length === 0 ? null : (
        <p className="mt-1 text-xs text-muted">
          {`${say('Mais vem de: ')}${sources.map((source) => `${source.name} (${amount(source.total, line.unit)})`).join(', ')}`}
        </p>
      )}
    </li>
  );
}

export function QualityPart({ view, chosen, day }: PartProps & {
  day: NutritionDayView | undefined;
}) {
  const [scope, setScope] = useState<'range' | 'day'>('range');
  const [all, setAll] = useState(false);
  const eaten = day?.localDay === chosen ? day.nutrients : [];
  const amounts: Readonly<Record<string, number>> = useFoodShelf().data?.reference.amounts ?? {};
  const lines: Line[] = scope === 'range'
    ? view.nutrients.map((one) => ({ ...one, value: one.mean }))
    : eaten.filter(({ key }) => isSummed(key)).map((one) => {
      // A day of today alone has no line in the range, so its reference comes from the member.
      const daily = amounts[one.key];
      return {
        ...one,
        value: one.total,
        reference: view.nutrients.find(({ key }) => key === one.key)?.reference
          ?? (daily === undefined ? null : { amount: daily }),
        sources: [],
      };
    });
  // Today is still open and enters no mean (029/AC-052.1), so the empty part says it.
  const onlyToday = view.days.some(({ intake }) => intake !== null) && view.variety.entries === 0;
  const nothing = onlyToday
    ? say('O dia de hoje entra na média amanhã. Escolha Dia escolhido para ver o que já foi registrado.')
    : say('Nenhum alimento registrado neste período.');
  const compared = lines.filter(({ reference }) => reference !== null);
  const others = lines.filter(({ reference }) => reference === null);
  const shown = compared.length === 0 || all ? lines : compared;
  const missing = view.referenceMissing.map((key) => missingNames[key] ?? key).join(say(' e '));
  const { groups } = view.variety;
  const top = Math.max(1, ...groups.map(({ entries }) => entries));
  return (
    <>
      <Section
        title={say('Vitaminas e minerais')}
        note={scope === 'range' ? say('Média por dia registrado no período.') : say('Total do dia escolhido.')}
        testId="evolution-nutrients"
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <DayTag day={chosen} />
            <Choice label={say('Período ou dia')} name="scope" value={scope} onChange={setScope} options={[{ id: 'range', label: say('Média do período') }, { id: 'day', label: say('Dia escolhido') }]} />
          </div>
        )}
      >
        {missing === '' ? null : (
          <p className="rounded-lg border border-border bg-surface p-3 text-sm text-muted" data-testid="reference-missing">
            {`${say('Para comparar com a referência, falta: ')}${missing}. `}
            <Link to="/nutricao/avaliacao" className="font-medium text-primary-text underline-offset-2 hover:underline">{say('Completar ficha')}</Link>
          </p>
        )}
        {lines.length === 0 ? <Nothing>{scope === 'day' ? say('Nenhum alimento registrado neste dia.') : nothing}</Nothing> : (
          <ul className={cn('grid divide-y divide-border gap-x-8 lg:grid-cols-2 lg:divide-y-0')}>
            {shown.map((line) => <NutrientRow key={line.key} line={line} />)}
          </ul>
        )}
        {compared.length === 0 || others.length === 0 ? null : (
          <button type="button" className="rounded text-sm font-medium text-primary-text underline-offset-2 hover:underline" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? say('Mostrar só os que têm referência') : `${say('Mostrar mais ')}${others.length}${say(' sem referência')}`}
          </button>
        )}
        <p className="text-xs text-muted">{evolutionCopy.reference}</p>
      </Section>
      <Section
        title={say('Variedade')}
        note={`${view.variety.foods} ${view.variety.foods === 1 ? say('alimento diferente') : say('alimentos diferentes')} ${say('em')} ${view.variety.entries}${say(' registros do período.')}`}
        testId="evolution-variety"
      >
        {groups.length === 0 ? <Nothing>{onlyToday ? say('O dia de hoje entra na variedade amanhã.') : nothing}</Nothing> : (
          <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {groups.map(({ category, entries }) => (
              <li key={category ?? 'own'} className="text-sm">
                <span className="flex justify-between gap-3">
                  <span>{category ?? say('Meus alimentos')}</span>
                  <span className="text-muted tabular-nums">{`${entries} ${entries === 1 ? say('vez') : say('vezes')}`}</span>
                </span>
                <span aria-hidden className="mt-1 block h-2 rounded-r" style={{ width: `${(entries / top) * 100}%`, background: seriesColors[2] }} />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
