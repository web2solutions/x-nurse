import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import type { ProfessionalMe } from '@x-nurse/contracts';
import {
  Badge, Button, ConfirmDialog, Field,
} from '@x-nurse/ui';
import { api } from '../../api';
import { EnglishFormat } from '../../format';
import { Password } from '../../password';
import { grantCopy } from '../nutrition/copy';
import { Nothing, Section } from '../nutrition/evolution-parts';
import { passwordCopy } from './copy';
import { ProfessionalFrame } from './frame';
import { RegistrationFields, registrationOf } from './registration';
import { codeOf, usePeople, useProfessional } from './session';

const statuses = {
  pending: { tone: 'warning', name: 'Under review', text: 'Our team is checking your registration. You can accept invitations after the approval.' },
  approved: { tone: 'success', name: 'Approved', text: 'You can accept invitations.' },
  refused: { tone: 'danger', name: 'Refused', text: 'Correct the registration to have it checked again.' },
  suspended: { tone: 'danger', name: 'Suspended', text: 'Your account is suspended and cannot read any data. Contact support.' },
} as const;

/** The registration, with the correction while it is not approved (021/FR-021). */
function Registration({ me, token }: { me: ProfessionalMe; token: string }) {
  const client = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { tone, name, text } = statuses[me.status];
  const correct = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    api.correctRegistration(token, registrationOf(event.currentTarget)).then((next) => {
      client.setQueryData(['professional', 'me', token], next);
    }, () => setProblem('Could not save. Check the fields and try again.'))
      .finally(() => setBusy(false));
  };
  return (
    <Section
      title="Your registration"
      testId="professional-registration"
      actions={<Badge variant={tone} data-testid="professional-status">{name}</Badge>}
    >
      <p className="text-sm">
        {me.kind && me.country && me.authority
          ? `${me.name} · ${me.kind} · ${me.authority} ${me.country} · registration ${me.registration}`
          : `${me.name} · ${me.council} ${me.region} · registration ${me.registration}`}
      </p>
      <p className="text-sm text-muted">{text}</p>
      {me.reason === null ? null : <p className="rounded-lg border border-border p-3 text-sm">{`Reason: ${me.reason}`}</p>}
      {me.status === 'refused' ? (
        <form onSubmit={correct} className="max-w-xl space-y-4">
          <RegistrationFields stored={me} />
          {problem === null ? null : <p role="alert" className="text-sm text-danger">{problem}</p>}
          <Button type="submit" disabled={busy}>Submit for review</Button>
        </form>
      ) : null}
    </Section>
  );
}

function RemoveAccount({ token }: { token: string }) {
  const go = useNavigate();
  const { end } = useProfessional();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const remove = () => {
    setBusy(true);
    setProblem(null);
    api.removeProfessional(token, password).then(() => {
      end();
      go('/profissional/entrar', { replace: true });
    }, (failure: unknown) => setProblem(codeOf(failure) === 'invalid_password'
      ? 'Wrong password.' : 'Could not delete. Try again.')).finally(() => setBusy(false));
  };
  const close = () => {
    setOpen(false);
    setPassword('');
    setProblem(null);
  };
  return (
    <>
      <Button variant="ghost" size="sm" className="text-danger" onClick={() => setOpen(true)}>Delete professional account</Button>
      <ConfirmDialog
        open={open}
        title="Delete the professional account?"
        description="Every access ends now and this cannot be undone. People still see your name in their history."
        confirmLabel="Delete account"
        destructive
        busy={busy || password === ''}
        onCancel={close}
        onConfirm={remove}
      >
        <Field label="Your password" error={problem ?? undefined}>
          {(id) => <Password id={id} autoComplete="current-password" labels={passwordCopy} onChange={(event) => setPassword(event.currentTarget.value)} />}
        </Field>
      </ConfirmDialog>
    </>
  );
}

/** The status of the account and the people of its own grants, and no other list (021/FR-028). */
export function ProfessionalHomePage() {
  const { session } = useProfessional();
  const { token } = (session!);
  const me = useQuery({
    queryKey: ['professional', 'me', token],
    queryFn: () => api.professionalMe(token),
    retry: false,
  });
  const people = usePeople();
  const failed = me.isError || people.isError;
  const reload = () => {
    Promise.all([me.refetch(), people.refetch()]).catch(() => undefined);
  };
  return (
    <ProfessionalFrame>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">People who gave you access</h1>
        <Button size="sm" variant="outline" disabled={people.isFetching} onClick={reload}>Refresh list</Button>
      </div>
      {failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{codeOf(me.error ?? people.error) === 'session_ended' ? 'Your session ended. Sign out and sign in again.' : 'Could not open your area.'}</p>
          <Button
            size="sm"
            variant="outline"
            onClick={reload}
          >
            Try again
          </Button>
        </div>
      ) : null}
      {people.data?.length === 0 ? (
        <Nothing>
          Nobody has confirmed your access yet.
          {' '}
          Open the link the person sent you to accept the invitation.
        </Nothing>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2" aria-label="People">
        {(people.data ?? []).map((person) => (
          <li key={person.id}>
            <Link
              to={`/profissional/pessoas/${person.id}`}
              data-testid={`person-${person.id}`}
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary"
            >
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium">{person.name}</span>
                <span className="block text-sm text-muted">{person.sections.map((section) => grantCopy.sections[section].name).join(', ')}</span>
                <span className="block text-xs text-subtle">{`Until ${EnglishFormat.date(new Date(Date.parse(person.expiresAt) - 1))}`}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {me.data === undefined ? null : <Registration me={me.data} token={token} />}
      <RemoveAccount token={token} />
    </ProfessionalFrame>
  );
}
