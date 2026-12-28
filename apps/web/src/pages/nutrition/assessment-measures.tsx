import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { EvolutionView, MeasurementView, ProfileView } from '@x-nurse/contracts';
import {
  Button, Field, Input, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatDay, formatKg, formatNumber } from '../../format';
import { formulaLabels } from '../nutrition-hooks';
import {
  fieldsOf, measuresToSave, methodFormula, type MeasureField, type Method, type Typed,
} from './assessment-data';
import { BodyFigure } from './body-figure';
import { assessmentCopy, measureNames } from './copy';
import { Nothing, Section } from './evolution-parts';
import {
  useBodyFat, useEvolution, useMeasurement, type Writer,
} from './use-nutrition';
import { say } from '../../say';

const methods = ['navy', 'jp3', 'jp7', 'manual', 'tape'] as const satisfies readonly Method[];

const linkStyle = 'font-medium text-primary-text underline underline-offset-2';

function siteText(field: MeasureField, sex: ProfileView['biologicalSex']): string {
  const site = assessmentCopy.sites[field];
  return typeof site === 'string' ? site : site[sex === 'female' ? 'female' : 'male'];
}

function Guide({
  stored, method, sex, run, busy,
}: {
  stored: MeasurementView; method: Method; sex: ProfileView['biologicalSex'];
} & Writer) {
  const [typed, setTyped] = useState<Typed<MeasureField>>({});
  const [percent, setPercent] = useState<string | null>(null);
  const [active, setActive] = useState<MeasureField | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const fields = fieldsOf(method, sex);
  if (fields === null) {
    return (
      <Nothing>
        {`${assessmentCopy.methodNeedsSex} `}
        <Link to="/nutricao/avaliacao" className={linkStyle}>{say('Abrir Minha meta')}</Link>
      </Nothing>
    );
  }
  const recordedPercent = stored.manualBodyFatPercent === null ? '' : String(stored.manualBodyFatPercent);
  const values = measuresToSave(typed, stored.values);
  const percentChanged = percent !== null && percent !== recordedPercent;
  const changed = Object.keys(values).length > 0 || percentChanged;
  const folds = method === 'jp3' || method === 'jp7';
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const problem = await run(async (token) => {
      await api.saveNutritionMeasurement(token, {
        values,
        ...(percentChanged
          ? { manualBodyFatPercent: percent === '' ? null : Number(percent) } : {}),
      });
      return {
        text: say('Medidas salvas'),
        undo: async (bearer) => {
          await api.saveNutritionMeasurement(bearer, {
            values: Object.fromEntries(Object.keys(values).map((field) => (
              [field, stored.values[field] ?? null]
            ))),
            ...(percentChanged ? { manualBodyFatPercent: stored.manualBodyFatPercent } : {}),
          });
        },
      };
    });
    setFailure(problem);
    if (problem === null) {
      // What the member typed while it was saving stays.
      setTyped((now) => (now === typed ? {} : now));
      setPercent((now) => (now === percent ? null : now));
    }
  };
  return (
    <form onSubmit={(event) => { save(event).catch(() => undefined); }} className="space-y-4">
      {method === 'manual' ? (
        <div className="max-w-xs">
          <Field label={say('Gordura corporal (%)')} hint={say('Use sempre o mesmo aparelho para comparar.')}>
            {(id) => <Input id={id} type="number" inputMode="decimal" min="0" max="100" step="0.1" data-testid="measurement-manual" value={percent ?? recordedPercent} onChange={(event) => setPercent(event.target.value)} />}
          </Field>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted">{folds ? assessmentCopy.folds : assessmentCopy.tape}</p>
          <div className="grid items-start gap-6 md:grid-cols-[auto_minmax(0,1fr)]">
            <BodyFigure fields={fields} active={active} />
            <ol className="space-y-4">
              {fields.map((field, index) => {
                const unit = field.endsWith(say('Cm')) ? 'cm' : 'mm';
                return (
                  <li key={field} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-3">
                    <span aria-hidden className={cn('mt-7 flex size-6 items-center justify-center rounded-full text-xs font-bold', active === field ? 'bg-accent text-accent-foreground' : 'bg-primary text-primary-foreground')}>{index + 1}</span>
                    <Field label={`${measureNames[field]} (${unit})`} hint={siteText(field, sex)}>
                      {(id) => (
                        <Input
                          id={id}
                          type="number"
                          inputMode="decimal"
                          min="0.1"
                          max={unit === 'cm' ? '300' : '100'}
                          step="0.1"
                          className="max-w-40"
                          data-testid={`measurement-${field}`}
                          value={typed[field] ?? String(stored.values[field] ?? '')}
                          onFocus={() => setActive(field)}
                          onBlur={() => setActive(null)}
                          onChange={(event) => setTyped({ ...typed, [field]: event.target.value })}
                        />
                      )}
                    </Field>
                  </li>
                );
              })}
            </ol>
          </div>
        </>
      )}
      {failure === null ? null : <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>}
      <div className="flex justify-end">
        <Button type="submit" data-testid="measurement-save" disabled={busy || !changed}>{say('Salvar medidas de hoje')}</Button>
      </div>
    </form>
  );
}

/** Every formula that has its inputs today, each with its name (008/FR-008). */
function Results({ chosen }: { chosen: string | null }) {
  const bodyFat = useBodyFat();
  const results = bodyFat.data ?? [];
  return (
    <Section title={say('Gordura corporal hoje')} note={say('Cada fórmula dá o seu número. Acompanhe sempre a mesma.')} testId="body-fat-results">
      {bodyFat.isError ? <p role="alert" className="text-sm text-danger">{say('Não foi possível calcular. Recarregue a página.')}</p> : null}
      {bodyFat.isSuccess && results.length === 0
        ? <p className="text-sm text-muted">{say('Complete as medidas para ver os resultados.')}</p> : null}
      <div className="space-y-2">
        {results.map((result) => (
          <p
            key={result.formula}
            data-testid={`body-fat-${result.formula}`}
            className={cn('rounded-lg border px-3 py-2 text-sm tabular-nums', result.formula === chosen ? 'border-primary bg-primary/10' : 'border-border')}
          >
            {`${formulaLabels[result.formula] ?? result.formula}: `}
            <span className="font-semibold">{`${formatNumber(result.percent)}%`}</span>
            {result.leanMassKg === null ? null : <span className="block text-xs text-muted">{`${say('massa magra ')}${formatKg(result.leanMassKg)}`}</span>}
          </p>
        ))}
      </div>
    </Section>
  );
}

type Measured = EvolutionView['measurements'][number];

const rowText = (row: Measured) => {
  const centimetres = (['waistCm', 'neckCm', 'hipCm'] as const).flatMap((field) => {
    const value = row.values[field];
    return value == null ? [] : [`${measureNames[field]} ${formatNumber(value)} cm`];
  });
  const folds = Object.entries(row.values)
    .flatMap(([field, value]) => (field.endsWith(say('Mm')) && value !== null ? [value] : []));
  const sum = folds.reduce((total, value) => total + value, 0);
  return [
    ...centimetres,
    ...(folds.length === 0 ? [] : [`${folds.length} ${folds.length === 1 ? say('dobra') : say('dobras')}${say(', soma ')}${formatNumber(sum)} ${say('mm')}`]),
  ].join(' · ');
};

function MeasureHistory() {
  const history = useEvolution({ days: 365 }, false);
  const rows = [...(history.data?.measurements ?? [])].reverse();
  const shown = rows.slice(0, 8);
  return (
    <Section
      title={say('Histórico de medidas')}
      testId="measurement-history"
      actions={rows.length === 0 ? undefined : <Link to="/nutricao/evolucao?dias=365" className={cn('text-sm', linkStyle)}>{say('Ver em Resultado')}</Link>}
    >
      {history.isError ? <p role="alert" className="text-sm text-danger">{say('Não foi possível abrir o histórico. Recarregue a página.')}</p> : null}
      {history.isSuccess && rows.length === 0
        ? <Nothing>{say('Os dias que você medir aparecem aqui.')}</Nothing> : null}
      <ul className="divide-y divide-border">
        {shown.map((row) => (
          <li key={row.localDay} data-testid={`measurement-history-${row.localDay}`} className="grid gap-x-6 gap-y-1 py-3 text-sm first:pt-0 last:pb-0 sm:grid-cols-[7rem_minmax(0,1fr)]">
            <span className="font-medium tabular-nums">{formatDay(row.localDay)}</span>
            <span className="space-y-0.5 tabular-nums">
              <span className="block">{rowText(row)}</span>
              <span className="block text-xs text-muted">
                {row.bodyFat.map(({ formula, percent }) => (
                  `${formulaLabels[formula] ?? formula} ${formatNumber(percent)}%`)).join(' · ')}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Measurements guided by method, the result of today, and the history (014/AC-040.4). */
export function MeasuresPart({ profile, ...writer }: { profile: ProfileView } & Writer) {
  const [method, setMethod] = useState<Method>('navy');
  const measurement = useMeasurement();
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <Section title={say('Medir hoje')} note={say('Escolha o método. A tela pede só o que ele usa.')} testId="measurement-guide">
        <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <legend className="sr-only">{say('Método')}</legend>
          {methods.map((id) => (
            <label
              key={id}
              className={cn(
                'cursor-pointer rounded-lg border p-3 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-focus',
                method === id ? 'border-primary bg-primary/10' : 'border-border hover:border-input hover:bg-elevated',
              )}
            >
              <input type="radio" className="sr-only" name="method" value={id} checked={method === id} data-testid={`method-${id}`} onChange={() => setMethod(id)} />
              <span className="block text-sm font-medium">{assessmentCopy.methods[id].name}</span>
              <span className="mt-0.5 block text-xs text-muted">{assessmentCopy.methods[id].note}</span>
            </label>
          ))}
        </fieldset>
        {measurement.isError ? <p role="alert" className="text-sm text-danger">{say('Não foi possível abrir as medidas de hoje. Recarregue a página.')}</p> : null}
        {measurement.data === undefined ? null : (
          <Guide
            key={method}
            stored={measurement.data}
            method={method}
            sex={profile.biologicalSex}
            {...writer}
          />
        )}
      </Section>
      <Results chosen={methodFormula[method]} />
      <div className="lg:col-span-2"><MeasureHistory /></div>
    </div>
  );
}
