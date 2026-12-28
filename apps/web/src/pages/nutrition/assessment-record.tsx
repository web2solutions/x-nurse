import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Lock, Plus } from 'lucide-react';
import type { AssessmentInput, AssessmentView } from '@x-nurse/contracts';
import { Button, Field, RichText } from '@x-nurse/ui';
import { api } from '../../api';
import { formatDay } from '../../format';
import { withSuggestion } from './assessment-data';
import { assessmentCopy } from './copy';
import { Section } from './evolution-parts';
import { useAssessment, type Writer } from './use-nutrition';
import { say } from '../../say';

const topics = ['reason', 'history', 'allergies', 'restrictions', 'routine'] as const;

function RecordForm({ stored, run, busy }: { stored: AssessmentView } & Writer) {
  const [draft, setDraft] = useState<Partial<AssessmentInput>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const valueOf = (topic: keyof AssessmentInput) => draft[topic] ?? stored[topic];
  const changed = topics.some((topic) => valueOf(topic) !== stored[topic]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const { updatedOn, ...answers } = stored;
    const problem = await run(async (token) => {
      await api.saveNutritionAssessment(token, { ...answers, ...draft });
      return say('Ficha salva');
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
        note={stored.updatedOn === null ? say('Responda o que quiser, na ordem que quiser.') : `${say('Atualizada em ')}${formatDay(stored.updatedOn)}`}
      >
        <div className="grid gap-x-6 gap-y-6 lg:grid-cols-2">
          {topics.map((topic) => {
            const { label, hint, suggestions } = assessmentCopy.record[topic];
            return (
              <div key={topic} className={topic === 'reason' ? 'space-y-2 lg:col-span-2' : 'space-y-2'}>
                <Field label={label} hint={hint}>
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
                        aria-label={`${say('Adicionar ')}${suggestion} em ${label}`}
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
                    <Link to="/nutricao/alimentos" className="font-medium text-primary-text underline underline-offset-2">{say('Abrir Alimentos')}</Link>
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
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
