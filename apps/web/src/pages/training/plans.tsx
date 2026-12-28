import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import {
  Archive, BarChart3, CheckCircle2, PenLine, Sparkles, Users,
} from 'lucide-react';
import type { PlanSummaryView } from '@x-nurse/contracts';
import {
  Badge, Button, Card, Dialog, PageHeader, buttonVariants,
} from '@x-nurse/ui';
import { api } from '../../api';
import { ListEmpty } from '../../empty';
import { formatDay } from '../../format';
import { Skeleton } from '../../skeletons';
import { useToken } from '../training-hooks';
import {
  TrainerNav, goalText, originText, weekdayText, LoadFailed,
} from './kit';
import { say } from '../../say';

/** Every query a change of plan moves (016/FR-020). */
export const planQueries = [
  'trainer-plans', 'trainer-plan', 'trainer-today', 'trainer-evolution', 'trainer-performance',
  'trainer-plan-stats', 'training-routines',
] as const;

/** Refreshes every screen that reads the active plan. */
export function usePlanRefresh() {
  const token = useToken();
  const queryClient = useQueryClient();
  return () => Promise.all(planQueries.map((key) => (
    queryClient.invalidateQueries({ queryKey: [key, token] })
  )));
}

/** The plans of the member, the active one first (016/FR-020). */
export function usePlans() {
  const token = useToken();
  return useQuery({ queryKey: ['trainer-plans', token], queryFn: () => api.trainerPlans(token) });
}

/** The plan's stretch as it reads: "01/12/2026 a 18/12/2026", or "desde" while it is active. */
export const stretchText = (plan: PlanSummaryView): string => {
  if (!plan.firstDay) return say('Nunca usado');
  if (plan.active) return `${say('Ativo desde ')}${formatDay(plan.firstDay)}`;
  return `${formatDay(plan.firstDay)} a ${formatDay(plan.lastDay ?? plan.firstDay)}`;
};

/** Done against planned, as a share; none planned reads as no share. */
export const adherenceOf = (plan: Pick<PlanSummaryView, 'sessionsDone' | 'sessionsPlanned'>): number | null => (
  plan.sessionsPlanned === 0
    ? null
    : Math.min(100, Math.round((plan.sessionsDone / plan.sessionsPlanned) * 100))
);

/** Asks before a plan moves to Arquivados (016/FR-020); its sessions and statistics stay. */
export function ArchiveDialog({
  plan, onClose, onConfirm, busy, failed,
}: {
  plan: Pick<PlanSummaryView, 'title' | 'active'> | null;
  onClose: () => void;
  onConfirm: () => void;
  busy: boolean;
  failed: boolean;
}) {
  return (
    <Dialog
      open={plan !== null}
      onClose={onClose}
      title={`${say('Arquivar “')}${plan?.title ?? ''}”?`}
      description={plan?.active
        ? say('Ele deixa de ser o plano ativo e vai para Arquivados. Os treinos e as estatísticas ficam guardados, e ele pode voltar quando você quiser.')
        : say('Ele vai para Arquivados. Os treinos e as estatísticas ficam guardados, e ele pode voltar quando você quiser.')}
      footer={(
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>{say('Cancelar')}</Button>
          <Button onClick={onConfirm} disabled={busy} data-testid="confirm-archive">
            <Archive /> {say('Arquivar')}
          </Button>
        </div>
      )}
    >
      {failed ? <p role="alert" className="text-sm text-danger">{say('Não foi possível arquivar. Tente de novo.')}</p> : null}
    </Dialog>
  );
}

/**
 * Asks before a plan takes the place of the active one (016/FR-020, AC-020.1). The old plan keeps
 * its sessions and statistics and can come back with one tap.
 */
export function SwitchDialog({
  open, onClose, onConfirm, busy, failed, target, current,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  busy: boolean;
  failed: boolean;
  target: string;
  current: string | null;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`${say('Usar “')}${target}”?`}
      description={current
        ? `“${current}${say('” deixa de ser o plano ativo. Os treinos e as estatísticas dele ficam guardados em Meus planos, e ele pode voltar quando você quiser.')}`
        : say('Ele passa a ser o seu plano ativo: o Hoje e a semana seguem os dias dele.')}
      footer={(
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>{say('Cancelar')}</Button>
          <Button onClick={onConfirm} disabled={busy} data-testid="confirm-switch">{say('Usar este plano')}</Button>
        </div>
      )}
    >
      {failed ? <p role="alert" className="text-sm text-danger">{say('Não foi possível trocar de plano. Tente de novo.')}</p> : null}
    </Dialog>
  );
}

function PlanCard({
  plan, onActivate, onArchive, busy,
}: {
  plan: PlanSummaryView;
  onActivate: () => void;
  onArchive: () => void;
  busy: boolean;
}) {
  const adherence = adherenceOf(plan);
  const status = () => {
    if (plan.active) return <Badge variant="success"><CheckCircle2 className="size-3" aria-hidden /> {say('Ativo')}</Badge>;
    if (plan.archivedAt) return <Badge variant="outline">{say('Arquivado')}</Badge>;
    return <Badge variant="outline">{say('Guardado')}</Badge>;
  };
  return (
    <Card className="flex h-full flex-col gap-3 p-4" data-testid={`plan-card-${plan.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        {status()}
        <Badge variant="outline">{plan.answers ? goalText[plan.answers.goal].name : originText[plan.origin]}</Badge>
      </div>
      <div>
        <h3 className="font-semibold">
          <Link to={`/treinos/planos/${plan.id}`} className="hover:underline">{plan.title}</Link>
        </h3>
        <p className="text-sm text-muted">{stretchText(plan)}</p>
      </div>
      <p className="text-sm">
        {plan.dayLabels.length} {plan.dayLabels.length === 1 ? 'dia' : 'dias'} · {plan.exerciseCount} {say('exercícios')}
        {' · '}
        {plan.weekdays.map((day) => weekdayText[day]).join(', ')}
      </p>
      <div className="space-y-1">
        <div className="flex justify-between text-xs text-muted">
          <span>{plan.sessionsDone} {'de'} {plan.sessionsPlanned} {say('treinos feitos')}</span>
          <span className="font-mono tabular-nums">{adherence === null ? '—' : `${adherence}%`}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-elevated" aria-hidden>
          <div className="h-full rounded-full bg-primary" style={{ width: `${adherence ?? 0}%` }} />
        </div>
      </div>
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        <Link to={`/treinos/planos/${plan.id}`} data-testid={`plan-open-${plan.id}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <BarChart3 /> {say('Estatísticas')}
        </Link>
        {plan.active ? (
          <Link to="/treinos/plano" className={buttonVariants({ size: 'sm' })}>{say('Abrir o plano')}</Link>
        ) : (
          <Button size="sm" disabled={busy} data-testid={`plan-activate-${plan.id}`} onClick={onActivate}>{say('Usar este plano')}</Button>
        )}
        <Link to={`/treinos/rotinas/${plan.id}`} data-testid={`plan-edit-${plan.id}`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          <PenLine /> {say('Editar')}
        </Link>
        {plan.archivedAt ? null : (
          <Button variant="ghost" size="sm" disabled={busy} data-testid={`plan-archive-${plan.id}`} onClick={onArchive}>
            <Archive /> {say('Arquivar')}
          </Button>
        )}
      </div>
    </Card>
  );
}

/**
 * Meus planos (016/FR-020, FR-021): the active plan, the others kept, and the archived ones,
 * each with its stretch and adherence; one tap switches, archives, or opens the statistics.
 */
export function TrainingPlansPage() {
  const token = useToken();
  const go = useNavigate();
  const plans = usePlans();
  const refresh = usePlanRefresh();
  const [switching, setSwitching] = useState<PlanSummaryView | null>(null);
  const [archiving, setArchiving] = useState<PlanSummaryView | null>(null);
  const activate = useMutation({
    mutationFn: (id: string) => api.activateTrainerPlan(token, id),
    onSuccess: async () => {
      setSwitching(null);
      await refresh();
    },
  });
  const archive = useMutation({
    mutationFn: (id: string) => api.archiveTrainerPlan(token, id),
    onSuccess: async () => {
      setArchiving(null);
      await refresh();
    },
  });
  const active = plans.data?.find((plan) => plan.active) ?? null;
  const kept = plans.data?.filter((plan) => !plan.active && !plan.archivedAt) ?? [];
  const archived = plans.data?.filter((plan) => plan.archivedAt) ?? [];
  const busy = activate.isPending || archive.isPending;
  const grid = (list: PlanSummaryView[], testId: string) => (
    <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3" data-testid={testId}>
      {list.map((plan) => (
        <li key={plan.id}>
          <PlanCard
            plan={plan}
            busy={busy}
            onActivate={() => (active ? setSwitching(plan) : activate.mutate(plan.id))}
            onArchive={() => setArchiving(plan)}
          />
        </li>
      ))}
    </ul>
  );

  const content = () => {
    if (plans.isPending) return <Skeleton className="h-64 rounded-xl" />;
    if (plans.isError) return <LoadFailed testId="plans-error" what={say('os seus planos')} onRetry={() => { void plans.refetch(); }} />;
    if (plans.data.length === 0) {
      return (
        <ListEmpty
          testId="plans-empty"
          variant="treino"
          title={say('Nenhum plano ainda')}
          description={say('Monte um plano pelo assistente, use um programa da equipe ou monte a sua própria rotina.')}
        />
      );
    }
    return (
      <div className="space-y-8">
        {activate.isError && !switching ? <p role="alert" className="text-sm text-danger">{say('Não foi possível usar este plano. Tente de novo.')}</p> : null}
        <section aria-labelledby="active-title" className="space-y-3">
          <h2 id="active-title" className="text-lg font-semibold">{say('Plano ativo')}</h2>
          {active ? grid([active], 'plans-active') : (
            <p className="text-sm text-muted" data-testid="plans-no-active">{say('Nenhum plano ativo. Escolha um abaixo ou monte um novo.')}</p>
          )}
        </section>
        {kept.length ? (
          <section aria-labelledby="kept-title" className="space-y-3">
            <h2 id="kept-title" className="text-lg font-semibold">{say('Outros planos')}</h2>
            {grid(kept, 'plans-kept')}
          </section>
        ) : null}
        {archived.length ? (
          <section aria-labelledby="archived-title" className="space-y-3">
            <h2 id="archived-title" className="text-lg font-semibold">{say('Arquivados')}</h2>
            {grid(archived, 'plans-archived')}
          </section>
        ) : null}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <TrainerNav />
      <PageHeader title={say('Meus planos')} description={say('Um plano fica ativo por vez. Os outros guardam os treinos e as estatísticas.')} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Button size="lg" data-testid="plans-wizard" onClick={() => go('/treinos/novo-plano')}><Sparkles /> {say('Novo plano pelo assistente')}</Button>
        <Button size="lg" variant="outline" data-testid="plans-programs" onClick={() => go('/treinos#programas')}><Users /> {say('Programas da equipe')}</Button>
        <Button size="lg" variant="outline" data-testid="plans-own" onClick={() => go('/treinos/rotinas/nova')}><PenLine /> {say('Montar minha rotina')}</Button>
      </div>
      {archive.isError ? <p role="alert" className="text-sm text-danger">{say('Não foi possível arquivar. Tente de novo.')}</p> : null}
      {content()}
      <SwitchDialog
        open={switching !== null}
        onClose={() => { setSwitching(null); activate.reset(); }}
        onConfirm={() => { if (switching) activate.mutate(switching.id); }}
        busy={activate.isPending}
        failed={activate.isError}
        target={switching?.title ?? ''}
        current={active && active.id !== switching?.id ? active.title : null}
      />
      <ArchiveDialog
        plan={archiving}
        onClose={() => { setArchiving(null); archive.reset(); }}
        onConfirm={() => { if (archiving) archive.mutate(archiving.id); }}
        busy={archive.isPending}
        failed={archive.isError}
      />
    </div>
  );
}
