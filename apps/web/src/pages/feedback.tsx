import { type FormEvent, useState } from 'react';
import {
  Button, Card, CardContent, Field, PageHeader, RichText,
} from '@x-nurse/ui';
import { ApiFailure, type FeedbackCategoryValue } from '@x-nurse/contracts';
import { Choice } from '../choice';
import { api } from '../api';
import { useSession } from '../session';
import { say, spokenTree } from '../say';

const categories: { value: FeedbackCategoryValue; label: string }[] = spokenTree([
  { value: 'bug', label: 'Erro no app' },
  { value: 'suggestion', label: 'Sugestão' },
  { value: 'usage', label: 'Dúvida de uso' },
  { value: 'other', label: 'Outro assunto' },
]);

const failure = (error: unknown) => {
  const code = error instanceof ApiFailure ? error.code : '';
  if (code === 'validation_failed') return say('Escreva a mensagem (até 2000 caracteres).');
  if (code === 'unauthorized') return say('Sua sessão terminou. Entre de novo.');
  return say('Não foi possível enviar. Tente de novo.');
};

/**
 * The customer sends feedback to the team (001 "Feedback"; 003/FR-015). Stars are optional,
 * the category defaults to "other", and contact is allowed by default; the e-mail shown is the
 * account's and cannot be edited here.
 */
export function FeedbackPage() {
  const { state } = useSession();
  const session = state.status === 'signed_in' ? state.session : null;
  const [stars, setStars] = useState<number | null>(null);
  const [category, setCategory] = useState<FeedbackCategoryValue>('other');
  const [message, setMessage] = useState('');
  const [allowContact, setAllowContact] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || sending) return;
    if (message.trim().length === 0) {
      setError(say('Escreva a mensagem antes de enviar.'));
      return;
    }
    setSending(true);
    setError(null);
    setNotice(null);
    api.sendFeedback(session.accessToken, {
      stars, category, message, allowContact,
    }).then(() => {
      setMessage('');
      setStars(null);
      setCategory('other');
      setNotice(say('Obrigado! Sua mensagem chegou à equipe.'));
    }, (problem: unknown) => setError(failure(problem))).finally(() => setSending(false));
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title={say('Enviar feedback')} description={say('Conte o que funciona, o que falhou ou o que falta. A equipe lê cada mensagem.')} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" data-testid="feedback-sent" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p> : null}
      <Card>
        <CardContent className="pt-6">
          <form onSubmit={send} className="space-y-5" noValidate>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">{say('Nota (opcional)')}</legend>
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={stars === value}
                    aria-label={`${value}${say(' de 5 estrelas')}`}
                    onClick={() => setStars(stars === value ? null : value)}
                    className={`min-h-11 min-w-11 rounded-lg border text-lg ${stars !== null && value <= stars ? 'border-primary bg-primary/10 text-primary' : 'border-border text-subtle'}`}
                  >
                    ★
                  </button>
                ))}
              </div>
            </fieldset>
            <Field label={say('Assunto')}>{(id) => (
              <Choice
                id={id}
                value={category}
                onChange={(event) => setCategory(event.target.value as FeedbackCategoryValue)}
              >
                {categories.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </Choice>
            )}
            </Field>
            <Field label={say('Mensagem')} hint={`${message.length}/2000`}>{(id) => (
              <RichText
                id={id}
                value={message}
                maxLength={2000}
                required
                onChange={setMessage}
              />
            )}
            </Field>
            <label className="flex items-start gap-3 rounded-lg border border-border p-3 text-sm">
              <input type="checkbox" checked={allowContact} onChange={(event) => setAllowContact(event.target.checked)} className="mt-0.5 size-4" />
              <span>
                <span className="font-medium">{say('A equipe pode me responder')}</span>
                <span className="block text-subtle">{say('Pelo e-mail da conta:')} {session?.email ?? ''}</span>
              </span>
            </label>
            <div className="flex justify-end"><Button type="submit" disabled={sending}>{say('Enviar feedback')}</Button></div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
