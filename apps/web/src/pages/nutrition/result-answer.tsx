import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { EvolutionView } from '@x-nurse/contracts';
import {
  Button, Card, Input, buttonVariants,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatKg } from '../../format';
import { dayText } from './amounts';
import { answerOf, type Answer } from './evolution-data';
import type { Writer } from './use-nutrition';
import { say } from '../../say';

type Change = Extract<Answer, { kind: 'change' }>;

const daysText = (days: number) => `${days} ${days === 1 ? say('dia') : say('dias')}`;

function changeText({ changeKg, spanDays }: Change): string {
  const moved = Math.abs(changeKg) >= 0.05;
  if (!moved) {
    return `${say('Seu peso ficou igual em')} ${daysText(spanDays)}.`;
  }
  return `${say('Seu peso')} ${changeKg < 0 ? say('caiu') : say('subiu')} ${formatKg(Math.abs(changeKg))} ${say('em')} ${daysText(spanDays)}.`;
}

function goalText({ goal }: Change): string {
  if (goal === null) {
    return say('Defina um peso-alvo em Marcas para ver a distância até ele.');
  }
  return goal.leftKg === 0
    ? `${say('O peso-alvo de')} ${formatKg(goal.weightKg)} ${say('foi atingido.')}`
    : `${say('Faltam')} ${formatKg(goal.leftKg)} ${say('para o peso-alvo de')} ${formatKg(goal.weightKg)}.`;
}

/** Where the weight started, where it is, and the target, on one line. The sentence says it. */
function Way({ answer }: { answer: Change }) {
  const { first, last, goal } = answer;
  const stops = [
    { name: 'Início', kg: first, dot: 'bg-muted' },
    { name: 'Agora', kg: last, dot: 'bg-primary' },
    ...(goal === null ? [] : [{ name: 'Alvo', kg: goal.weightKg, dot: 'border-2 border-success bg-card' }]),
  ];
  const low = Math.min(...stops.map(({ kg }) => kg));
  const span = Math.max(...stops.map(({ kg }) => kg)) - low || 1;
  // Losing goes to the right, so the way always runs from the start to the target.
  const falls = (goal?.weightKg ?? last) <= first;
  const at = (kg: number) => (falls ? 1 - (kg - low) / span : (kg - low) / span) * 100;
  const [from, to] = [at(first), at(last)].sort((a, b) => a - b) as [number, number];
  return (
    <div aria-hidden className="px-8 pt-7 pb-6" data-testid="result-way">
      <div className="relative h-2 rounded-full bg-input">
        <span className="absolute inset-y-0 rounded-full bg-primary" style={{ left: `${from}%`, width: `${to - from}%` }} />
        {stops.map(({ name, kg, dot }, index) => (
          <span key={name} className="absolute top-1/2" style={{ left: `${at(kg)}%` }}>
            <span className={`absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card ${dot}`} />
            {/* The one in the middle goes above, so two near weights stay readable. */}
            <span className={`absolute -translate-x-1/2 whitespace-nowrap text-xs tabular-nums ${index === 1 ? 'bottom-3 font-semibold' : 'top-3 text-muted'}`}>
              {`${name} ${formatKg(kg)}`}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** The weight of today, recorded without leaving the answer. */
function Weigh({ run, busy }: Writer) {
  const [text, setText] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const save = (event: FormEvent) => {
    event.preventDefault();
    run(async (token) => {
      await api.logTrainingWeight(token, Number(text));
      return say('Peso registrado');
    }).then(setFailure).catch(() => undefined);
  };
  return (
    <form onSubmit={save} className="space-y-2">
      <label htmlFor="result-weight" className="block text-sm text-muted">{say('Seu peso hoje, em kg')}</label>
      <div className="flex max-w-xs gap-2">
        <Input id="result-weight" type="number" inputMode="decimal" min="1" max="700" step="0.1" required data-testid="result-weight" value={text} onChange={(event) => setText(event.target.value)} />
        <Button type="submit" disabled={busy} data-testid="result-weight-save">{say('Registrar')}</Button>
      </div>
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
    </form>
  );
}

function Ask({ view, answer, ...writer }: {
  view: EvolutionView; answer: Exclude<Answer, Change>;
} & Writer) {
  // A second weight of the same day would take the place of the first one.
  const here = view.summary.to === view.today
    && (answer.kind === 'none' || answer.weight.day !== view.today);
  return here ? <Weigh {...writer} /> : (
    <Link to="/progresso" className={buttonVariants({ variant: 'outline' })} data-testid="result-weight-other">
      {say('Registrar o peso de outro dia')}
    </Link>
  );
}

/** Whether the plan is moving the weight, before any chart (029/FR-050). */
export function ResultAnswer({ view, ...writer }: { view: EvolutionView } & Writer) {
  const answer = answerOf(view);
  const sentences = () => {
    switch (answer.kind) {
      case 'none': return [say('Nenhum peso neste período.'), say('Dois pesos, em dias diferentes, mostram a mudança.')];
      case 'one': return [
        `${say('Um peso neste período')}: ${formatKg(answer.weight.value)} ${say('em')} ${dayText(answer.weight.day, { day: 'numeric', month: 'long' })}.`,
        say('Registre mais um, em outro dia, para ver a mudança.'),
      ];
      default: return [changeText(answer), goalText(answer)];
    }
  };
  const [first, second] = sentences();
  return (
    <Card className="space-y-4 p-5 sm:p-6">
      <section aria-label={say('Resposta do período')} className="space-y-4">
        <p data-testid="result-answer" className="text-balance text-xl font-semibold leading-snug sm:text-2xl">
          {first}
          {' '}
          <span className="block text-base font-normal text-muted">{second}</span>
        </p>
        {answer.kind === 'change' ? <Way answer={answer} /> : <Ask view={view} answer={answer} {...writer} />}
      </section>
    </Card>
  );
}
