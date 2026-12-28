import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { CircleCheck } from 'lucide-react';
import {
  Button, ConfirmDialog, DataTable, Field, Input, PageHeader, Panel, StatusBadge, type Column,
} from '@x-nurse/ui';
import { ApiFailure, type SitePagesAction, type SitePagesView } from '@x-nurse/contracts';
import { api } from '../api';
import { useLanguage } from '../language';
import { useOfficeSession } from '../session';

type Translate = (pt: string, en: string) => string;
type KeptPages = Extract<SitePagesView, { kept: true }>;
type Failure = KeptPages['failures'][number];

const runningMs = 2_000;
const idleMs = 15_000;

function failureText(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    validation_failed: t('Escolha um endereço da lista.', 'Choose an address of the list.'),
    not_found: t('Este endereço não tem página. Escolha um da lista.', 'This address has no page. Choose one of the list.'),
    running: t('Uma geração de todas as páginas já está em andamento. Aguarde o fim.', 'A run over all pages is already going. Wait for its end.'),
    pages_off: t('Aqui o site monta cada página na hora, então não há o que gerar.', 'Here the site makes each page on request, so there is nothing to generate.'),
    page_failed: t('A página não pôde ser gerada, e a anterior continua no ar. O motivo está nas falhas.', 'The page could not be made, and the former one is still public. The reason is among the failures.'),
    site_unavailable: t('O site não respondeu. As páginas no ar continuam. Tente de novo.', 'The site did not answer. The public pages stay. Try again.'),
    cache_unavailable: t('O cache não respondeu, e nada foi feito. Enquanto isso, as leituras vêm do banco. Tente de novo.', 'The cache did not answer, and nothing was done. Meanwhile, the reads come from the database. Try again.'),
    role_denied: t('Só o super admin e o editor de catálogo geram o site.', 'Only the super admin and the catalog editor generate the site.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

function Progress({ running, t }: { running: NonNullable<KeptPages['running']>; t: Translate }) {
  const total = Math.max(running.total, 1);
  return (
    <div className="space-y-2" data-testid="site-progress">
      <p className="text-sm">
        {t(`Gerando: ${running.done} de ${running.total} páginas`, `Making: ${running.done} of ${running.total} pages`)}
      </p>
      <progress
        className="h-2 w-full accent-primary"
        max={total}
        value={running.done}
        aria-label={t('Páginas geradas', 'Pages made')}
      />
    </div>
  );
}

/**
 * The public site as files (039/FR-003): what is public, the run in progress, the pages that
 * failed, and three acts by hand. A publication makes its own pages without this screen.
 */
export function SitePagesPage() {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const [view, setView] = useState<SitePagesView | null>(null);
  const [path, setPath] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const token = session?.token;

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setView(await api.adminSitePages(token));
    } catch (failure) {
      setMessage(failureText(failure, t));
    }
  }, [token, t]);

  const running = view?.kept ? view.running : null;
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { void load(); }, running ? runningMs : idleMs);
    return () => window.clearInterval(timer);
  }, [load, running !== null]);

  const act = async (action: SitePagesAction, done: string) => {
    if (!token) return;
    setBusy(true);
    try {
      await api.adminSitePagesAct(token, action);
      setMessage(done);
    } catch (failure) {
      setMessage(failureText(failure, t));
    } finally {
      setBusy(false);
      setAsking(false);
      await load();
    }
  };

  const makeOne = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const chosen = path.trim();
    if (chosen) void act({ scope: 'page', path: chosen }, t(`Página ${chosen} gerada.`, `Page ${chosen} made.`));
  };

  const when = (value: string) => new Date(value).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short', timeStyle: 'medium' });

  const columns: Column<Failure>[] = [
    { key: 'path', header: t('Endereço', 'Address'), cell: (row) => <span className="break-all">{row.path}</span> },
    { key: 'reason', header: t('Motivo', 'Reason'), cell: (row) => <span className="text-muted">{row.reason}</span> },
    {
      key: 'again',
      header: t('Ação', 'Action'),
      align: 'end',
      cell: (row) => (
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          aria-label={t(`Gerar de novo ${row.path}`, `Make ${row.path} again`)}
          onClick={() => { void act({ scope: 'page', path: row.path }, t(`Página ${row.path} gerada.`, `Page ${row.path} made.`)); }}
        >
          {t('Gerar de novo', 'Make again')}
        </Button>
      ),
    },
  ];

  const kept = view?.kept ? view : null;
  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Site', 'Site')}
        description={t('Cada publicação já gera as páginas que mudaram. Use esta tela para gerar de novo quando algo parecer antigo.', 'Each publication already makes the pages that changed. Use this screen to make them again when something looks old.')}
      />
      {message ? <p role="status" data-testid="site-message" className="rounded-lg border border-border bg-card p-3 text-sm">{message}</p> : null}
      {view === null && message === null ? <p className="text-sm text-muted">{t('Carregando…', 'Loading…')}</p> : null}
      {view && !view.kept ? (
        <p className="text-sm text-muted">{t('Aqui o site monta cada página na hora, sem arquivos prontos.', 'Here the site makes each page on request, without ready files.')}</p>
      ) : null}
      {kept ? (
        <Panel
          title={t('Páginas no ar', 'Public pages')}
          testId="site-state"
          actions={(
            <Button size="sm" disabled={busy || running !== null} onClick={() => setAsking(true)}>
              {t('Gerar tudo', 'Make all')}
            </Button>
          )}
        >
          <div className="space-y-3">
            <p className="flex flex-wrap items-center gap-3">
              <span className="font-display text-3xl tabular-nums" data-testid="site-count">{kept.pages}</span>
              {kept.failures.length > 0
                ? <StatusBadge tone="warning">{t(`${kept.failures.length} com falha`, `${kept.failures.length} failed`)}</StatusBadge>
                : <StatusBadge tone="success">{t('Em dia', 'Up to date')}</StatusBadge>}
            </p>
            {running ? <Progress running={running} t={t} /> : null}
            {kept.last && !running ? (
              <p className="text-sm text-muted" data-testid="site-last">
                {t(`Última geração: ${kept.last.pages} páginas em ${kept.last.seconds} s, ${when(kept.last.finishedAt)}.`, `Last run: ${kept.last.pages} pages in ${kept.last.seconds} s, ${when(kept.last.finishedAt)}.`)}
              </p>
            ) : null}
          </div>
        </Panel>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {kept ? (
          <Panel title={t('Gerar uma página', 'Make one page')} description={t('Comece a digitar o endereço e escolha na lista.', 'Begin to type the address and choose from the list.')}>
            <form onSubmit={makeOne} className="flex flex-wrap items-end gap-3">
              <div className="min-w-0 flex-1">
                <Field label={t('Endereço da página', 'Address of the page')}>
                  {(id) => (
                    <Input id={id} list="site-addresses" placeholder="/pt/peptides/bpc-157" value={path} onChange={(event) => setPath(event.target.value)} />
                  )}
                </Field>
                <datalist id="site-addresses">
                  {kept.addresses.map((address) => <option key={address} value={address} />)}
                </datalist>
              </div>
              <Button type="submit" variant="secondary" disabled={busy || path.trim() === ''}>{t('Gerar página', 'Make page')}</Button>
            </form>
          </Panel>
        ) : null}
        <Panel title={t('Cache das leituras', 'Cache of the reads')} description={t('As respostas públicas da API ficam guardadas por alguns minutos, e cada publicação limpa as suas.', 'The public answers of the API are kept for some minutes, and each publication clears its own.')}>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => { void act({ scope: 'cache' }, t('Cache limpo. As próximas leituras vêm do banco.', 'Cache cleared. The next reads come from the database.')); }}
          >
            {t('Limpar o cache', 'Clear the cache')}
          </Button>
        </Panel>
      </div>
      {kept ? (
        <DataTable
          caption={t('Páginas que não puderam ser geradas', 'Pages that could not be made')}
          columns={columns}
          rows={kept.failures}
          rowKey={(row) => row.path}
          testId="site-failures"
          empty={{ icon: <CircleCheck />, title: t('Nenhuma falha', 'No failure'), description: t('Uma página que falha continua com a versão anterior no ar e aparece aqui.', 'A page that fails keeps its former version public and appears here.') }}
        />
      ) : null}
      <ConfirmDialog
        open={asking}
        onCancel={() => setAsking(false)}
        onConfirm={() => { void act({ scope: 'all' }, t('Geração iniciada. O site continua no ar enquanto isso.', 'The run began. The site stays public meanwhile.')); }}
        title={t('Gerar todas as páginas?', 'Make every page?')}
        description={t('Leva alguns minutos e fica registrado com seu nome. O site continua no ar.', 'It takes some minutes and is recorded under your name. The site stays public.')}
        confirmLabel={t('Gerar tudo', 'Make all')}
        busy={busy}
      />
    </div>
  );
}
