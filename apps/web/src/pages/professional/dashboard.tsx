import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Clock, Syringe } from 'lucide-react';
import {
  Avatar, Badge, Card, CardContent, CardHeader, CardTitle, PageHeader, StatCard, buttonVariants,
} from '@x-nurse/ui';
import { ComingSoonArt } from '../../art';
import { formatDate } from '../../format';
import { grantCopy } from '../nutrition/copy';
import { api } from '../../api';
import { useSession } from '../../session';
import { NutritionTodayCard } from '../nutrition/today-card';
import { ProfessionalFrame } from './frame';
import { codeOf, usePeople, useProfessional } from './session';

import { say, spokenTree } from '../../say';

const statuses = spokenTree({
  pending: { tone: 'warning' as const, name: 'Em revisão' },
  approved: { tone: 'success' as const, name: 'Aprovado' },
  refused: { tone: 'danger' as const, name: 'Recusado' },
  suspended: { tone: 'danger' as const, name: 'Suspenso' },
});

function useWaiting() {
  const { token, me } = useProfessional();
  return useQuery({
    queryKey: ['professional', 'pending', token],
    queryFn: () => api.waitingAccesses(token),
    enabled: token !== '' && me?.status === 'approved',
    retry: false,
  });
}

function PersonalSummary() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const today = useQuery({
    queryKey: ['today', token],
    queryFn: () => api.today(token),
    enabled: token !== '',
    retry: false,
  });
  const doses = today.data?.doses ?? [];
  const taken = doses.filter((dose) => dose.state === 'taken').length;
  const next = doses.find((dose) => dose.state === 'pending');
  return (
    <section className="space-y-4" aria-labelledby="personal-summary">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="personal-summary" className="text-lg font-semibold tracking-tight">{say('Uso pessoal')}</h2>
        <Link to="/hoje" className={buttonVariants({ variant: 'outline', size: 'sm' })}>{say('Abrir Hoje')}</Link>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <StatCard
          label={say('Doses hoje')}
          value={today.data ? `${taken}/${doses.length}` : '—'}
          icon={<Syringe />}
        />
        <StatCard
          label={say('Próxima dose')}
          value={next ? next.dueTime : '—'}
          hint={next ? next.name : say('Nada pendente')}
          icon={<Clock />}
        />
      </div>
      <NutritionTodayCard />
    </section>
  );
}

/** Registration, patients, waiting confirmations, and a personal summary (028/FR-002). */
export function ProfessionalDashboardPage() {
  const { me } = useProfessional();
  const people = usePeople();
  const waiting = useWaiting();
  const failed = people.isError || waiting.isError;
  const status = me === null ? null : statuses[me.status];
  return (
    <ProfessionalFrame>
      <PageHeader
        title={say('Painel')}
        description={say('Pacientes, confirmações e o seu uso pessoal.')}
      />
      <div className="max-w-md" data-testid="dashboard-illustration">
        <ComingSoonArt />
      </div>
      {failed ? (
        <p role="alert" className="text-sm text-danger">
          {codeOf(people.error ?? waiting.error) === 'session_ended'
            ? say('Sua sessão terminou. Entre de novo.')
            : say('Não foi possível abrir o painel.')}
        </p>
      ) : null}
      <Card data-testid="dashboard-registration">
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>{say('Registro')}</CardTitle>
          {status === null ? null : (
            <Badge variant={status.tone} data-testid="dashboard-status">{say(status.name)}</Badge>
          )}
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted">
            {me === null ? say('Carregando…') : `${me.name} · ${me.registration}`}
          </p>
        </CardContent>
      </Card>
      <section className="space-y-3" aria-labelledby="dashboard-patients">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="dashboard-patients" className="text-lg font-semibold tracking-tight">{say('Pacientes')}</h2>
          <Link to="/pacientes" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            {say('Abrir lista')}
          </Link>
        </div>
        {people.data?.length === 0 ? (
          <Card className="p-6 text-center" data-testid="dashboard-empty-patients">
            <ComingSoonArt />
            <p className="mt-3 text-sm text-muted">{say('Ninguém confirmou seu acesso ainda.')}</p>
          </Card>
        ) : null}
        <ul className="grid gap-3 sm:grid-cols-2" aria-label={say('Pacientes em atendimento')}>
          {(people.data ?? []).map((person) => (
            <li key={person.id}>
              <Link
                to={`/pacientes/${person.id}`}
                data-testid={`dashboard-person-${person.id}`}
                className={
                  'flex items-center gap-3 rounded-xl border border-border bg-card p-4 '
                  + 'transition-colors hover:border-primary'
                }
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
                  <span className="mt-1 block text-xs text-subtle">
                    {`${say('Until')} ${formatDate(new Date(Date.parse(person.expiresAt) - 1))}`}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-3" aria-labelledby="dashboard-waiting">
        <h2 id="dashboard-waiting" className="text-lg font-semibold tracking-tight">
          {say('Esperando confirmação')}
        </h2>
        {waiting.data?.length === 0 ? (
          <p className="text-sm text-muted">{say('Nenhum acesso esperando confirmação.')}</p>
        ) : null}
        <ul className="grid gap-3" aria-label={say('Acessos esperando confirmação')}>
          {(waiting.data ?? []).map((one) => (
            <li
              key={one.id}
              data-testid={`dashboard-waiting-${one.id}`}
              className="rounded-xl border border-border bg-card p-4"
            >
              <p className="font-medium">{one.name}</p>
              <p className="text-sm text-muted">
                {say('Esperando a confirmação desta pessoa. Nenhum dado de saúde abre antes disso.')}
              </p>
            </li>
          ))}
        </ul>
      </section>
      <PersonalSummary />
    </ProfessionalFrame>
  );
}
