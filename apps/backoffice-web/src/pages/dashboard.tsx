import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  Activity, BookCheck, Package, ScrollText, TriangleAlert, UserPlus, Users,
} from 'lucide-react';
import {
  DataTable, PageHeader, Panel, StatCard, StatusBadge, buttonVariants, type Column,
} from '@x-nurse/ui';
import {
  ApiFailure, type AdminDashboard, type AuditEntry,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';
import { roleLabels } from '../areas';
import { actionName, formatWhen } from './audit-names';

function dayLabel(day: string): string {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}

function DayChart({
  title, unit, series,
}: { title: string; unit: string; series: { day: string; count: number }[] }) {
  const max = Math.max(1, ...series.map((point) => point.count));
  const total = series.reduce((sum, point) => sum + point.count, 0);
  const first = series[0]?.day ?? '';
  const last = series[series.length - 1]?.day ?? '';
  return (
    <Panel title={title} description={`${total} nos últimos ${series.length} dias`}>
      {/* The bars expose each count only in a hover title, so the visual chart is decorative
          (aria-hidden) and never enters the accessibility tree; the visually hidden table
          below is the readable alternative with the measure, its unit, and every real count,
          zeros included (009/FR-009, AC-009.1). */}
      <div className="relative h-40" aria-hidden="true">
        <div className="absolute inset-0 flex flex-col justify-between">
          {[0, 1, 2, 3].map((line) => <div key={line} className="border-t border-dashed border-border/70" />)}
        </div>
        <div className="relative flex h-full items-end gap-1">
          {series.map((point) => (
            <div
              key={point.day}
              className="min-h-px flex-1 rounded-t-sm bg-primary/60 transition-colors hover:bg-primary"
              style={{ height: `${(point.count / max) * 100}%` }}
              title={`${dayLabel(point.day)}: ${point.count}`}
            />
          ))}
        </div>
      </div>
      <div className="mt-2 flex justify-between font-mono text-[10px] text-subtle" aria-hidden="true">
        <span>{first ? dayLabel(first).slice(0, 5) : ''}</span>
        <span>{`máx. ${max}`}</span>
        <span>{last ? dayLabel(last).slice(0, 5) : ''}</span>
      </div>
      <table className="sr-only">
        <caption>{`${title} (unidade: ${unit})`}</caption>
        <thead>
          <tr><th scope="col">Data</th><th scope="col">Quantidade</th></tr>
        </thead>
        <tbody>
          {series.map((point) => (
            <tr key={point.day}>
              <th scope="row">{dayLabel(point.day)}</th>
              <td>{point.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

const activityColumns: Column<AuditEntry>[] = [
  {
    key: 'at',
    header: 'Quando',
    className: 'w-44 whitespace-nowrap font-mono text-xs text-muted',
    cell: (entry) => formatWhen(entry.at),
  },
  {
    key: 'operator',
    header: 'Operador',
    cell: (entry) => (
      <span className="flex min-w-0 flex-col">
        <span className="truncate">{entry.operatorEmail ?? entry.operatorId}</span>
        <span className="truncate text-[11px] text-subtle">{entry.roles.map((role) => roleLabels[role] ?? role).join(', ')}</span>
      </span>
    ),
  },
  { key: 'action', header: 'Ação', cell: (entry) => actionName(entry.action) },
  {
    key: 'target', header: 'Alvo', hideBelow: 'lg', className: 'max-w-56 truncate font-mono text-xs text-muted', cell: (entry) => entry.target,
  },
  {
    key: 'result',
    header: 'Resultado',
    cell: (entry) => (
      <StatusBadge tone={entry.result === 'allowed' ? 'success' : 'danger'}>
        {entry.result === 'allowed' ? 'Permitido' : 'Recusado'}
      </StatusBadge>
    ),
  },
];

/**
 * The aggregate home dashboard (003/FR-021, AC-021.1): numbers and day series only, with no
 * customer name, e-mail, or health datum, and the latest changes of the audit trail.
 */
export function DashboardPage() {
  const { session } = useOfficeSession();
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [activity, setActivity] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      // The feed shows changes and refusals only: every screen audits its own read, and the
      // reads would hide what changed (audit of 2026-12-11, finding 7).
      const [numbers, recent] = await Promise.all([
        api.adminDashboard(session.token),
        api.adminAudit(session.token, { page: 1, pageSize: 10, changesOnly: true }),
      ]);
      setDashboard(numbers);
      setActivity(recent.entries);
      setError(null);
    } catch (failure) {
      const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
      setError(code === 'session_ended' ? 'Sua sessão terminou. Entre de novo.' : 'Não foi possível carregar o painel. Tente de novo.');
    }
  }, [session]);

  useEffect(() => { void load(); }, [load]);

  const count = (value: number | undefined) => (value === undefined ? '—' : value.toLocaleString('pt-BR'));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Painel"
        description={dashboard ? `Números agregados, sem dado de cliente · ${count(dashboard.accounts)} contas no total` : 'Carregando…'}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 2xl:grid-cols-7">
        <StatCard label="Contas" value={count(dashboard?.accounts)} icon={<Users />} />
        <StatCard label="Ativas em 30 dias" value={count(dashboard?.activeAccounts)} icon={<Activity />} tone="success" />
        <StatCard label="Grupos" value={count(dashboard?.groups)} icon={<UserPlus />} />
        <StatCard label="Itens registrados" value={count(dashboard?.items)} icon={<Package />} tone="accent" />
        <StatCard label="Protocolos ativos" value={count(dashboard?.activeProtocols)} icon={<ScrollText />} tone="accent" />
        <StatCard label="Produtos publicados" value={count(dashboard?.publishedProducts)} icon={<BookCheck />} tone="success" />
        <div data-testid="dashboard-failed-runs-card">
          <StatCard
            label="Falhas de rotinas (7 dias)"
            value={count(dashboard?.failedRuns)}
            icon={<TriangleAlert />}
            tone={dashboard && dashboard.failedRuns > 0 ? 'danger' : 'success'}
          />
        </div>
      </div>
      {dashboard ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <DayChart title="Cadastros por dia" unit="contagem de contas criadas" series={dashboard.signUpsPerDay} />
          <DayChart title="Doses confirmadas por dia" unit="contagem de doses tomadas" series={dashboard.confirmedDosesPerDay} />
        </div>
      ) : null}
      <section aria-labelledby="atividade-recente" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="atividade-recente" className="text-sm font-semibold">Atividade recente</h2>
            <p className="text-xs text-muted">Alterações e recusas mais recentes da auditoria; as leituras ficam de fora.</p>
          </div>
          <Link to="/auditoria" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Ver auditoria</Link>
        </div>
        <DataTable
          caption="Atividade recente"
          columns={activityColumns}
          rows={activity ?? []}
          rowKey={(entry) => entry.id}
          pageSize={10}
          testId="recent-activity"
          empty={{ icon: <ScrollText />, title: activity ? 'Nenhuma alteração ainda.' : 'Carregando…' }}
        />
      </section>
    </div>
  );
}
