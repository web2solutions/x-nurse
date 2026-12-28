import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  Check, ChevronDown, Lock, Plus,
} from 'lucide-react';
import type { AssessmentInput, AssessmentView } from '@x-nurse/contracts';
import {
  Button, Field, RichText, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatDay } from '../../format';
import { withSuggestion } from './assessment-data';
import { assessmentCopy } from './copy';
import { Section } from './evolution-parts';
import { useAssessment, type Writer } from './use-nutrition';
import { say } from '../../say';

const topics = ['reason', 'history', 'allergies', 'restrictions', 'routine'] as const;

type Topic = (typeof topics)[number];

function RecordForm({ stored, run, busy }: { stored: AssessmentView } & Writer) {
  const [draft, setDraft] = useState<Partial<AssessmentInput>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const valueOf = (topic: keyof AssessmentInput) => draft[topic] ?? stored[topic];
  const [open, setOpen] = useState<Topic | null>(
    () => topics.find((topic) => stored[topic].trim() === '') ?? null,
  );
  const answered = topics.filter((topic) => valueOf(topic).trim() !== '').length;
  const changed = topics.some((topic) => valueOf(topic) !== stored[topic]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const { updatedOn, ...answers } = stored;
    const problem = await run(async (token) => {
      await api.saveNutritionAssessment(token, { ...answers, ...draft });
      return {
        text: say('Ficha salva'),
        undo: async (bearer) => { await api.saveNutritionAssessment(bearer, answers); },
      };
    });
    setFailure(problem);
    if (problem === null) {
      // What the member typed while it was saving stays.
      setDraft((now) => (now === draft ? {} : now));
    }
  };
  return (
    <form onSubmit={(event) => { save(event).catch(() => undefined); }} className="space-y-4">
      <Section
        title={say('Sua ficha')}
        testId="assessment-record"
        note={`${answered} ${say('de')} ${topics.length} ${say('respondidas.')} ${stored.updatedOn === null ? say('Responda o que quiser, na ordem que quiser.') : `${say('Atualizada em')} ${formatDay(stored.updatedOn)}.`}`}
      >
        <ul className="space-y-2">
          {topics.map((topic) => {
            const { label, hint, suggestions } = assessmentCopy.record[topic];
            const answer = valueOf(topic).trim();
            return (
              <li key={topic} className="rounded-xl border border-border">
                <button
                  type="button"
                  aria-expanded={open === topic}
                  data-testid={`assessment-open-${topic}`}
                  onClick={() => setOpen(open === topic ? null : topic)}
                  className="flex min-h-14 w-full items-center gap-3 rounded-xl px-4 py-3 text-left hover:bg-elevated"
                >
                  <span aria-hidden className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border [&_svg]:size-4', answer === '' ? 'border-input' : 'border-transparent bg-success text-accent-foreground')}>
                    {answer === '' ? null : <Check />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{label}</span>
                    {open === topic ? null : <span className="block truncate text-sm text-muted">{answer === '' ? hint : answer}</span>}
                  </span>
                  <ChevronDown aria-hidden className={cn('size-4 shrink-0 text-muted transition-transform motion-reduce:transition-none', open === topic && 'rotate-180')} />
                </button>
                <div hidden={open !== topic} className="space-y-2 px-4 pb-4">
                <Field label={hint}>
                  {(id) => (
                    <RichText
                      id={id}
                      maxLength={2000}
                      data-testid={`assessment-${topic}`}
                      value={valueOf(topic) ?? ''}
                      onChange={(next) => setDraft({ ...draft, [topic]: next })}
                    />
                  )}
                </Field>
                {suggestions.length === 0 ? null : (
                  <div className="flex flex-wrap gap-1.5">
                    {suggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        aria-label={`${say('Adicionar ')}${suggestion} ${say('em')} ${label}`}
                        className="inline-flex min-h-8 items-center gap-1 rounded-full border border-border px-2.5 text-xs text-muted transition-colors hover:border-primary hover:text-foreground"
                        onClick={() => setDraft({
                          ...draft, [topic]: withSuggestion(valueOf(topic), suggestion),
                        })}
                      >
                        <Plus className="size-3" aria-hidden />
                        {suggestion}
                      </button>
                    ))}
                  </div>
                )}
                {topic === 'allergies' ? (
                  <p className="text-xs text-muted">
                    {assessmentCopy.allergens}
                    {' '}
                    <Link to="/nutricao/alimentos?parte=evitar" className="font-medium text-primary-text underline underline-offset-2">{say('Abrir Cozinha')}</Link>
                  </p>
                ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        {failure === null ? null : <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border pt-4">
          <p className="flex min-w-0 flex-1 basis-64 items-start gap-2 text-xs text-muted">
            <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {assessmentCopy.privacy}
          </p>
          <Button type="submit" data-testid="assessment-save" disabled={busy || !changed}>{say('Salvar ficha')}</Button>
        </div>
      </Section>
    </form>
  );
}

/** What the member tells about themselves, in their own words (014/AC-040.1). */
export function RecordPart(writer: Writer) {
  const assessment = useAssessment();
  if (assessment.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
        <p>{say('Não foi possível abrir a sua ficha.')}</p>
        <Button size="sm" variant="outline" onClick={() => { assessment.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
      </div>
    );
  }
  return assessment.data === undefined
    ? <p role="status" className="text-sm text-muted">{say('Abrindo a ficha…')}</p>
    : <RecordForm stored={assessment.data} {...writer} />;
}
