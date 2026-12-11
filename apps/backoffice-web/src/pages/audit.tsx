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
import { useOfficeSession } from '../session';
import { roleLabels } from '../areas';
import { actionName, auditFailure, formatWhen } from './audit-names';

export { auditFailure } from './audit-names';

const pageSize = 25;

function values(record: Record<string, string> | null) {
  if (!record) {
    return '—';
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
        setError(auditFailure(failure));
      }
    }
  }, [session, applied, page]);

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
      link.download = `auditoria-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (failure) {
      setError(auditFailure(failure));
    } finally {
      setExporting(false);
    }
  };

  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  const filtered = Object.keys(applied).some((key) => key !== 'changesOnly');

  const columns: Column<AuditEntry>[] = [
    {
      key: 'at', header: 'Quando', className: 'w-44 whitespace-nowrap font-mono text-xs text-muted', cell: (entry) => formatWhen(entry.at),
    },
    {
      key: 'operator', header: 'Operador', className: 'max-w-56 truncate', cell: (entry) => entry.operatorEmail ?? entry.operatorId,
    },
    {
      key: 'roles',
      header: 'Papel',
      hideBelow: 'xl',
      cell: (entry) => <span className="text-xs text-muted">{entry.roles.map((role) => roleLabels[role] ?? role).join(', ')}</span>,
    },
    { key: 'action', header: 'Ação', cell: (entry) => actionName(entry.action) },
    {
      key: 'target', header: 'Alvo', hideBelow: 'lg', className: 'max-w-64 truncate font-mono text-xs text-muted', cell: (entry) => entry.target,
    },
    {
      key: 'result',
      header: 'Resultado',
      cell: (entry) => (
        <StatusBadge tone={entry.result === 'allowed' ? 'success' : 'danger'}>
          {entry.result === 'allowed' ? 'Permitido' : 'Negado'}
        </StatusBadge>
      ),
    },
    {
      key: 'detail',
      header: '',
      align: 'end',
      cell: (entry) => <Button variant="ghost" size="sm" onClick={() => setDetail(entry)}>Detalhes</Button>,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Auditoria"
        description={result
          ? `${result.total.toLocaleString('pt-BR')} registros neste filtro · ${isAdmin ? 'todos os operadores' : 'somente as suas ações'} · retenção de 5 anos`
          : 'Carregando…'}
        actions={<Button variant="outline" onClick={() => { void exportCsv(); }} disabled={exporting}><Download /> Exportar</Button>}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      <FilterBar label="Filtros da auditoria" onApply={apply}>
        <FilterField label="De">{(id) => <Input id={id} type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="h-9" />}</FilterField>
        <FilterField label="Até">{(id) => <Input id={id} type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="h-9" />}</FilterField>
        {isAdmin ? (
          <FilterField label="Operador" grow>{(id) => <Input id={id} value={operator} onChange={(event) => setOperator(event.target.value)} placeholder="e-mail do operador" className="h-9" />}</FilterField>
        ) : null}
        <FilterField label="Ação">{(id) => <Input id={id} value={action} onChange={(event) => setAction(event.target.value)} placeholder="ex.: catalog" className="h-9" />}</FilterField>
        <FilterField label="Alvo">{(id) => <Input id={id} value={target} onChange={(event) => setTarget(event.target.value)} placeholder="ex.: produto" className="h-9" />}</FilterField>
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
          Só alterações e recusas
        </label>
        <Button type="submit" variant="secondary" size="sm" className="h-9"><Filter /> Aplicar</Button>
        {filtered ? <Button variant="ghost" size="sm" className="h-9" onClick={clear}><X /> Limpar</Button> : null}
      </FilterBar>
      <DataTable
        caption="Registros da auditoria"
        columns={columns}
        rows={result?.entries ?? []}
        rowKey={(entry) => entry.id}
        onRowSelect={setDetail}
        selectedKey={detail?.id ?? null}
        testId="audit-table"
        empty={{
          icon: <ScrollText />,
          title: result ? 'Nenhum registro' : 'Carregando…',
          description: result ? 'Nenhuma ação neste filtro. Amplie o período ou limpe os filtros.' : undefined,
        }}
        serverPage={(
          <>
            <span data-testid="audit-page">{`Página ${result?.page ?? 1} de ${pages}`}</span>
            <Pager page={result?.page ?? 1} pages={pages} onPage={setPage} />
          </>
        )}
      />
      <DetailDrawer
        open={detail !== null}
        onClose={() => setDetail(null)}
        title="Detalhe do evento"
        subtitle={detail ? actionName(detail.action) : undefined}
      >
        {detail ? (
          <Facts
            items={[
              { label: 'Quando', value: <span className="font-mono text-xs">{formatWhen(detail.at)}</span> },
              { label: 'Operador', value: detail.operatorEmail ?? detail.operatorId },
              { label: 'Papéis', value: detail.roles.map((role) => roleLabels[role] ?? role).join(', ') },
              { label: 'Ação', value: <span className="font-mono text-xs">{detail.action}</span> },
              { label: 'Alvo', value: <span className="font-mono text-xs">{detail.target}</span> },
              {
                label: 'Resultado',
                value: (
                  <StatusBadge tone={detail.result === 'allowed' ? 'success' : 'danger'}>
                    {detail.result === 'allowed' ? 'Permitido' : 'Negado'}
                  </StatusBadge>
                ),
              },
              { label: 'Origem', value: <span className="font-mono text-xs">{detail.origin}</span> },
              { label: 'Correlação', value: <span className="font-mono text-xs" data-testid="audit-correlation">{detail.correlationId}</span> },
              { label: 'Antes', value: values(detail.before) },
              { label: 'Depois', value: values(detail.after) },
            ]}
          />
        ) : null}
      </DetailDrawer>
    </div>
  );
}
