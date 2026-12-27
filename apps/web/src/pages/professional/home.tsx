import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import type { ProfessionalMe } from '@x-nurse/contracts';
import {
  Avatar, Badge, Button, ConfirmDialog, Field, Input,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatDate } from '../../format';
import { Password } from '../../password';
import { grantCopy } from '../nutrition/copy';
import { Nothing, Section } from '../nutrition/evolution-parts';
import { passwordCopy } from './copy';
import { ProfessionalFrame } from './frame';
import { RegistrationFields, registrationOf } from './registration';
import { codeOf, usePeople, useProfessional } from './session';

import { say, spokenTree } from '../../say';

const statuses = spokenTree({
  pending: { tone: 'warning', name: 'Under review', text: 'Our team is checking your registration. You can accept invitations after the approval.' },
  approved: { tone: 'success', name: 'Approved', text: 'You can accept invitations.' },
  refused: { tone: 'danger', name: 'Refused', text: 'Correct the registration to have it checked again.' },
  suspended: { tone: 'danger', name: 'Suspended', text: 'Your account is suspended and cannot read any data. Contact support.' },
} as const);

function spokenStatus(status: keyof typeof statuses) {
  const current = statuses[status];
  return { tone: current.tone, name: say(current.name), text: say(current.text) };
}

/** The registration, with the correction while it is not approved (021/FR-021). */
function Registration({ me, token }: { me: ProfessionalMe; token: string }) {
  const client = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { tone, name, text } = spokenStatus(me.status);
  const correct = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    api.correctRegistration(token, registrationOf(event.currentTarget)).then((next) => {
      client.setQueryData(['professional', 'me', token], next);
    }, () => setProblem(say('Could not save. Check the fields and try again.')))
      .finally(() => setBusy(false));
  };
  return (
    <Section
      title={say('Your registration')}
      testId="professional-registration"
      actions={<Badge variant={tone} data-testid="professional-status">{name}</Badge>}
    >
      <p className="text-sm">
        {me.kind && me.country && me.authority
          ? `${me.name} · ${me.kind} · ${me.authority} ${me.country}${say(' · registration ')}${me.registration}`
          : `${me.name} · ${me.council} ${me.region}${say(' · registration ')}${me.registration}`}
      </p>
      <p className="text-sm text-muted">{text}</p>
      {me.reason === null ? null : <p className="rounded-lg border border-border p-3 text-sm">{`${say('Reason')}: ${me.reason}`}</p>}
      {me.status === 'refused' ? (
        <form onSubmit={correct} className="max-w-xl space-y-4">
          <RegistrationFields stored={me} />
          {problem === null ? null : <p role="alert" className="text-sm text-danger">{problem}</p>}
          <Button type="submit" disabled={busy}>{say('Submit for review')}</Button>
        </form>
      ) : null}
    </Section>
  );
}

function RemoveAccount({ token }: { token: string }) {
  const go = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const remove = () => {
    setBusy(true);
    setProblem(null);
    api.removeProfessional(token, password).then(() => {
      go('/hoje', { replace: true });
    }, (failure: unknown) => setProblem(codeOf(failure) === 'invalid_password'
      ? say('Wrong password.') : say('Could not delete. Try again.'))).finally(() => setBusy(false));
  };
  const close = () => {
    setOpen(false);
    setPassword('');
    setProblem(null);
  };
  return (
    <>
      <Button variant="ghost" size="sm" className="text-danger" onClick={() => setOpen(true)}>{say('Delete professional account')}</Button>
      <ConfirmDialog
        open={open}
        title={say('Delete the professional account?')}
        description={say('Every access ends now and this cannot be undone. People still see your name in their history.')}
        confirmLabel={say('Delete account')}
        destructive
        busy={busy || password === ''}
        onCancel={close}
        onConfirm={remove}
      >
        <Field label={say('Your password')} error={problem ?? undefined}>
          {(id) => <Password id={id} autoComplete="current-password" labels={passwordCopy} onChange={(event) => setPassword(event.currentTarget.value)} />}
        </Field>
      </ConfirmDialog>
    </>
  );
}

/** The status of the account and the people of its own grants, and no other list (021/FR-028). */
export function ProfessionalHomePage() {
  const [filter, setFilter] = useState('');
  const { token } = useProfessional();
  const me = useQuery({
    queryKey: ['professional', 'me', token],
    queryFn: () => api.professionalMe(token),
    retry: false,
  });
  const approved = me.data?.status === 'approved';
  const people = usePeople();
  const failed = me.isError || (approved && people.isError);
  const reload = () => {
    Promise.all([
      me.refetch(),
      approved ? people.refetch() : Promise.resolve(),
    ]).catch(() => undefined);
  };
  return (
    <ProfessionalFrame>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{say('People who gave you access')}</h1>
        <Button size="sm" variant="outline" disabled={people.isFetching} onClick={reload}>{say('Refresh list')}</Button>
      </div>
      {approved ? (
        <Field label={say('Find a patient by name')}>
          {(id) => (
            <Input
              id={id}
              data-testid="patient-search"
              value={filter}
              onChange={(event) => setFilter(event.currentTarget.value)}
            />
          )}
        </Field>
      ) : null}
      {failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{codeOf(me.error ?? people.error) === 'session_ended' ? say('Your session ended. Sign out and sign in again.') : say('Could not open your area.')}</p>
          <Button
            size="sm"
            variant="outline"
            onClick={reload}
          >
            {say('Try again')}
          </Button>
        </div>
      ) : null}
      {approved && people.data?.length === 0 ? (
        <Nothing>
          {say('Nobody has confirmed your access yet.')}
          {' '}
          {say('Open the link the person sent you to accept the invitation.')}
        </Nothing>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2" aria-label={say('People')}>
        {(approved ? people.data ?? [] : [])
          .filter((person) => person.name.toLowerCase().includes(filter.trim().toLowerCase()))
          .map((person) => (
            <li key={person.id}>
              <Link
                to={`/pacientes/${person.id}`}
                data-testid={`person-${person.id}`}
                className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary"
              >
                <Avatar name={person.name} className="size-11 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{person.name}</span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {person.sections.map((section) => (
                      <Badge key={section} variant="secondary" className="text-xs">
                        {say(grantCopy.sections[section].name)}
                      </Badge>
                    ))}
                  </span>
                  <span className="mt-1 block text-xs text-subtle">{`${say('Until')} ${formatDate(new Date(Date.parse(person.expiresAt) - 1))}`}</span>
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
