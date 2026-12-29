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
import { useLanguage, type OfficeLanguage } from '../language';
import { useOfficeSession } from '../session';
import { DeskSkeleton } from '../load-state';

type Tone = 'success' | 'warning' | 'neutral' | 'danger' | 'info';
type Translate = (pt: string, en: string) => string;

function runStates(t: Translate): Record<ScheduledRunView['status'], [Tone, string]> {
  return {
    running: ['info', t('Em execução', 'Running')],
    succeeded: ['success', t('Concluída', 'Succeeded')],
    partial: ['warning', t('Parcial', 'Partial')],
    failed: ['danger', t('Falhou', 'Failed')],
  };
}

/** The names of the scheduled jobs, in the interface language; a job without one shows its id. */
function jobName(job: string, t: Translate): string {
  const names: Record<string, [string, string]> = {
    'training-drafts': ['Limpeza de rascunhos de treino (24 h)', 'Training draft cleanup (24 h)'],
    'exchange-rate': ['Câmbio USD-BRL (PTAX, hora)', 'USD-BRL rate (PTAX, hourly)'],
  };
  const known = names[job];
  return known ? t(known[0], known[1]) : job;
}

function when(value: string, language: OfficeLanguage): string {
  return new Date(value).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** How long a run took, in seconds or minutes. */
export function duration(run: ScheduledRunView, t: Translate = (pt) => pt): string {
  if (run.finishedAt === null) {
    return t('Em andamento', 'In progress');
  }
  const ms = new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime();
  return ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 60_000)} min`;
}

/** The message for a refused operations call, in the interface language. */
export function operationsFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    validation_failed: t('Informe uma cotação maior que zero e um motivo de 10 a 500 caracteres.', 'Enter a rate above zero and a reason of 10 to 500 characters.'),
    role_denied: t('Só o super admin acessa rotinas e câmbio.', 'Only the super admin reaches scheduled work and exchange rates.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    not_found: t('Rotina desconhecida. Atualize a página.', 'Unknown job. Refresh the page.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

/**
 * Scheduled work (003/FR-019, AC-019.1): each job with its last run, duration, items, and
 * failures, the recent runs, and a re-run that records a new run with its result.
 */
export function JobsPage() {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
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
      setMessage(operationsFailure(failure, t));
    }
  }, [session, t]);

  useEffect(() => { void load(); }, [load]);

  const rerun = async () => {
    if (!session || asking === null) {
      return;
    }
    setBusy(true);
    try {
      const result = await api.adminRerunJob(session.token, asking);
      setJobs(result.jobs);
      const [, label] = runStates(t)[result.run.status];
      setMessage(t(`Nova execução: ${label.toLowerCase()}, ${result.run.affected} itens.`, `New run: ${label.toLowerCase()}, ${result.run.affected} items.`));
    } catch (failure) {
      setMessage(operationsFailure(failure, t));
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  const columns: Column<ScheduledRunView>[] = [
    { key: 'started', header: t('Início', 'Started'), cell: (run) => when(run.startedAt, language) },
    {
      key: 'status',
      header: t('Situação', 'State'),
      cell: (run) => {
        const [tone, label] = runStates(t)[run.status];
        return <StatusBadge tone={tone}>{label}</StatusBadge>;
      },
    },
    {
      key: 'duration', header: t('Duração', 'Duration'), align: 'end', cell: (run) => duration(run, t),
    },
    {
      key: 'affected', header: t('Itens', 'Items'), align: 'end', cell: (run) => <span className="tabular-nums">{run.affected}</span>,
    },
    {
      key: 'failures', header: t('Falhas', 'Failures'), align: 'end', cell: (run) => <span className="tabular-nums">{run.failures}</span>,
    },
    {
      key: 'by',
      header: t('Origem', 'Origin'),
      cell: (run) => <span className="text-muted">{run.triggeredByEmail ?? t('Agendada', 'Scheduled')}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title={t('Rotinas', 'Scheduled work')} description={t('Trabalho agendado, com a última execução e as falhas.', 'Scheduled work, with the last run and its failures.')} />
      {message ? <p role="status" data-testid="jobs-message" className="rounded-lg border border-border bg-card p-3 text-sm">{message}</p> : null}
      {jobs === null ? <DeskSkeleton label={t('Carregando rotinas', 'Loading scheduled work')} /> : null}
      {jobs?.map((job) => (
        <Panel
          key={job.job}
          title={jobName(job.job, t)}
          description={job.last
            ? t(`Última execução ${when(job.last.startedAt, language)} · ${runStates(t)[job.last.status][1]}`, `Last run ${when(job.last.startedAt, language)} · ${runStates(t)[job.last.status][1]}`)
            : t('Nunca executada.', 'Never ran.')}
          actions={(
            <Button
              size="sm"
              variant="secondary"
              aria-label={t(
                `Executar agora ${jobName(job.job, t)}`,
                `Run now ${jobName(job.job, t)}`,
              )}
              onClick={() => setAsking(job.job)}
            >
              {t('Executar agora', 'Run now')}
            </Button>
          )}
          testId={`job-${job.job}`}
        >
          {job.last?.error ? <p className="mb-3 text-sm text-danger">{t(`Erro: ${job.last.error}`, `Error: ${job.last.error}`)}</p> : null}
          <DataTable
            caption={t(`Execuções recentes de ${jobName(job.job, t)}`, `Recent runs of ${jobName(job.job, t)}`)}
            columns={columns}
            rows={job.recent}
            rowKey={(run) => run.id}
            rowTestId={(run) => `run-${run.id}`}
            empty={{ icon: <CalendarClock />, title: t('Nenhuma execução', 'No run'), description: t('A primeira execução aparece aqui.', 'The first run appears here.') }}
          />
        </Panel>
      ))}
      <ConfirmDialog
        open={asking !== null}
        onCancel={() => setAsking(null)}
        onConfirm={() => { void rerun(); }}
        title={t('Executar a rotina agora?', 'Run this job now?')}
        description={asking ? t(`${jobName(asking, t)} roda fora do horário e fica registrada com seu nome.`, `${jobName(asking, t)} runs off schedule and is recorded under your name.`) : ''}
        confirmLabel={t('Executar', 'Run')}
        busy={busy}
      />
    </div>
  );
}

const rateText = (rate: ExchangeRateView, language: OfficeLanguage) => rate.rate.toLocaleString(language === 'en' ? 'en-US' : 'pt-BR', {
  minimumFractionDigits: 4, maximumFractionDigits: 6,
});

/**
 * The exchange rate (003/FR-020): the rate in use, the last 48 hours, and a manual rate with a
 * reason for when the automatic source fails. A manual rate wins over the automatic rate of
 * the same hour.
 */
export function RatesPage() {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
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
      setMessage(operationsFailure(failure, t));
    }
  }, [session, t]);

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
      setMessage(t('Cotação manual registrada para a hora atual.', 'Manual rate recorded for the current hour.'));
    } catch (failure) {
      setMessage(operationsFailure(failure, t));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  const columns: Column<ExchangeRateView>[] = [
    { key: 'hour', header: t('Hora', 'Hour'), cell: (row) => when(row.effectiveHour, language) },
    {
      key: 'source',
      header: t('Origem', 'Source'),
      cell: (row) => (row.source === 'manual'
        ? <StatusBadge tone="warning">{t('Manual', 'Manual')}</StatusBadge>
        : <StatusBadge tone="neutral">{t('Automática', 'Automatic')}</StatusBadge>),
    },
    {
      key: 'rate', header: 'USD → BRL', align: 'end', cell: (row) => <span className="tabular-nums">{rateText(row, language)}</span>,
    },
    {
      key: 'reason', header: t('Motivo', 'Reason'), cell: (row) => <span className="text-muted">{row.reason ?? t('Sem motivo gravado', 'No stored reason')}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title={t('Câmbio', 'Exchange rate')} description={t('Cotação do dólar usada nos preços, com o histórico das últimas 48 horas.', 'The dollar rate used in prices, with the last 48 hours of history.')} />
      {message ? <p role="status" data-testid="rates-message" className="rounded-lg border border-border bg-card p-3 text-sm">{message}</p> : null}
      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Panel title={t('Cotação em uso', 'Rate in use')} testId="rate-current">
          {rates?.current ? (
            <div className="space-y-1">
              <p className="font-display text-3xl tabular-nums">{`R$ ${rateText(rates.current, language)}`}</p>
              <p className="text-sm text-muted">
                {`${rates.current.source === 'manual' ? t('Manual', 'Manual') : t('Automática', 'Automatic')} · ${t('hora', 'hour')} ${when(rates.current.effectiveHour, language)}`}
              </p>
              {rates.current.reason ? <p className="text-sm text-muted">{t(`Motivo: ${rates.current.reason}`, `Reason: ${rates.current.reason}`)}</p> : null}
            </div>
          ) : null}
          {rates === null ? <DeskSkeleton label={t('Carregando câmbio', 'Loading the exchange rate')} /> : null}
          {rates && !rates.current ? <p className="text-sm text-muted">{t('Nenhuma cotação registrada.', 'No rate recorded.')}</p> : null}
        </Panel>
        <Panel title={t('Registrar cotação manual', 'Record a manual rate')} description={t('Use quando a fonte automática falhar. Vale para a hora atual.', 'Use it when the automatic source fails. It holds for the current hour.')}>
          <form onSubmit={ask} className="space-y-3">
            <Field label={t('Cotação (1 USD em BRL)', 'Rate (1 USD in BRL)')}>
              {(id) => <Input id={id} inputMode="decimal" value={rate} onChange={(event) => setRate(event.target.value)} />}
            </Field>
            <Field label={t('Motivo', 'Reason')} hint={t('De 10 a 500 caracteres. Fica no histórico e na auditoria.', '10 to 500 characters. Kept in the history and the audit.')}>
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
              <Button type="submit" disabled={!ready || busy}>{t('Registrar cotação', 'Record rate')}</Button>
            </div>
          </form>
        </Panel>
      </div>
      <DataTable
        caption={t('Histórico de cotações', 'Rate history')}
        columns={columns}
        rows={rates?.history ?? []}
        rowKey={(row) => `${row.effectiveHour}-${row.source}`}
        testId="rates-history"
        empty={{ icon: <Coins />, title: t('Sem histórico', 'No history'), description: t('As cotações das últimas 48 horas aparecem aqui.', 'The rates of the last 48 hours appear here.') }}
      />
      <ConfirmDialog
        open={confirming}
        onCancel={() => setConfirming(false)}
        onConfirm={() => { void save(); }}
        title={t('Registrar cotação manual?', 'Record a manual rate?')}
        description={t(`1 USD = R$ ${rate} passa a valer na hora atual, no lugar da automática.`, `1 USD = R$ ${rate} takes effect for the current hour, replacing the automatic one.`)}
        confirmLabel={t('Registrar', 'Record')}
        busy={busy}
      />
    </div>
  );
}
