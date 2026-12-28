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
import { roleLabels, roleLabelsEn } from '../areas';
import { useLanguage, type OfficeLanguage } from '../language';
import { actionName, formatWhen } from './audit-names';
import { DeskSkeleton } from '../load-state';

function dayLabel(day: string): string {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}

function DayChart({
  title, unit, series,
}: { title: string; unit: string; series: { day: string; count: number }[] }) {
  const { t } = useLanguage();
  const max = Math.max(1, ...series.map((point) => point.count));
  const total = series.reduce((sum, point) => sum + point.count, 0);
  const first = series[0]?.day ?? '';
  const last = series[series.length - 1]?.day ?? '';
  return (
    <Panel title={title} description={t(`${total} nos últimos ${series.length} dias`, `${total} in the last ${series.length} days`)}>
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
        <span>{t(`máx. ${max}`, `max ${max}`)}</span>
        <span>{last ? dayLabel(last).slice(0, 5) : ''}</span>
      </div>
      <div className="sr-only">
        <table>
          <caption>{t(`${title} (unidade: ${unit})`, `${title} (unit: ${unit})`)}</caption>
          <thead>
            <tr><th scope="col">{t('Data', 'Date')}</th><th scope="col">{t('Quantidade', 'Count')}</th></tr>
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
      </div>
    </Panel>
  );
}

const activityColumns = (
  t: (pt: string, en: string) => string,
  labels: Record<string, string>,
  language: OfficeLanguage,
): Column<AuditEntry>[] => [
  {
    key: 'at',
    header: t('Quando', 'When'),
    className: 'w-44 whitespace-nowrap font-mono text-xs text-muted',
    cell: (entry) => formatWhen(entry.at, language),
  },
  {
    key: 'operator',
    header: t('Operador', 'Operator'),
    cell: (entry) => (
      <span className="flex min-w-0 flex-col">
        <span>{entry.operatorEmail ?? entry.operatorId}</span>
        <span className="text-[11px] text-subtle">{entry.roles.map((role) => labels[role] ?? role).join(', ')}</span>
      </span>
    ),
  },
  { key: 'action', header: t('Ação', 'Action'), cell: (entry) => actionName(entry.action, language) },
  {
    key: 'target', header: t('Alvo', 'Target'), className: 'font-mono text-xs text-muted', cell: (entry) => entry.target,
  },
  {
    key: 'result',
    header: t('Resultado', 'Result'),
    cell: (entry) => (
      <StatusBadge tone={entry.result === 'allowed' ? 'success' : 'danger'}>
        {entry.result === 'allowed' ? t('Permitido', 'Allowed') : t('Recusado', 'Refused')}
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
  const { language, t } = useLanguage();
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
      setError(code === 'session_ended'
        ? t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.')
        : t('Não foi possível carregar o painel. Tente de novo.', 'The dashboard did not load. Try again.'));
    }
  }, [session, t]);

  useEffect(() => { void load(); }, [load]);

  const count = (value: number | undefined) => (value === undefined ? t('Ainda sem leitura', 'Not read yet') : value.toLocaleString(language === 'en' ? 'en-US' : 'pt-BR'));

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('Painel', 'Dashboard')}
        description={dashboard
          ? t(
            `Números agregados, sem dado de cliente · ${count(dashboard.accounts)} contas no total`,
            `Aggregate numbers, no customer data · ${count(dashboard.accounts)} accounts in total`,
          )
          : t('Carregando o painel', 'Loading the dashboard')}
      />
      {dashboard || error ? null : <DeskSkeleton label={t('Carregando o painel', 'Loading the dashboard')} />}
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3 [overflow-wrap:anywhere]">
        <StatCard label={t('Contas', 'Accounts')} value={count(dashboard?.accounts)} icon={<Users />} />
        <StatCard label={t('Ativas em 30 dias', 'Active in 30 days')} value={count(dashboard?.activeAccounts)} icon={<Activity />} tone="success" />
        <StatCard label={t('Grupos', 'Groups')} value={count(dashboard?.groups)} icon={<UserPlus />} />
        <StatCard label={t('Itens registrados', 'Items recorded')} value={count(dashboard?.items)} icon={<Package />} tone="accent" />
        <StatCard label={t('Protocolos ativos', 'Active protocols')} value={count(dashboard?.activeProtocols)} icon={<ScrollText />} tone="accent" />
        <StatCard label={t('Produtos publicados', 'Published products')} value={count(dashboard?.publishedProducts)} icon={<BookCheck />} tone="success" />
        <div data-testid="dashboard-failed-runs-card">
          <StatCard
            label={t('Falhas de rotinas (7 dias)', 'Job failures (7 days)')}
            value={count(dashboard?.failedRuns)}
            icon={<TriangleAlert />}
            tone={dashboard && dashboard.failedRuns > 0 ? 'danger' : 'success'}
          />
        </div>
      </div>
      {dashboard ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <DayChart
            title={t('Cadastros por dia', 'Sign-ups per day')}
            unit={t('contagem de contas criadas', 'accounts created')}
            series={dashboard.signUpsPerDay}
          />
          <DayChart
            title={t('Doses confirmadas por dia', 'Confirmed doses per day')}
            unit={t('contagem de doses tomadas', 'doses taken')}
            series={dashboard.confirmedDosesPerDay}
          />
        </div>
      ) : null}
      <section aria-labelledby="atividade-recente" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="atividade-recente" className="text-sm font-semibold">{t('Atividade recente', 'Recent activity')}</h2>
            <p className="text-xs text-muted">
              {t(
                'Alterações e recusas mais recentes da auditoria; as leituras ficam de fora.',
                'Latest changes and refusals from the audit trail; reads are left out.',
              )}
            </p>
          </div>
          <Link to="/auditoria" className={buttonVariants({ variant: 'outline', size: 'sm' })}>{t('Ver auditoria', 'Open audit')}</Link>
        </div>
        {activity ? (
        <DataTable
          caption={t('Atividade recente', 'Recent activity')}
          columns={activityColumns(t, language === 'en' ? roleLabelsEn : roleLabels, language)}
          rows={activity}
          rowKey={(entry) => entry.id}
          pageSize={10}
          testId="recent-activity"
          empty={{ icon: <ScrollText />, title: t('Nenhuma alteração ainda.', 'No changes yet.') }}
        />
        ) : null}
      </section>
    </div>
  );
}
