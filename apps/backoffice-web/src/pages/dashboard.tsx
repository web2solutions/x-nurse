import {
  useCallback, useEffect, useState, type ReactNode,
} from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle, Package, UserPlus, Users, XCircle,
} from 'lucide-react';
import {
  Badge, Card, CardContent, CardHeader, CardTitle, PageHeader, StatCard, TBody, TD, TH, THead, TR,
  Table, buttonVariants,
} from '@x-nurse/ui';
import {
  ApiFailure, type AdminDashboard, type AuditEntry, type AuditPage,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

/** A not-yet-delivered block says so instead of showing a live affordance that does nothing. */
function SoonNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-border bg-surface px-3 py-2 text-xs text-muted">{children}</p>
  );
}

function chartLabel(series: { day: string; count: number }[]): string {
  const first = series[0]?.day ?? '';
  const last = series[series.length - 1]?.day ?? '';
  return `${first.slice(8, 10)}/${first.slice(5, 7)}–${last.slice(8, 10)}/${last.slice(5, 7)}`;
}

function dayLabel(day: string): string {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}

function DayChart({
  title, unit, series,
}: { title: string; unit: string; series: { day: string; count: number }[] }) {
  const max = Math.max(1, ...series.map((point) => point.count));
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent>
        {/* The bars expose each count only in a hover title, so the visual chart is decorative
            (aria-hidden) and never enters the accessibility tree; the visually hidden table
            below is the readable alternative with the measure, its unit, and every real
            count, zeros included (009/FR-009, AC-009.1). */}
        <div className="flex h-48 items-end gap-1.5" aria-hidden="true">
          {series.map((point) => (
            <div
              key={point.day}
              className="flex-1 rounded-t bg-primary/70 transition-colors hover:bg-primary"
              style={{ height: `${(point.count / max) * 100}%` }}
              title={`${point.day}: ${point.count}`}
            />
          ))}
        </div>
        <div className="mt-2 flex justify-between font-mono text-[10px] text-subtle">
          <span>{chartLabel(series).split('–')[0]}</span>
          <span>{chartLabel(series).split('–')[1]}</span>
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
      </CardContent>
    </Card>
  );
}

const actionNames: Record<string, string> = {
  operator_sign_in: 'Entrou no backoffice',
  operator_sign_out: 'Saiu do backoffice',
  operator_second_factor_enrolled: 'Ativou o segundo fator',
  'catalog:read': 'Leu o catálogo',
  'catalog:write': 'Alterou o catálogo',
  'audit:read-all': 'Consultou a auditoria',
  'audit:read-own': 'Consultou a própria auditoria',
  'accounts:read': 'Consultou as contas',
  'dashboard:read': 'Abriu o painel',
};

/**
 * The aggregate home dashboard (003/FR-021, AC-021.1): numbers and day series only — no
 * customer name, e-mail, or health datum. Scheduled-work health stays a declared gap until
 * the jobs of 003/T-116 exist.
 */
export function DashboardPage() {
  const { session } = useOfficeSession();
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [activity, setActivity] = useState<AuditPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      // The feed is the real trail of this session: every screen audits its own read, and
      // same-second events tie on a random id, so a small page can lose this session's
      // accounts:read row. The audit page size (25) holds the session window (003/FR-021).
      const [numbers, recent] = await Promise.all([
        api.adminDashboard(session.token),
        api.adminAudit(session.token, { page: 1, pageSize: 25 }),
      ]);
      setDashboard(numbers);
      setActivity(recent);
      setError(null);
    } catch (failure) {
      const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
      setError(code === 'session_ended' ? 'Sua sessão terminou. Entre de novo.' : 'Não foi possível carregar o painel. Tente de novo.');
    }
  }, [session]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <PageHeader title="Painel" description={dashboard ? `Últimos 14 dias · ${dashboard.accounts} contas no total` : 'Carregando…'} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Contas" value={dashboard ? String(dashboard.accounts) : '—'} icon={<Users />} />
        <StatCard label="Grupos" value={dashboard ? String(dashboard.groups) : '—'} icon={<UserPlus />} tone="success" />
        <StatCard label="Ativas nos últimos 30 dias" value={dashboard ? String(dashboard.activeAccounts) : '—'} icon={<Users />} />
        <StatCard label="Itens registrados" value={dashboard ? String(dashboard.items) : '—'} icon={<Package />} tone="accent" />
        <StatCard label="Protocolos ativos" value={dashboard ? String(dashboard.activeProtocols) : '—'} icon={<Package />} />
        <StatCard
          label="Exclusões pendentes"
          value="—"
          hint="O agendamento de exclusão chega em 003/T-111"
          icon={<AlertTriangle />}
          tone="danger"
        />
      </div>
      {dashboard ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <DayChart title="Cadastros por dia" unit="contagem de contas criadas" series={dashboard.signUpsPerDay} />
          <DayChart title="Doses confirmadas por dia" unit="contagem de doses tomadas" series={dashboard.confirmedDosesPerDay} />
        </div>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle>Atividade recente</CardTitle><Link to="/auditoria" className={buttonVariants({ variant: 'link', size: 'sm' })}>Ver auditoria</Link></CardHeader>
          <Table>
            <THead><TR><TH>Quando</TH><TH>Operador</TH><TH>Ação</TH><TH>Alvo</TH></TR></THead>
            <TBody>
              {(activity?.entries ?? []).map((entry: AuditEntry) => (
                <TR key={entry.id}>
                  <TD className="font-mono text-xs text-muted">{new Date(entry.at).toLocaleString('pt-BR')}</TD>
                  <TD>{entry.operatorEmail ?? entry.operatorId} <Badge variant="secondary">{entry.roles.join(', ')}</Badge></TD>
                  <TD>{actionNames[entry.action] ?? entry.action}</TD>
                  <TD className="text-muted">{entry.target}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
        <Card>
          <CardHeader><CardTitle>Trabalhos agendados</CardTitle></CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            <div className="flex items-center gap-2">
              <XCircle className="size-4 text-subtle" aria-hidden />
              <span className="flex-1 text-muted">Sem monitoramento nesta versão</span>
            </div>
            <SoonNote>
              O estado dos trabalhos agendados (agenda de doses, validade, câmbio, push) chega com
              o jobs em 003/T-116 — nada aqui é simulado.
            </SoonNote>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
