import { type ReactNode, useId, useState } from 'react';
import {
  Download, Eye, EyeOff, Mail, Search, ShieldAlert, Trash2, Users, X,
} from 'lucide-react';
import {
  Avatar, Badge, Button, Card, Dialog, Field, Input, PageHeader, Select, Separator, TBody, TD, TH, THead, TR, Table, TableEmpty, Textarea, cn,
} from '@x-nurse/ui';
import { accounts, type Account } from '@x-nurse/fixtures';

const status = {
  active: ['success', 'Ativa'], pending: ['warning', 'Verificação pendente'], deletion: ['danger', 'Exclusão agendada'], locked: ['secondary', 'Bloqueada'],
} as const;

/**
 * A control the current delivery cannot answer for stays disabled, never a live affordance that
 * silently does nothing. The reason rides on hover via title and on focus via aria-describedby:
 * the wrapper is tabbable so keyboard and screen-reader operators hear why it is disabled.
 */
function Soon({ reason, children, className }: { reason: string; children: ReactNode; className?: string }) {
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

export function AccountsPage() {
  const [selected, setSelected] = useState<Account | null>(accounts[0] ?? null);
  const [reveal, setReveal] = useState(false);
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Contas"
        description="1.284 contas · 3 com exclusão agendada"
        actions={(
          <Soon reason="a exportação de contas">
            <Button variant="outline" disabled tabIndex={-1}><Download /> Exportar CSV</Button>
          </Soon>
        )}
      />
      <div className="flex flex-wrap gap-2">
        <Soon reason="a busca de contas" className="min-w-64 flex-1">
          <div className="relative w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
            <Input aria-label="Buscar contas" placeholder="Nome, e-mail ou ID" className="pl-9" disabled tabIndex={-1} />
          </div>
        </Soon>
        <Soon reason="o filtro por status">
          <Select aria-label="Status" className="w-48" defaultValue="" disabled tabIndex={-1}><option value="">Todos os status</option><option>Ativa</option><option>Verificação pendente</option><option>Exclusão agendada</option><option>Bloqueada</option></Select>
        </Soon>
        <Soon reason="o filtro por afiliado">
          <Select aria-label="Afiliado" className="w-40" defaultValue="" disabled tabIndex={-1}><option value="">Afiliado: todos</option><option>Sim</option><option>Não</option></Select>
        </Soon>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <Table>
            <THead><TR><TH>Conta</TH><TH>Grupo</TH><TH>Status</TH><TH>Criada</TH><TH>Último acesso</TH></TR></THead>
            <TBody>
              {accounts.length === 0 ? (
                <TableEmpty colSpan={5} icon={<Users />} title="Nenhuma conta" description="Nenhuma conta encontrada." />
              ) : accounts.map((a) => {
                const [v, l] = status[a.status];
                return (
                  <TR
                    key={a.id}
                    className={cn('cursor-pointer', selected?.id === a.id && 'bg-primary/15 hover:bg-primary/20')}
                    onClick={() => { setSelected(a); setRevealed(false); }}
                  >
                    <TD>
                      <div className="flex items-center gap-3">
                        <Avatar name={a.name} />
                        <div><p className="font-medium">{a.name}{a.affiliate ? <Badge variant="info" className="ml-2">Afiliado</Badge> : null}</p><p className="font-mono text-xs text-subtle">{a.email}</p></div>
                      </div>
                    </TD>
                    <TD><p>{a.group}</p><p className="text-xs text-subtle">{a.members} membros</p></TD>
                    <TD><Badge variant={v}>{l}</Badge></TD>
                    <TD className="tabular-nums text-muted">{a.created}</TD>
                    <TD className="text-muted">{a.lastSeen}</TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted">
            <span>1–6 de 1.284</span>
            <div className="flex gap-1">
              <Soon reason="a paginação de contas"><Button size="sm" variant="outline" disabled tabIndex={-1}>Anterior</Button></Soon>
              <Soon reason="a paginação de contas"><Button size="sm" variant="outline" disabled tabIndex={-1}>Próxima</Button></Soon>
            </div>
          </div>
        </Card>

        {selected ? (
          <Card className="h-fit xl:sticky xl:top-24">
            <div className="flex items-start justify-between p-5">
              <div className="flex items-center gap-3"><Avatar name={selected.name} className="size-11 text-sm" /><div><p className="font-semibold">{selected.name}</p><p className="font-mono text-xs text-subtle">ID {selected.id}-7f3c</p></div></div>
              <Button variant="ghost" size="icon" aria-label="Fechar detalhe" onClick={() => setSelected(null)}><X /></Button>
            </div>
            <Separator />
            <dl className="grid grid-cols-2 gap-4 p-5 text-sm">
              <div><dt className="text-xs text-subtle">E-mail</dt><dd className="font-mono text-xs">{selected.email}</dd></div>
              <div><dt className="text-xs text-subtle">Grupo</dt><dd>{selected.group}</dd></div>
              <div><dt className="text-xs text-subtle">Idioma</dt><dd>Português</dd></div>
              <div><dt className="text-xs text-subtle">Fuso</dt><dd>America/Sao_Paulo</dd></div>
            </dl>
            <Separator />
            <div className="space-y-3 p-5">
              <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-subtle"><ShieldAlert className="size-3.5 text-accent" aria-hidden />Dados de saúde (cifrados)</p>
              {[['Peso', '72,4 kg'], ['Altura', '1,68 m'], ['Último exame', 'Hemograma · 02/11']].map(([k, val]) => (
                <div key={k} className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2 text-sm">
                  <span className="text-muted">{k}</span>
                  <span className={cn('font-mono', !revealed && 'select-none tracking-widest text-subtle')}>{revealed ? val : '••••••'}</span>
                </div>
              ))}
              {revealed ? (
                <p className="text-xs text-warning">Revelado por 15 min · registrado na auditoria</p>
              ) : (
                <Button variant="outline" size="sm" className="w-full" onClick={() => setReveal(true)}><Eye /> Revelar com motivo</Button>
              )}
            </div>
            <Separator />
            <div className="flex flex-wrap gap-2 p-5">
              <Soon reason="o reenvio de verificação">
                <Button variant="secondary" size="sm" disabled tabIndex={-1}><Mail /> Reenviar verificação</Button>
              </Soon>
              <Soon reason="o agendamento de exclusão">
                <Button variant="destructive" size="sm" disabled tabIndex={-1}><Trash2 /> Agendar exclusão</Button>
              </Soon>
              {revealed ? <Button variant="ghost" size="sm" onClick={() => setRevealed(false)}><EyeOff /> Ocultar</Button> : null}
            </div>
          </Card>
        ) : null}
      </div>

      <Dialog
        open={reveal}
        onClose={() => setReveal(false)}
        title="Revelar dados de saúde"
        description="O acesso fica registrado com seu nome, horário e motivo, e expira em 15 minutos."
        footer={<><Button variant="ghost" onClick={() => setReveal(false)}>Cancelar</Button><Button variant="accent" onClick={() => { setReveal(false); setRevealed(true); }}><Eye /> Revelar</Button></>}
      >
        <div className="space-y-4">
          <Field label="Motivo">{(id) => <Select id={id}><option>Chamado de suporte</option><option>Pedido do titular</option><option>Investigação de incidente</option></Select>}</Field>
          <Field label="Referência e detalhes" hint="Ex.: número do chamado.">{(id) => <Textarea id={id} placeholder="Chamado #1182 — cliente pediu correção do peso" />}</Field>
        </div>
      </Dialog>
    </div>
  );
}
