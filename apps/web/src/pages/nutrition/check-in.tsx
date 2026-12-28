import { useId, useState } from 'react';
import type { DayCheckIn, NutritionDayView } from '@x-nurse/contracts';
import {
  Button, Card, Input, RichText, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatNumber } from '../../format';
import { routineCopy } from './copy';
import type { Writer } from './use-nutrition';
import { say } from '../../say';

const { scales } = routineCopy;

type ScaleKey = keyof typeof scales;

const scaleKeys = Object.keys(scales) as ScaleKey[];

const blank = (localDay: string): DayCheckIn => ({
  localDay, hunger: null, energy: null, digestion: null, sleepHours: null, note: '',
});

/** What was answered, in words, for the screens and the report. */
export function checkInFacts(record: DayCheckIn): { name: string; value: string }[] {
  return [
    ...scaleKeys.flatMap((key) => {
      const level = record[key];
      return level === null ? [] : [{ name: scales[key].name, value: `${scales[key].levels[level - 1]!} (${level}${say(' de 5)')}` }];
    }),
    ...(record.sleepHours === null ? [] : [{ name: say('Sono'), value: `${formatNumber(record.sleepHours)} h` }]),
  ];
}

export function CheckInFacts({ record }: { record: DayCheckIn }) {
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-3">
        {checkInFacts(record).map(({ name, value }) => (
          <div key={name}>
            <dt className="text-xs text-muted">{name}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {record.note === '' ? null : <p className="whitespace-pre-line wrap-anywhere">{record.note}</p>}
    </div>
  );
}

function Scale({ scale, value, onChange }: {
  scale: ScaleKey; value: number | null; onChange: (value: number | null) => void;
}) {
  const group = useId();
  const { name, levels } = scales[scale];
  return (
    <fieldset data-testid={`check-in-${scale}`}>
      <legend className="sr-only">{name}</legend>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm" aria-hidden>
        <span className="font-medium">{name}</span>
        <span className="text-muted">{value === null ? say('sem resposta') : levels[value - 1]}</span>
      </div>
      <div className="flex gap-1">
        {levels.map((level, index) => (
          <label
            key={level}
            title={level}
            className={cn(
              'flex h-10 flex-1 cursor-pointer items-center justify-center rounded-md border text-sm font-medium tabular-nums transition-colors has-focus-visible:outline-2 has-focus-visible:outline-focus',
              value === index + 1 ? 'border-primary bg-primary text-primary-foreground' : 'border-input text-muted hover:border-foreground hover:text-foreground',
            )}
          >
            <input type="radio" className="sr-only" name={group} aria-label={level} checked={value === index + 1} onChange={() => onChange(index + 1)} />
            <span aria-hidden>{index + 1}</span>
          </label>
        ))}
      </div>
      {value === null ? null : (
        <Button variant="link" size="sm" className="h-auto px-0 pt-1 text-xs" aria-label={`${say('Limpar ')}${name}`} onClick={() => onChange(null)}>{say('Limpar')}</Button>
      )}
    </fieldset>
  );
}

/** How the open day went, as the member felt it; the product does not interpret it (FR-060). */
export function CheckIn({ day, act }: {
  day: NutritionDayView; act: Writer & { onFailure: (text: string | null) => void };
}) {
  const id = useId();
  const saved = day.checkIn;
  const [draft, setDraft] = useState<DayCheckIn | null>(null);
  const change = (patch: Partial<DayCheckIn>) => (
    setDraft((current) => (current === null ? current : { ...current, ...patch }))
  );
  const save = (record: DayCheckIn) => {
    act.run((token) => api.saveCheckIn(token, record).then(() => ({
      text: say('Como foi o dia: salvo'),
      undo: async (bearer) => { await api.saveCheckIn(bearer, saved ?? blank(day.localDay)); },
    }))).then((reason) => {
      act.onFailure(reason);
      if (reason === null) setDraft(null);
    }).catch(() => undefined);
  };
  return (
    <Card className="p-4 sm:p-5">
      <section aria-label={say('Como foi o dia')} data-testid="check-in" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">{say('Como foi o dia')}</h2>
            <p className="text-xs text-muted">{`${say('Fome, disposição, digestão e sono. ')}${routineCopy.privacy}`}</p>
          </div>
          {draft === null ? (
            <Button variant="secondary" size="sm" data-testid="check-in-open" onClick={() => setDraft(saved ?? blank(day.localDay))}>
              {saved === null ? say('Responder') : say('Mudar')}
            </Button>
          ) : null}
        </div>
        {draft === null && saved !== null ? <CheckInFacts record={saved} /> : null}
        {draft === null ? null : (
          <form
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              save(draft);
            }}
          >
            <div className="grid gap-5 sm:grid-cols-2">
              {scaleKeys.map((scale) => (
                <Scale
                  key={scale}
                  scale={scale}
                  value={draft[scale]}
                  onChange={(value) => change({ [scale]: value })}
                />
              ))}
              <div>
                <label htmlFor={`${id}-sleep`} className="mb-1.5 block text-sm font-medium">{say('Horas de sono na noite anterior')}</label>
                <Input id={`${id}-sleep`} type="number" inputMode="decimal" min="0" max="24" step="0.5" placeholder={say('Ex.: 7,5')} data-testid="check-in-sleep" value={draft.sleepHours ?? ''} onChange={(event) => change({ sleepHours: event.target.value === '' ? null : Number(event.target.value) })} />
              </div>
            </div>
            <div>
              <label htmlFor={`${id}-note`} className="mb-1.5 block text-sm font-medium">{say('Observação')}</label>
              <RichText id={`${id}-note`} rows={2} maxLength={500} placeholder={say('O que marcou o dia')} data-testid="check-in-note" value={draft.note} onChange={(note) => change({ note })} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={act.busy} data-testid="check-in-save">{say('Salvar')}</Button>
              <Button variant="ghost" onClick={() => setDraft(null)}>{say('Cancelar')}</Button>
              {saved === null ? null : (
                <Button variant="ghost" className="ml-auto" disabled={act.busy} data-testid="check-in-clear" onClick={() => save(blank(day.localDay))}>{say('Apagar respostas')}</Button>
              )}
            </div>
          </form>
        )}
      </section>
    </Card>
  );
}
