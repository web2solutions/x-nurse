import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Check, X } from 'lucide-react';
import type { DietPageView } from '@x-nurse/contracts';
import { Button, cn } from '@x-nurse/ui';
import { dishName } from './dish-data';
import { DishStage } from './dish-stage';
import { say, spokenTree } from '../../say';

const praise = spokenTree(['Quase nada no prato ainda', 'O prato começou', 'Meio prato', 'Prato quase completo', 'Prato completo']);

/**
 * The text of a diet as a game (029/FR-046): the member says if a statement holds, the paragraph
 * answers, and each right answer puts food on the plate. The whole text is always one touch away.
 */
export function DietQuiz({ page }: { page: DietPageView }) {
  const paragraphs = page.body.split('\n\n');
  const rounds = page.quiz.slice(0, paragraphs.length);
  const [answers, setAnswers] = useState<readonly boolean[]>([]);
  const [round, setRound] = useState(0);
  const board = useRef<HTMLDivElement>(null);
  const played = useRef(false);
  const asked = rounds[round];
  const answer = answers[round];
  const right = answers.filter((said, index) => said === rounds[index]!.holds).length;
  const dish = page.recipes.filter(({ occasion }) => occasion === 'meal')
    .sort((left, other) => other.plate.length - left.plate.length)[0];
  const foods = dish?.plate ?? [];
  const served = Math.round((right / Math.max(1, rounds.length)) * foods.length);
  // The button that had the focus is gone after each move, so the next one takes it.
  useEffect(() => {
    if (played.current) board.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [answer, round]);
  const answerTruth = (truth: boolean) => {
    played.current = true;
    setAnswers([...answers, truth]);
  };
  const correct = asked !== undefined && answer === asked.holds;
  return (
    <section className="space-y-4" aria-labelledby="diet-quiz-title">
      <h2 id="diet-quiz-title" className="text-2xl font-bold tracking-tight">{say('Verdade ou mito?')}</h2>
      <div className="grid items-center gap-6 rounded-3xl border border-border bg-card p-5 sm:p-8 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]" data-testid="diet-quiz">
        <div ref={board} className="min-w-0 space-y-5">
          <ol className="flex gap-2" aria-label={`${right} de ${rounds.length} certas`}>
            {rounds.map(({ statement, holds }, index) => (
              <li
                key={statement}
                aria-hidden
                className={cn(
                  'h-2 flex-1 rounded-full bg-input transition-colors motion-reduce:transition-none',
                  answers[index] === undefined && index === round && 'bg-primary-text',
                  answers[index] !== undefined && (answers[index] === holds ? 'bg-success' : 'bg-warning'),
                )}
              />
            ))}
          </ol>
          {asked === undefined ? (
            <div className="space-y-4" data-testid="diet-quiz-end">
              <p className="text-3xl font-bold tracking-tight">{`${right} de ${rounds.length}`}</p>
              <p className="text-lg">{`${praise[Math.round((right / Math.max(1, rounds.length)) * 4)]}.`}</p>
              <div className="flex flex-wrap gap-3">
                <Button data-testid="diet-quiz-again" onClick={() => { setAnswers([]); setRound(0); }}>{say('Jogar de novo')}</Button>
                {dish === undefined ? null : (
                  <Link className="inline-flex min-h-10 items-center font-medium text-primary-text underline-offset-4 hover:underline" to={`/nutricao/receitas/${dish.id}`}>
                    {`${say('Ver ')}${dishName(dish.name).dish}`}
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <>
              <p className="text-2xl font-semibold leading-snug text-balance sm:text-3xl" data-testid="diet-quiz-statement">{asked.statement}</p>
              {answer === undefined ? (
                <div className="grid grid-cols-2 gap-3">
                  <Button className="h-14 text-lg" variant="outline" data-testid="diet-quiz-true" onClick={() => answerTruth(true)}>
                    <Check />
                    {say('Verdade')}
                  </Button>
                  <Button className="h-14 text-lg" variant="outline" data-testid="diet-quiz-false" onClick={() => answerTruth(false)}>
                    <X />
                    {say('Mito')}
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div role="status" className="space-y-2">
                    <p className={cn('text-lg font-semibold', correct ? 'text-success' : 'text-warning')} data-testid="diet-quiz-verdict">
                      {`${correct ? say('Acertou') : say('Não foi desta vez')}${say(': é ')}${asked.holds ? say('verdade') : say('mito')}.`}
                    </p>
                    <p className="leading-relaxed text-muted">{paragraphs[round]}</p>
                  </div>
                  <Button data-testid="diet-quiz-next" onClick={() => setRound(round + 1)}>
                    {round + 1 === rounds.length ? say('Ver o resultado') : say('Próxima')}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
        <div className="mx-auto w-full max-w-64 text-center md:max-w-80">
          <DishStage foods={foods.slice(0, served)} />
          <p className="mt-1 text-sm text-muted">{say('Cada acerto põe comida no prato.')}</p>
        </div>
      </div>
      <details className="rounded-2xl border border-border px-5 py-4">
        <summary className="cursor-pointer font-medium">{say('Ler o texto inteiro')}</summary>
        <div className="mt-4 gap-x-10 leading-relaxed md:columns-2" data-testid="diet-body">
          {paragraphs.map((paragraph) => <p key={paragraph} className="mb-4 break-inside-avoid">{paragraph}</p>)}
        </div>
      </details>
    </section>
  );
}
