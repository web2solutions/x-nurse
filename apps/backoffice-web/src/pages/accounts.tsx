import {
  type FormEvent, type ReactNode, useCallback, useEffect, useId, useRef, useState,
} from 'react';
import {
  Download, Eye, Mail, Search, ShieldAlert, Trash2, Users, X,
} from 'lucide-react';
import {
  Avatar, Badge, Button, Card, Input, PageHeader, Select, Separator, TBody, TD, TH, THead, TR,
  Table, TableEmpty, cn,
} from '@x-nurse/ui';
import { ApiFailure, type AdminAccount, type AdminAccountSearch } from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

type BadgeVariant = 'success' | 'warning';

const status: Record<AdminAccount['status'], [BadgeVariant, string]> = {
  active: ['success', 'Ativa'],
  pending: ['warning', 'Verificação pendente'],
};

/**
 * A control the current delivery cannot answer for stays disabled, never a live affordance that
 * silently does nothing. The reason rides on hover via title and on focus via aria-describedby:
 * the wrapper is tabbable so keyboard and screen-reader operators hear why it is disabled.
 */
function Soon({
  reason, children, className,
}: { reason: string; children: ReactNode; className?: string }) {
  const descriptionId = useId();
  return (
    <span
      title={`Disponível em breve: ${reason}`}
      tabIndex={0}
      aria-describedby={descriptionId}
      className={cn('inline-flex cursor-not-allowed rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', className)}
    >
      {children}
      <span id={descriptionId} className="sr-only">{`Disponível em breve: ${reason}.`}</span>
    </span>
  );
}

/** The Portuguese message for a refused accounts call. */
export function accountsFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: 'Seu papel não permite consultar contas.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    validation_failed: 'Revise a busca destacada.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

function shortId(id: string): string {
  return id.slice(0, 8);
}

function formatDay(value: string): string {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('pt-BR');
}

function formatAccess(value: string | null): string {
  return value === null ? '—' : new Date(value).toLocaleString('pt-BR');
}

export function AccountsPage() {
  const { session } = useOfficeSession();
  const [typed, setTyped] = useState('');
  const [applied, setApplied] = useState('');
  const [result, setResult] = useState<AdminAccountSearch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminAccount | null>(null);
  // A new search fires while the previous one may still be in flight; only the latest answer
  // may reach the table, so a stale page cannot overwrite the current query (003/FR-011).
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    try {
      const found = await api.adminAccounts(session.token, applied);
      if (seq !== requestSeq.current) {
        return;
      }
      setResult(found);
      setSelected((current) => (
        current ? found.accounts.find((account) => account.id === current.id) ?? null : current
      ));
      setError(null);
    } catch (failure) {
      if (seq === requestSeq.current) {
        setError(accountsFailure(failure));
      }
    }
  }, [session, applied]);

  useEffect(() => { void load(); }, [load]);

  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setApplied(typed.trim());
  };

  const accounts = result?.accounts ?? [];
  const shown = result === null ? 'Carregando…'
    : `${result.total} ${result.total === 1 ? 'conta' : 'contas'}${applied === '' ? '' : ` para “${applied}”`}`;
  // A zero-result search has no row interval at all: the owner audit caught a "1–0 de 0"
  // footer here (XNU-66), so the range is only rendered once at least one row exists.
  const range = result !== null && result.total > 0 ? `1–${accounts.length} de ${result.total}` : null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Contas"
        description={shown}
        actions={(
          <Soon reason="a exportação de contas">
            <Button variant="outline" disabled tabIndex={-1}><Download /> Exportar CSV</Button>
          </Soon>
        )}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      <form onSubmit={search} className="flex flex-wrap gap-2">
        <div className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
          <Input aria-label="Buscar contas" placeholder="E-mail ou identificador" className="pl-9" value={typed} onChange={(event) => setTyped(event.target.value)} />
        </div>
        <Button type="submit" variant="secondary">Buscar</Button>
        <Soon reason="o filtro por status">
          <Select aria-label="Status" className="w-48" defaultValue="" disabled tabIndex={-1}><option value="">Todos os status</option><option>Ativa</option><option>Verificação pendente</option></Select>
        </Soon>
        <Soon reason="o filtro por afiliado">
          <Select aria-label="Afiliado" className="w-40" defaultValue="" disabled tabIndex={-1}><option value="">Afiliado: todos</option><option>Sim</option><option>Não</option></Select>
        </Soon>
      </form>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>Conta</TH>
                <TH>Grupo</TH>
                <TH>Status</TH>
                <TH>Criada</TH>
                <TH>Último acesso</TH>
              </TR>
            </THead>
            <TBody>
              {accounts.length === 0 ? (
                <TableEmpty colSpan={5} icon={<Users />} title="Nenhuma conta" description={result === null ? 'Carregando…' : 'Nenhuma conta encontrada para esta busca.'} />
              ) : accounts.map((account) => {
                const [variant, label] = status[account.status];
                return (
                  <TR
                    key={account.id}
                    className={cn('cursor-pointer', selected?.id === account.id && 'bg-primary/15 hover:bg-primary/20')}
                    onClick={() => setSelected(account)}
                  >
                    <TD>
                      <div className="flex items-center gap-3">
                        <Avatar name={account.email} />
                        <div><p className="font-medium">{account.email}</p><p className="font-mono text-xs text-subtle">ID {shortId(account.id)}</p></div>
                      </div>
                    </TD>
                    <TD><p>Grupo {shortId(account.groupId)}</p><p className="text-xs text-subtle">{account.members} {account.members === 1 ? 'membro' : 'membros'}</p></TD>
                    <TD><Badge variant={variant}>{label}</Badge></TD>
                    <TD className="tabular-nums text-muted">{formatDay(account.createdAt)}</TD>
                    <TD className="text-muted">{formatAccess(account.lastAccess)}</TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted">
            <span>{result === null ? '—' : range ?? ''}</span>
            <div className="flex gap-1">
              <Soon reason="a paginação de contas"><Button size="sm" variant="outline" disabled tabIndex={-1}>Anterior</Button></Soon>
              <Soon reason="a paginação de contas"><Button size="sm" variant="outline" disabled tabIndex={-1}>Próxima</Button></Soon>
            </div>
          </div>
        </Card>

        {selected ? (
          <Card className="h-fit xl:sticky xl:top-24">
            <div className="flex items-start justify-between p-5">
              <div className="flex items-center gap-3"><Avatar name={selected.email} className="size-11 text-sm" /><div><p className="font-semibold">{selected.email}</p><p className="font-mono text-xs text-subtle">ID {shortId(selected.id)}</p></div></div>
              <Button variant="ghost" size="icon" aria-label="Fechar detalhe" onClick={() => setSelected(null)}><X /></Button>
            </div>
            <Separator />
            <dl className="grid grid-cols-2 gap-4 p-5 text-sm">
              <div><dt className="text-xs text-subtle">E-mail</dt><dd className="font-mono text-xs">{selected.email}</dd></div>
              <div><dt className="text-xs text-subtle">Grupo</dt><dd>Grupo {shortId(selected.groupId)} · {selected.members} {selected.members === 1 ? 'membro' : 'membros'}</dd></div>
              <div><dt className="text-xs text-subtle">Fuso</dt><dd>{selected.groupTimeZone ?? '—'}</dd></div>
              <div><dt className="text-xs text-subtle">Cadastrada em</dt><dd>{formatDay(selected.createdAt)}</dd></div>
              <div><dt className="text-xs text-subtle">Último acesso</dt><dd>{formatAccess(selected.lastAccess)}</dd></div>
              <div><dt className="text-xs text-subtle">Itens · protocolos</dt><dd>{selected.items} · {selected.protocols}</dd></div>
            </dl>
            <Separator />
            <div className="space-y-3 p-5">
              <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-subtle"><ShieldAlert className="size-3.5 text-accent" aria-hidden />Dados de saúde (cifrados)</p>
              <p className="text-xs text-muted">Os valores de saúde desta conta não saem do cofre sem uma justificativa registrada; a revelação auditada chega em 003/T-110.</p>
              <Soon reason="a revelação justificada e auditada de dados de saúde (003/T-110)" className="w-full">
                <Button variant="outline" size="sm" className="w-full" disabled tabIndex={-1}><Eye /> Revelar com motivo</Button>
              </Soon>
            </div>
            <Separator />
            <div className="flex flex-wrap gap-2 p-5">
              <Soon reason="o reenvio de verificação (003/T-112)">
                <Button variant="secondary" size="sm" disabled tabIndex={-1}><Mail /> Reenviar verificação</Button>
              </Soon>
              <Soon reason="o agendamento de exclusão (003/T-111)">
                <Button variant="destructive" size="sm" disabled tabIndex={-1}><Trash2 /> Agendar exclusão</Button>
              </Soon>
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
