import {
  useCallback, useEffect, useRef, useState,
} from 'react';
import {
  Download, Filter, ScrollText, X,
} from 'lucide-react';
import {
  Button, DataTable, DetailDrawer, Facts, FilterBar, FilterField, Input, PageHeader, Pager,
  StatusBadge, type Column,
} from '@x-nurse/ui';
import {
  type AuditEntry, type AuditFilterInput, type AuditPage as AuditResult,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useLanguage } from '../language';
import { useOfficeSession } from '../session';
import { DeskSkeleton } from '../load-state';
import { roleLabels, roleLabelsEn } from '../areas';
import { actionName, auditFailure, formatWhen } from './audit-names';

export { auditFailure } from './audit-names';

const pageSize = 25;

function values(record: Record<string, string> | null, empty: string) {
  if (!record) {
    return empty;
  }
  return (
    <ul className="space-y-0.5 font-mono text-xs">
      {Object.entries(record).map(([key, value]) => <li key={key}><span className="text-subtle">{key}:</span> {value}</li>)}
    </ul>
  );
}

/**
 * The audit trail (003/FR-018). A super admin reads every operator; any other role reads only its
 * own rows. "Só alterações" leaves the allowed reads out and is on by default, so the trail opens
 * on what changed and what was refused.
 */
export function AuditPage() {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const labels = language === 'en' ? roleLabelsEn : roleLabels;
  const isAdmin = session?.roles.includes('super admin') ?? false;
  const [operator, setOperator] = useState('');
  const [action, setAction] = useState('');
  const [target, setTarget] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [changesOnly, setChangesOnly] = useState(true);
  const [applied, setApplied] = useState<AuditFilterInput>({ changesOnly: true });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<AuditResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<AuditEntry | null>(null);
  const [exporting, setExporting] = useState(false);
  // A filter change fires a new request while the previous one may still be in flight; only the
  // latest answer may reach the table, or an unfiltered page overwrites the filtered one
  // (AC-018.1: only the filtered operator appears).
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    try {
      const answer = await api.adminAudit(session.token, { ...applied, page, pageSize });
      if (seq === requestSeq.current) {
        setResult(answer);
        setError(null);
      }
    } catch (failure) {
      if (seq === requestSeq.current) {
        setError(auditFailure(failure, t));
      }
    }
  }, [session, applied, page, t]);

  useEffect(() => { void load(); }, [load]);

  const filterOf = (changes: boolean): AuditFilterInput => ({
    ...(isAdmin && operator.trim() ? { operator: operator.trim() } : {}),
    ...(action.trim() ? { action: action.trim() } : {}),
    ...(target.trim() ? { target: target.trim() } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(changes ? { changesOnly: true } : {}),
  });

  const apply = () => {
    setPage(1);
    setApplied(filterOf(changesOnly));
  };

  const clear = () => {
    setOperator('');
    setAction('');
    setTarget('');
    setFrom('');
    setTo('');
    setChangesOnly(true);
    setPage(1);
    setApplied({ changesOnly: true });
  };

  const exportCsv = async () => {
    if (!session) {
      return;
    }
    setExporting(true);
    try {
      const csv = await api.adminAuditExport(session.token, applied);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${t('auditoria', 'audit')}-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (failure) {
      setError(auditFailure(failure, t));
    } finally {
      setExporting(false);
    }
  };

  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  const filtered = Object.keys(applied).some((key) => key !== 'changesOnly');

  const columns: Column<AuditEntry>[] = [
    {
      key: 'at', header: t('Quando', 'When'), className: 'w-44 whitespace-nowrap font-mono text-xs text-muted', cell: (entry) => formatWhen(entry.at, language),
    },
    {
      key: 'operator', header: t('Operador', 'Operator'), cell: (entry) => entry.operatorEmail ?? entry.operatorId,
    },
    {
      key: 'roles',
      header: t('Papel', 'Role'),
      cell: (entry) => <span className="text-xs text-muted">{entry.roles.map((role) => labels[role] ?? role).join(', ')}</span>,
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
          {entry.result === 'allowed' ? t('Permitido', 'Allowed') : t('Negado', 'Denied')}
        </StatusBadge>
      ),
    },
    {
      key: 'detail',
      header: '',
      align: 'end',
      cell: (entry) => (
        <Button
          variant="ghost"
          size="sm"
          aria-label={t(
            `Detalhes de ${actionName(entry.action, 'pt')} em ${formatWhen(entry.at, 'pt')}`,
            `Details of ${actionName(entry.action, 'en')} at ${formatWhen(entry.at, 'en')}`,
          )}
          onClick={() => setDetail(entry)}
        >
          {t('Detalhes', 'Details')}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Auditoria', 'Audit trail')}
        description={result
          ? t(
            `${result.total.toLocaleString('pt-BR')} registros neste filtro · ${isAdmin ? 'todos os operadores' : 'somente as suas ações'} · retenção de 5 anos`,
            `${result.total.toLocaleString('en-US')} records in this filter · ${isAdmin ? 'every operator' : 'only your own actions'} · 5-year retention`,
          )
          : t('Carregando a auditoria', 'Loading the audit trail')}
        actions={<Button variant="outline" onClick={() => { void exportCsv(); }} disabled={exporting}><Download /> {t('Exportar', 'Export')}</Button>}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {result || error ? null : <DeskSkeleton label={t('Carregando a auditoria', 'Loading the audit trail')} />}
      <FilterBar label={t('Filtros da auditoria', 'Audit filters')} onApply={apply}>
        <FilterField label={t('De', 'From')}>{(id) => <Input id={id} type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="h-9" />}</FilterField>
        <FilterField label={t('Até', 'To')}>{(id) => <Input id={id} type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="h-9" />}</FilterField>
        {isAdmin ? (
          <FilterField label={t('Operador', 'Operator')} grow>{(id) => <Input id={id} value={operator} onChange={(event) => setOperator(event.target.value)} placeholder={t('e-mail do operador', 'operator e-mail')} className="h-9" />}</FilterField>
        ) : null}
        <FilterField label={t('Ação', 'Action')}>{(id) => <Input id={id} value={action} onChange={(event) => setAction(event.target.value)} placeholder={t('ex.: catalog', 'e.g. catalog')} className="h-9" />}</FilterField>
        <FilterField label={t('Alvo', 'Target')}>{(id) => <Input id={id} value={target} onChange={(event) => setTarget(event.target.value)} placeholder={t('ex.: produto', 'e.g.: product')} className="h-9" />}</FilterField>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-input px-3 text-sm">
          <input
            type="checkbox"
            checked={changesOnly}
            onChange={(event) => {
              setChangesOnly(event.target.checked);
              setPage(1);
              setApplied({ ...filterOf(event.target.checked) });
            }}
            className="size-4 accent-primary"
          />
          {t('Só alterações e recusas', 'Changes and denials only')}
        </label>
        <Button type="submit" variant="secondary" size="sm" className="h-9"><Filter /> {t('Aplicar', 'Apply')}</Button>
        {filtered ? <Button variant="ghost" size="sm" className="h-9" onClick={clear}><X /> {t('Limpar', 'Clear')}</Button> : null}
      </FilterBar>
      {result || error ? <DataTable
        caption={t('Registros da auditoria', 'Audit records')}
        columns={columns}
        rows={result?.entries ?? []}
        rowKey={(entry) => entry.id}
        onRowSelect={setDetail}
        selectedKey={detail?.id ?? null}
        testId="audit-table"
        empty={{
          icon: <ScrollText />,
          title: t('Nenhum registro', 'No record'),
          description: result ? t('Nenhuma ação neste filtro. Amplie o período ou limpe os filtros.', 'No action in this filter. Widen the period or clear the filters.') : undefined,
        }}
        serverPage={(
          <>
            <span data-testid="audit-page">{t(`Página ${result?.page ?? 1} de ${pages}`, `Page ${result?.page ?? 1} of ${pages}`)}</span>
            <Pager page={result?.page ?? 1} pages={pages} onPage={setPage} />
          </>
        )}
      /> : null}
      <DetailDrawer
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={t('Detalhe do evento', 'Event detail')}
        subtitle={detail ? actionName(detail.action, language) : undefined}
      >
        {detail ? (
          <Facts
            items={[
              { label: t('Quando', 'When'), value: <span className="font-mono text-xs">{formatWhen(detail.at, language)}</span> },
              { label: t('Operador', 'Operator'), value: detail.operatorEmail ?? detail.operatorId },
              { label: t('Papéis', 'Roles'), value: detail.roles.map((role) => labels[role] ?? role).join(', ') },
              { label: t('Ação', 'Action'), value: <span className="font-mono text-xs">{detail.action}</span> },
              { label: t('Alvo', 'Target'), value: <span className="font-mono text-xs">{detail.target}</span> },
              {
                label: t('Resultado', 'Result'),
                value: (
                  <StatusBadge tone={detail.result === 'allowed' ? 'success' : 'danger'}>
                    {detail.result === 'allowed' ? t('Permitido', 'Allowed') : t('Negado', 'Denied')}
                  </StatusBadge>
                ),
              },
              { label: t('Origem', 'Origin'), value: <span className="font-mono text-xs">{detail.origin}</span> },
              { label: t('Correlação', 'Correlation'), value: <span className="font-mono text-xs" data-testid="audit-correlation">{detail.correlationId}</span> },
              {
                label: t('Justificativa', 'Justification'),
                value: detail.justification !== null
                  ? <span data-testid="audit-justification">{detail.justification}</span>
                  : t('Sem justificativa gravada', 'No stored justification'),
              },
              { label: t('Antes', 'Before'), value: values(detail.before, t('Sem valor gravado', 'No stored value')) },
              { label: t('Depois', 'After'), value: values(detail.after, t('Sem valor gravado', 'No stored value')) },
            ]}
          />
        ) : null}
      </DetailDrawer>
    </div>
  );
}
