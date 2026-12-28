import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  Camera, FlaskConical, Flag, Pencil, Target, Trash2,
} from 'lucide-react';
import type { EvolutionView } from '@x-nurse/contracts';
import { Button, Input } from '@x-nurse/ui';
import { api } from '../../api';
import { formatKg, formatNumber } from '../../format';
import { CheckInFacts } from './check-in';
import { evolutionCopy } from './copy';
import { shortDay, type Mark } from './evolution-data';
import { Section, signed } from './evolution-parts';
import type { Run } from './use-nutrition';
import { say } from '../../say';

export const markIcons = {
  note: Pencil, target: Target, 'weight-goal': Flag, photo: Camera, lab: FlaskConical,
} as const;

export function markText(mark: Mark): string {
  switch (mark.kind) {
    case 'note': return mark.text;
    case 'target': return mark.previousCalories === null
      ? `${say('Primeira meta: ')}${formatNumber(mark.calories, 0)} kcal`
      : `${say('Meta mudou de ')}${formatNumber(mark.previousCalories, 0)} ${say('para')} ${formatNumber(mark.calories, 0)} kcal`;
    case 'weight-goal': return `${say('Peso-alvo atingido: ')}${formatKg(mark.weightKg)}`;
    case 'photo': return mark.count === 1 ? say('Foto de progresso') : `${mark.count}${say(' fotos de progresso')}`;
    default: return mark.count === 1 ? say('Resultado de exame') : `${mark.count}${say(' resultados de exame')}`;
  }
}

const plural = (count: number) => `${count} ${count === 1 ? say('dia') : say('dias')}`;

/** Only with 14 logged days and weights 14 days apart; otherwise it says what is missing. */
function Expenditure({ view }: { view: EvolutionView }) {
  const {
    kcal, loggedDays, missingDays, missingWeightDays, weightSpanDays,
  } = view.expenditure;
  const weight = view.summary.weight?.changeKg;
  return (
    <Section title={say('Gasto observado')} testId="evolution-expenditure">
      {kcal === null ? (
        <div className="space-y-1 text-sm text-muted">
          <p>{say('Aparece com 14 dias registrados e pesos com 14 dias de distância.')}</p>
          <ul className="list-disc pl-5">
            {missingDays === 0 ? null : <li>{`${say('Falta registrar ')}${plural(missingDays)}.`}</li>}
            {missingWeightDays === 0 ? null : <li>{`${say('Faltam ')}${plural(missingWeightDays)}${say(' entre o primeiro e o último peso.')}`}</li>}
          </ul>
        </div>
      ) : (
        <>
          <p>
            <span className="text-2xl font-semibold tabular-nums">{formatNumber(kcal, 0)}</span>
            <span className="text-sm text-muted"> {say('kcal por dia')}</span>
          </p>
          <p className="text-sm text-muted">
            {`${formatNumber(view.summary.intake.mean?.calories ?? 0, 0)}${say(' kcal em média em ')}${plural(loggedDays)}${say(', com ')}${signed(weight ?? 0)}${say(' kg em ')}${plural(weightSpanDays)}.`}
          </p>
          <p className="text-xs text-muted">{evolutionCopy.expenditure}</p>
        </>
      )}
    </Section>
  );
}

type RailProps = {
  view: EvolutionView;
  chosen: string;
  onChoose: (day: string) => void;
  marks: readonly Mark[];
  run: Run;
  busy: boolean;
};

function WeightGoal({ view, run, busy }: Pick<RailProps, 'view' | 'run' | 'busy'>) {
  const goal = view.weightGoal;
  const latest = view.weights.at(-1);
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const save = (weightKg: number | null) => {
    run((token) => api.setWeightGoal(token, weightKg).then(() => ({
      text: weightKg === null ? say('Peso-alvo removido') : say('Peso-alvo salvo'),
      undo: (bearer) => api.setWeightGoal(bearer, goal?.weightKg ?? null),
    })))
      .then((reason) => {
        setProblem(reason);
        if (reason === null) setDraft(null);
      }).catch(() => undefined);
  };
  return (
    <Section title={say('Peso-alvo')} testId="evolution-weight-goal">
      {goal === null ? <p className="text-sm text-muted">{say('Opcional. Vira uma linha na sua linha do tempo.')}</p> : (
        <p>
          <span className="text-2xl font-semibold tabular-nums" data-testid="weight-goal-value">{formatKg(goal.weightKg)}</span>
          {latest === undefined ? null : (
            <span className="block text-sm text-muted">{`${formatKg(Math.abs(latest.weightKg - goal.weightKg))}${say(' de distância do último peso')}`}</span>
          )}
        </p>
      )}
      {draft === null ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" data-testid="weight-goal-open" onClick={() => setDraft(goal === null ? '' : String(goal.weightKg))}>{goal === null ? say('Definir') : say('Mudar')}</Button>
          {goal === null ? null : <Button variant="ghost" size="sm" disabled={busy} data-testid="weight-goal-clear" onClick={() => save(null)}>{say('Remover')}</Button>}
        </div>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            save(Number(draft));
          }}
        >
          <label className="block text-xs text-muted" htmlFor="weight-goal">{say('Peso-alvo, em kg')}</label>
          <div className="flex gap-2">
            <Input id="weight-goal" type="number" inputMode="decimal" min="20" max="500" step="0.1" required data-testid="weight-goal" value={draft} onChange={(event) => setDraft(event.target.value)} />
            <Button type="submit" disabled={busy} data-testid="weight-goal-save">{say('Salvar')}</Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>{say('Cancelar')}</Button>
        </form>
      )}
      {problem === null ? null : <p role="alert" className="text-sm text-danger">{problem}</p>}
    </Section>
  );
}

function Marks({
  view, chosen, onChoose, marks, run, busy,
}: RailProps) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const write = (event: FormEvent) => {
    event.preventDefault();
    run((token) => api.addTimelineNote(token, { localDay: chosen, text: text.trim() })
      .then(({ id }) => ({
        text: say('Marco salvo'), undo: (bearer) => api.removeTimelineNote(bearer, id),
      })))
      .then((reason) => {
        setProblem(reason);
        // What the member typed while it was saving stays.
        if (reason === null) setText((now) => (now === text ? '' : now));
      }).catch(() => undefined);
  };
  return (
    <Section title={say('Marcos')} note={say('Fotos, exames, mudança de meta e peso-alvo entram sozinhos.')} testId="evolution-marks">
      <form className="space-y-2" onSubmit={write}>
        <label className="block text-xs text-muted" htmlFor="mark-text">{`${say('Seu marco em ')}${shortDay(chosen)}${say(', o dia escolhido')}`}</label>
        <div className="flex gap-2">
          <Input id="mark-text" required maxLength={200} pattern={'.*\\S.*'} title={say('Escreva o marco')} placeholder={say('Ex.: viagem, lesão')} data-testid="mark-text" value={text} onChange={(event) => setText(event.target.value)} />
          <Button type="submit" variant="secondary" disabled={busy || chosen > view.today} data-testid="mark-save">{say('Marcar')}</Button>
        </div>
      </form>
      {problem === null ? null : <p role="alert" className="text-sm text-danger">{problem}</p>}
      {marks.length === 0 ? <p className="text-sm text-muted">{say('Nenhum marco neste período.')}</p> : (
        <ol className="max-h-96 space-y-1 overflow-y-auto">
          {[...marks].reverse().map((mark) => {
            const Icon = markIcons[mark.kind];
            return (
              <li key={mark.kind === 'note' ? mark.id : `${mark.kind} ${mark.localDay}`} className="flex items-start gap-1" data-testid={`mark-${mark.kind}`}>
                <button
                  type="button"
                  aria-current={mark.localDay === chosen ? 'date' : undefined}
                  className="flex min-w-0 flex-1 gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-elevated aria-[current=date]:bg-elevated"
                  onClick={() => onChoose(mark.localDay)}
                >
                  <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0">
                    <span className="block wrap-anywhere">{markText(mark)}</span>
                    <span className="text-xs text-muted tabular-nums">{shortDay(mark.localDay)}</span>
                  </span>
                </button>
                {mark.kind === 'note' ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={busy}
                    aria-label={`${say('Excluir marco ')}${mark.text}`}
                    onClick={() => {
                      run((token) => api.removeTimelineNote(token, mark.id).then(() => ({
                        text: 'Marco excluído',
                        undo: async (bearer) => {
                          await api.addTimelineNote(
                            bearer,
                            { localDay: mark.localDay, text: mark.text },
                          );
                        },
                      }))).then(setProblem).catch(() => undefined);
                    }}
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </Section>
  );
}

/** The chosen day as the member felt it (014/AC-060.4). */
function ChosenCheckIn({ view, chosen }: Pick<RailProps, 'view' | 'chosen'>) {
  const record = view.checkIns.find(({ localDay }) => localDay === chosen);
  const count = view.checkIns.length;
  return (
    <Section title={`${say('Como foi ')}${shortDay(chosen)}`} note={`${plural(count)}${say(' com resposta no período')}`} testId="evolution-check-in">
      {record === undefined ? (
        <p className="text-sm text-muted">
          {say('Sem resposta neste dia.')}
          {' '}
          <Link to={`${'/nutricao?dia='}${chosen}`} className="font-medium text-primary-text underline-offset-2 hover:underline">{say('Responder')}</Link>
        </p>
      ) : <CheckInFacts record={record} />}
    </Section>
  );
}

export function EvolutionRail(props: RailProps) {
  const {
    view, chosen, run, busy,
  } = props;
  return (
    <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-1">
      <ChosenCheckIn view={view} chosen={chosen} />
      <Marks {...props} />
      <WeightGoal view={view} run={run} busy={busy} />
      <Expenditure view={view} />
    </div>
  );
}
