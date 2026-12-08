import {
  type FormEvent, useCallback, useEffect, useRef, useState,
} from 'react';
import {
  ChevronLeft, ChevronRight, Download, Filter, ScrollText,
} from 'lucide-react';
import {
  Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, TBody, TD, TH, THead, TR,
  Table,
} from '@x-nurse/ui';
import {
  ApiFailure, type AuditEntry, type AuditFilterInput, type AuditPage as AuditResult,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

const pageSize = 25;

/** Friendly names for the known actions; anything else shows its raw code. */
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

const roleNames: Record<string, string> = {
  'super admin': 'Super admin',
  'catalog editor': 'Editor de catálogo',
  support: 'Suporte',
  'affiliate finance': 'Financeiro de afiliados',
};

/** The Portuguese message for a refused audit call. */
export function auditFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: 'Seu papel não permite consultar a auditoria.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    validation_failed: 'Revise os filtros destacados.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

function AuditDetail({ entry, onClose }: { entry: AuditEntry | null; onClose: () => void }) {
  return (
    <Dialog open={entry !== null} onClose={onClose} title="Detalhe do evento" description={entry ? actionNames[entry.action] ?? entry.action : undefined}>
      {entry ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">Quando</dt>
          <dd className="font-mono text-xs">{new Date(entry.at).toLocaleString('pt-BR')}</dd>
          <dt className="text-muted">Operador</dt>
          <dd>{entry.operatorEmail ?? entry.operatorId}</dd>
          <dt className="text-muted">Papéis</dt>
          <dd>{entry.roles.map((role) => roleNames[role] ?? role).join(', ')}</dd>
          <dt className="text-muted">Ação</dt>
          <dd className="font-mono text-xs">{entry.action}</dd>
          <dt className="text-muted">Alvo</dt>
          <dd className="font-mono text-xs">{entry.target}</dd>
          <dt className="text-muted">Resultado</dt>
          <dd>{entry.result === 'allowed' ? 'Permitido' : 'Negado'}</dd>
          <dt className="text-muted">Origem</dt>
          <dd className="font-mono text-xs">{entry.origin}</dd>
          <dt className="text-muted">Correlação</dt>
          <dd className="font-mono text-xs" data-testid="audit-correlation">{entry.correlationId}</dd>
          <dt className="text-muted">Antes</dt>
          <dd className="font-mono text-xs">{entry.before ? JSON.stringify(entry.before) : '—'}</dd>
          <dt className="text-muted">Depois</dt>
          <dd className="font-mono text-xs">{entry.after ? JSON.stringify(entry.after) : '—'}</dd>
        </dl>
      ) : null}
    </Dialog>
  );
}

export function AuditPage() {
  const { session } = useOfficeSession();
  const isAdmin = session?.roles.includes('super admin') ?? false;
  const [operator, setOperator] = useState('');
  const [action, setAction] = useState('');
  const [target, setTarget] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [applied, setApplied] = useState<AuditFilterInput>({});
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

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPage(1);
    setApplied({
      ...(isAdmin && operator.trim() ? { operator: operator.trim() } : {}),
      ...(action.trim() ? { action: action.trim() } : {}),
      ...(target.trim() ? { target: target.trim() } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
    });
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

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Auditoria"
        description={result ? `${result.total} registros neste filtro. Retenção: 5 anos.` : 'Carregando…'}
        actions={<Button variant="outline" onClick={() => { void exportCsv(); }} disabled={exporting}><Download /> Exportar</Button>}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      <form onSubmit={apply} className="flex flex-wrap items-end gap-2">
        <Field label="De">{(id) => <Input id={id} type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="w-44" />}</Field>
        <Field label="Até">{(id) => <Input id={id} type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="w-44" />}</Field>
        {isAdmin ? (
          <Field label="Operador">{(id) => <Input id={id} value={operator} onChange={(event) => setOperator(event.target.value)} placeholder="e-mail do operador" className="w-52" />}</Field>
        ) : null}
        <Field label="Ação">{(id) => <Input id={id} value={action} onChange={(event) => setAction(event.target.value)} placeholder="ex.: catalog" className="w-44" />}</Field>
        <Field label="Alvo">{(id) => <Input id={id} value={target} onChange={(event) => setTarget(event.target.value)} placeholder="ex.: produto" className="w-44" />}</Field>
        <Button type="submit" variant="secondary"><Filter /> Aplicar</Button>
      </form>
      {result && result.entries.length === 0 ? (
        <EmptyState icon={<ScrollText />} title="Nenhum registro" description="Nenhuma ação neste filtro. Amplie o período ou limpe os filtros." />
      ) : (
        <Card>
          <Table>
            <THead><TR><TH>Quando</TH><TH>Operador</TH><TH>Papel</TH><TH>Ação</TH><TH>Alvo</TH><TH>Resultado</TH><TH><span className="sr-only">Detalhes</span></TH></TR></THead>
            <TBody>
              {(result?.entries ?? []).map((entry) => (
                <TR key={entry.id}>
                  <TD className="whitespace-nowrap font-mono text-xs text-muted">{new Date(entry.at).toLocaleString('pt-BR')}</TD>
                  <TD>{entry.operatorEmail ?? entry.operatorId}</TD>
                  <TD><Badge variant="secondary">{entry.roles.map((role) => roleNames[role] ?? role).join(', ')}</Badge></TD>
                  <TD>{actionNames[entry.action] ?? entry.action}</TD>
                  <TD className="font-mono text-xs text-muted">{entry.target}</TD>
                  <TD>{entry.result === 'allowed' ? <Badge variant="success">Permitido</Badge> : <Badge variant="danger">Negado</Badge>}</TD>
                  <TD><Button variant="ghost" size="sm" onClick={() => setDetail(entry)}>Detalhes</Button></TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <div className="flex items-center justify-between border-t border-border p-3 text-sm text-muted">
            <span data-testid="audit-page">Página {result?.page ?? 1} de {pages}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft /> Anterior</Button>
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Próxima <ChevronRight /></Button>
            </div>
          </div>
        </Card>
      )}
      <AuditDetail entry={detail} onClose={() => setDetail(null)} />
    </div>
  );
}
