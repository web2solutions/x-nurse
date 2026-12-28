import { type FormEvent, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiFailure, type ProfessionalMe } from '@x-nurse/contracts';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle,
} from '@x-nurse/ui';
import { api } from '../../api';
import { RegistrationFields, registrationOf } from './registration';

import { say, spokenTree } from '../../say';

const statuses = spokenTree({
  pending: { tone: 'warning' as const, name: 'Under review', text: 'Our team is checking your registration. The professional modules stay closed until the approval.' },
  approved: { tone: 'success' as const, name: 'Approved', text: 'Open Pacientes to see the people who gave you access.' },
  refused: { tone: 'danger' as const, name: 'Refused', text: 'Correct the registration to have it checked again.' },
  suspended: { tone: 'danger' as const, name: 'Suspended', text: 'The professional modules are closed. Your customer account stays open.' },
});

function problemOf(error: unknown): string {
  const code = error instanceof ApiFailure ? error.code : '';
  if (code === 'already_requested') return say('This account already has a professional registration.');
  if (code === 'validation_failed') return say('Check the name, kind, country, authority, and registration number.');
  return say('Could not send the request. Try again.');
}

function RegistrationStatus({ me }: { me: ProfessionalMe }) {
  const current = statuses[me.status];
  const { tone } = current;
  const name = say(current.name);
  const text = say(current.text);
  return (
    <div className="space-y-2" data-testid="professional-registration">
      <Badge variant={tone} data-testid="professional-status">{name}</Badge>
      <p className="text-sm">
        {me.kind && me.country && me.authority
          ? `${me.name} · ${me.kind} · ${me.authority} ${me.country}${say(' · registration ')}${me.registration}`
          : `${me.name} · ${me.council} ${me.region}${say(' · registration ')}${me.registration}`}
      </p>
      <p className="text-sm text-muted">{text}</p>
      {me.reason === null ? null : <p className="rounded-lg border border-border p-3 text-sm">{`${say('Reason: ')}${me.reason}`}</p>}
    </div>
  );
}

/** A signed-in customer asks to become a professional (033/FR-016, 021/FR-021). */
export function ProfessionalRequestCard({ token }: { token: string }) {
  const client = useQueryClient();
  const me = useQuery({
    queryKey: ['professional', 'me', token],
    queryFn: () => api.professionalMe(token),
    enabled: token !== '',
    retry: false,
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const missing = me.error instanceof ApiFailure && me.error.code === 'not_found';
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    const work = me.data?.status === 'refused'
      ? api.correctRegistration(token, registrationOf(event.currentTarget))
      : api.requestProfessional(token, registrationOf(event.currentTarget));
    work.then((next) => {
      client.setQueryData(['professional', 'me', token], next);
    }, (failure: unknown) => setProblem(problemOf(failure)))
      .finally(() => setBusy(false));
  };
  return (
    <Card data-testid="professional-request">
      <CardHeader><CardTitle>{say('Conta profissional')}</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {me.isPending ? <p className="text-sm text-muted">{say('Checking the registration.')}</p> : null}
        {me.data ? <RegistrationStatus me={me.data} /> : null}
        {missing || me.data?.status === 'refused' ? (
          <form onSubmit={send} className="max-w-xl space-y-4">
            <p className="text-sm text-muted">
              {say('Ask to change this customer account to a professional account.')}
              {' '}
              {say('An operator reviews the request.')}
            </p>
            <RegistrationFields stored={me.data} />
            {problem === null ? null : <p role="alert" className="text-sm text-danger">{problem}</p>}
            <Button type="submit" disabled={busy}>
              {me.data?.status === 'refused' ? say('Submit for review') : say('Request professional account')}
            </Button>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
