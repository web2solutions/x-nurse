import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { CalendarClock, Coins } from 'lucide-react';
import {
  Button, ConfirmDialog, DataTable, Field, Input, PageHeader, Panel, StatusBadge, Textarea,
  type Column,
} from '@x-nurse/ui';
import {
  ApiFailure, type ExchangeRateView, type ExchangeRatesView, type JobStatusView,
  type ScheduledRunView,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

type Tone = 'success' | 'warning' | 'neutral' | 'danger' | 'info';
const runStates: Record<ScheduledRunView['status'], [Tone, string]> = {
  running: ['info', 'Em execução'],
  succeeded: ['success', 'Concluída'],
  partial: ['warning', 'Parcial'],
  failed: ['danger', 'Falhou'],
};

/** Portuguese names of the scheduled jobs; a job without one shows its id. */
const jobNames: Record<string, string> = {
  'training-drafts': 'Limpeza de rascunhos de treino (24 h)',
};

const when = (value: string | null) => (value === null ? '—'
  : new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }));

/** How long a run took, in seconds or minutes. */
export function duration(run: ScheduledRunView): string {
  if (run.finishedAt === null) {
    return '—';
  }
  const ms = new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime();
  return ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 60_000)} min`;
}

/** The Portuguese message for a refused operations call. */
export function operationsFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    validation_failed: 'Informe uma cotação maior que zero e um motivo de 10 a 500 caracteres.',
    role_denied: 'Só o super admin acessa rotinas e câmbio.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    not_found: 'Rotina desconhecida. Atualize a página.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

/**
 * Scheduled work (003/FR-019, AC-019.1): each job with its last run, duration, items, and
 * failures, the recent runs, and a re-run that records a new run with its result.
 */
export function JobsPage() {
  const { session } = useOfficeSession();
  const [jobs, setJobs] = useState<JobStatusView[] | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      setJobs(await api.adminJobs(session.token));
    } catch (failure) {
      setJobs([]);
      setMessage(operationsFailure(failure));
    }
  }, [session]);

  useEffect(() => { void load(); }, [load]);

  const rerun = async () => {
    if (!session || asking === null) {
      return;
    }
    setBusy(true);
    try {
      const result = await api.adminRerunJob(session.token, asking);
      setJobs(result.jobs);
      const [, label] = runStates[result.run.status];
      setMessage(`Nova execução: ${label.toLowerCase()}, ${result.run.affected} itens.`);
    } catch (failure) {
      setMessage(operationsFailure(failure));
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  const columns: Column<ScheduledRunView>[] = [
    { key: 'started', header: 'Início', cell: (run) => when(run.startedAt) },
    {
      key: 'status',
      header: 'Situação',
      cell: (run) => {
        const [tone, label] = runStates[run.status];
        return <StatusBadge tone={tone}>{label}</StatusBadge>;
      },
    },
    {
      key: 'duration', header: 'Duração', align: 'end', cell: duration,
    },
    {
      key: 'affected', header: 'Itens', align: 'end', cell: (run) => <span className="tabular-nums">{run.affected}</span>,
    },
    {
      key: 'failures', header: 'Falhas', align: 'end', cell: (run) => <span className="tabular-nums">{run.failures}</span>,
    },
    {
      key: 'by',
      header: 'Origem',
      hideBelow: 'md',
      cell: (run) => <span className="text-muted">{run.triggeredByEmail ?? 'Agendada'}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Rotinas" description="Trabalho agendado, com a última execução e as falhas." />
      {message ? <p role="status" data-testid="jobs-message" className="rounded-lg border border-border bg-card p-3 text-sm">{message}</p> : null}
      {jobs === null ? <p className="text-sm text-muted">Carregando…</p> : null}
      {jobs?.map((job) => (
        <Panel
          key={job.job}
          title={jobNames[job.job] ?? job.job}
          description={job.last
            ? `Última execução ${when(job.last.startedAt)} · ${runStates[job.last.status][1]}`
            : 'Nunca executada.'}
          actions={<Button size="sm" variant="secondary" onClick={() => setAsking(job.job)}>Executar agora</Button>}
          testId={`job-${job.job}`}
        >
          {job.last?.error ? <p className="mb-3 text-sm text-danger">{`Erro: ${job.last.error}`}</p> : null}
          <DataTable
            caption={`Execuções recentes de ${jobNames[job.job] ?? job.job}`}
            columns={columns}
            rows={job.recent}
            rowKey={(run) => run.id}
            rowTestId={(run) => `run-${run.id}`}
            empty={{ icon: <CalendarClock />, title: 'Nenhuma execução', description: 'A primeira execução aparece aqui.' }}
          />
        </Panel>
      ))}
      <ConfirmDialog
        open={asking !== null}
        onCancel={() => setAsking(null)}
        onConfirm={() => { void rerun(); }}
        title="Executar a rotina agora?"
        description={asking ? `${jobNames[asking] ?? asking} roda fora do horário e fica registrada com seu nome.` : ''}
        confirmLabel="Executar"
        busy={busy}
      />
    </div>
  );
}

const rateText = (rate: ExchangeRateView) => rate.rate.toLocaleString('pt-BR', {
  minimumFractionDigits: 4, maximumFractionDigits: 6,
});

/**
 * The exchange rate (003/FR-020): the rate in use, the last 48 hours, and a manual rate with a
 * reason for when the automatic source fails. A manual rate wins over the automatic rate of
 * the same hour.
 */
export function RatesPage() {
  const { session } = useOfficeSession();
  const [rates, setRates] = useState<ExchangeRatesView | null>(null);
  const [rate, setRate] = useState('');
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      setRates(await api.adminRates(session.token));
    } catch (failure) {
      setRates({ current: null, history: [] });
      setMessage(operationsFailure(failure));
    }
  }, [session]);

  useEffect(() => { void load(); }, [load]);

  const value = Number(rate.replace(',', '.'));
  const ready = Number.isFinite(value) && value > 0 && value < 1000 && reason.trim().length >= 10;

  const ask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (ready) {
      setConfirming(true);
    }
  };

  const save = async () => {
    if (!session) {
      return;
    }
    setBusy(true);
    try {
      setRates(await api.adminSetManualRate(session.token, { rate: value, reason: reason.trim() }));
      setRate('');
      setReason('');
      setMessage('Cotação manual registrada para a hora atual.');
    } catch (failure) {
      setMessage(operationsFailure(failure));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  const columns: Column<ExchangeRateView>[] = [
    { key: 'hour', header: 'Hora', cell: (row) => when(row.effectiveHour) },
    {
      key: 'source',
      header: 'Origem',
      cell: (row) => (row.source === 'manual'
        ? <StatusBadge tone="warning">Manual</StatusBadge>
        : <StatusBadge tone="neutral">Automática</StatusBadge>),
    },
    {
      key: 'rate', header: 'USD → BRL', align: 'end', cell: (row) => <span className="tabular-nums">{rateText(row)}</span>,
    },
    {
      key: 'reason', header: 'Motivo', hideBelow: 'md', cell: (row) => <span className="text-muted">{row.reason ?? '—'}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Câmbio" description="Cotação do dólar usada nos preços, com o histórico das últimas 48 horas." />
      {message ? <p role="status" data-testid="rates-message" className="rounded-lg border border-border bg-card p-3 text-sm">{message}</p> : null}
      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Panel title="Cotação em uso" testId="rate-current">
          {rates?.current ? (
            <div className="space-y-1">
              <p className="font-display text-3xl tabular-nums">{`R$ ${rateText(rates.current)}`}</p>
              <p className="text-sm text-muted">
                {`${rates.current.source === 'manual' ? 'Manual' : 'Automática'} · hora ${when(rates.current.effectiveHour)}`}
              </p>
              {rates.current.reason ? <p className="text-sm text-muted">{`Motivo: ${rates.current.reason}`}</p> : null}
            </div>
          ) : <p className="text-sm text-muted">{rates === null ? 'Carregando…' : 'Nenhuma cotação registrada.'}</p>}
        </Panel>
        <Panel title="Registrar cotação manual" description="Use quando a fonte automática falhar. Vale para a hora atual.">
          <form onSubmit={ask} className="space-y-3">
            <Field label="Cotação (1 USD em BRL)">
              {(id) => <Input id={id} inputMode="decimal" value={rate} onChange={(event) => setRate(event.target.value)} />}
            </Field>
            <Field label="Motivo" hint="De 10 a 500 caracteres. Fica no histórico e na auditoria.">
              {(id) => (
                <Textarea
                  id={id}
                  rows={2}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              )}
            </Field>
            <div className="flex justify-end">
              <Button type="submit" disabled={!ready || busy}>Registrar cotação</Button>
            </div>
          </form>
        </Panel>
      </div>
      <DataTable
        caption="Histórico de cotações"
        columns={columns}
        rows={rates?.history ?? []}
        rowKey={(row) => `${row.effectiveHour}-${row.source}`}
        testId="rates-history"
        empty={{ icon: <Coins />, title: 'Sem histórico', description: 'As cotações das últimas 48 horas aparecem aqui.' }}
      />
      <ConfirmDialog
        open={confirming}
        onCancel={() => setConfirming(false)}
        onConfirm={() => { void save(); }}
        title="Registrar cotação manual?"
        description={`1 USD = R$ ${rate} passa a valer na hora atual, no lugar da automática.`}
        confirmLabel="Registrar"
        busy={busy}
      />
    </div>
  );
}
