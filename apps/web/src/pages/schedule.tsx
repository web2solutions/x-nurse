import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { useNavigate } from 'react-router';
import {
  Check, Pause, Pencil, Play, Plus,
} from 'lucide-react';
import {
  Badge, Button, Card, Dialog, Field, Input, PageHeader, Select, TBody, TD, TH, THead,
  TR, Table,
} from '@x-nurse/ui';
import {
  ApiFailure, type InventoryItem, type Member, type Protocol,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useSession } from '../session';
import { ListEmpty } from '../empty';

const weekdays = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

const stateBadge = {
  draft: ['secondary', 'Rascunho'],
  active: ['default', 'Ativo'],
  paused: ['warning', 'Pausado'],
  completed: ['secondary', 'Concluído'],
} as const;

const refusals: Record<string, string> = {
  owner_only: 'Somente o dono do grupo gerencia esta área. Suas doses ficam em Hoje.',
  item_not_linkable: 'Escolha um item em uso e dentro da validade.',
  dose_invalid: 'Informe uma dose maior que zero.',
  times_invalid: 'Informe um ou dois horários válidos.',
  weekday_required: 'Escolha o dia da semana.',
  cycle_open: 'Já existe um protocolo aberto para este produto.',
  state_unchanged: 'O protocolo já está neste estado.',
  not_editable: 'Um protocolo concluído não volta a ser editado.',
  validation_failed: 'Revise os campos.',
  unauthorized: 'Sua sessão terminou. Entre de novo.',
};

const failure = (error: unknown) => refusals[error instanceof ApiFailure ? error.code : ''] ?? 'Não foi possível concluir. Tente de novo.';

const localDate = (day: string) => day.split('-').reverse().join('/');

const mg = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} mg`;

/** The group's protocols from the API (001/FR-010, FR-011, FR-013). */
export function SchedulePage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const navigate = useNavigate();
  const [protocols, setProtocols] = useState<Protocol[] | null>(null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Protocol | null>(null);
  const [weekly, setWeekly] = useState(false);
  const [editWeekly, setEditWeekly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, stock, people] = await Promise.all([
        api.protocols(token), api.inventory(token, false), api.members(token),
      ]);
      setProtocols(list);
      setItems(stock);
      setMembers(people.filter((member) => member.active));
    } catch (problem) {
      setError(failure(problem));
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const run = async (work: () => Promise<Protocol>, done: string) => {
    setError(null);
    setNotice(null);
    try {
      await work();
      setNotice(done);
      setAdding(false);
      setEditing(null);
      await load();
    } catch (problem) {
      setError(failure(problem));
    }
  };

  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const times = [data.get('first'), data.get('second')]
      .map((value) => String(value ?? '').trim())
      .filter((value) => value !== '');
    void run(() => api.addProtocol(token, {
      itemId: String(data.get('item') ?? ''),
      doseMg: Number(String(data.get('dose') ?? '').replace(',', '.')),
      frequency: weekly ? 'weekly' : 'daily',
      weekday: weekly ? Number(data.get('weekday')) : null,
      times,
    }), 'Protocolo criado.');
  };

  const saveEdit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const times = [data.get('first'), data.get('second')]
      .map((value) => String(value ?? '').trim())
      .filter((value) => value !== '');
    const { id } = editing;
    void run(() => api.editProtocol(token, id, {
      itemId: editing.itemId,
      doseMg: Number(String(data.get('dose') ?? '').replace(',', '.')),
      frequency: editWeekly ? 'weekly' : 'daily',
      weekday: editWeekly ? Number(data.get('weekday')) : null,
      times,
    }), 'Protocolo atualizado.');
  };

  const linkable = items.filter((item) => item.state === 'in_use');

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Agenda"
        description="Protocolos do grupo. As doses do dia vêm dos protocolos ativos."
        actions={(
          <Button onClick={() => { setAdding(true); setError(null); }}>
            <Plus /> Novo protocolo
          </Button>
        )}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p> : null}

      {protocols && protocols.length === 0 ? (
        <ListEmpty
          testId="empty-protocols"
          variant="agenda"
          title="Nenhum protocolo"
          description="Crie um protocolo para um item em uso. As doses do dia passam a aparecer na tela Hoje."
        />
      ) : (
        <Card>
          <Table>
            <THead><TR><TH>Produto</TH><TH>Estado</TH><TH>Dose</TH><TH>Frequência</TH><TH>Horários</TH><TH className="text-right">Ações</TH></TR></THead>
            <TBody>
              {(protocols ?? []).map((protocol) => {
                const [variant, label] = stateBadge[protocol.state];
                const linked = items.find((item) => item.id === protocol.itemId);
                return (
                  <TR key={protocol.id} data-testid="protocol-row">
                    <TD>
                      <p className="font-medium">{protocol.name}</p>
                      <p className="text-xs text-subtle">{protocol.memberEmail ?? '—'}{linked?.batch ? ` · Lote ${linked.batch}` : ''}</p>
                      {members.length > 1 && protocol.state !== 'completed' ? (
                        <Select
                          aria-label={`Membro de ${protocol.name}`}
                          className="mt-1 h-8 max-w-48 text-xs"
                          value={protocol.memberId ?? ''}
                          onChange={(event) => {
                            const memberId = event.currentTarget.value;
                            void run(() => api.assignMember(token, protocol.id, memberId), 'Membro do protocolo atualizado.');
                          }}
                        >
                          {protocol.memberId === null ? <option value="">Sem membro</option> : null}
                          {members.map((member) => (
                            <option key={member.id} value={member.id}>{member.name}</option>
                          ))}
                        </Select>
                      ) : null}
                    </TD>
                    <TD>
                      <span className="flex flex-wrap gap-1.5">
                        <Badge variant={variant}>{label}</Badge>
                        {protocol.kind === 'ad-hoc' ? <Badge variant="outline">Avulso</Badge> : null}
                      </span>
                      {protocol.endedOn ? <p className="mt-1 text-xs text-subtle" data-testid="ended-on">Encerrado em {localDate(protocol.endedOn)}</p> : null}
                    </TD>
                    <TD className="font-mono tabular-nums">{protocol.doseMg === null ? '—' : mg(protocol.doseMg)}</TD>
                    <TD>{protocol.frequency === 'daily' ? 'Diária' : `Semanal · ${weekdays[protocol.weekday ?? 0]}`}</TD>
                    <TD className="font-mono tabular-nums">{protocol.times.join(' · ') || '—'}</TD>
                    <TD className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {protocol.state !== 'completed' ? <Button size="sm" variant="secondary" onClick={() => { setEditing(protocol); setEditWeekly(protocol.frequency === 'weekly'); setError(null); }}><Pencil /> Editar</Button> : null}
                        {protocol.state === 'active' ? <Button size="sm" variant="secondary" onClick={() => { void run(() => api.protocolState(token, protocol.id, 'pause'), 'Protocolo pausado.'); }}><Pause /> Pausar</Button> : null}
                        {protocol.state === 'paused' ? <Button size="sm" variant="secondary" onClick={() => { void run(() => api.protocolState(token, protocol.id, 'resume'), 'Protocolo retomado.'); }}><Play /> Retomar</Button> : null}
                        {protocol.state !== 'completed' ? <Button size="sm" variant="ghost" onClick={() => { void run(() => api.protocolState(token, protocol.id, 'complete'), 'Protocolo concluído.'); }}><Check /> Concluir</Button> : null}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </Card>
      )}

      <Dialog open={adding} onClose={() => setAdding(false)} title="Novo protocolo" description="Um protocolo liga um item em uso a uma dose e a horários.">
        {linkable.length === 0 ? (
          <div data-testid="no-item-in-use" className="space-y-3 text-sm">
            <h3 className="font-semibold">Nenhum item em uso</h3>
            <p className="text-muted">
              {items.length === 0
                ? 'Um protocolo precisa de um item do estoque aberto ou reconstituído. O estoque do grupo ainda está vazio: adicione um item primeiro.'
                : 'Um protocolo precisa de um item do estoque aberto ou reconstituído. Abra ou reconstitua um item no estoque para ligá-lo a um protocolo.'}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setAdding(false)}>Fechar</Button>
              <Button type="button" onClick={() => navigate('/estoque')}>Ir para o estoque</Button>
            </div>
          </div>
        ) : (
        <form onSubmit={add} className="space-y-4">
          <Field label="Item em uso">{(id) => (
            <Select id={id} name="item" required defaultValue="">
              <option value="" disabled>Escolha</option>
              {linkable.map((item) => <option key={item.id} value={item.id}>{item.productName}{item.batch ? ` · Lote ${item.batch}` : ''}</option>)}
            </Select>
          )}
          </Field>
          <Field label="Dose (mg)">{(id) => <Input id={id} name="dose" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" autoComplete="off" required />}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Frequência">{(id) => (
              <Select id={id} value={weekly ? 'weekly' : 'daily'} onChange={(event) => setWeekly(event.target.value === 'weekly')}>
                <option value="daily">Diária</option>
                <option value="weekly">Semanal</option>
              </Select>
            )}
            </Field>
            {weekly ? (
              <Field label="Dia da semana">{(id) => (
                <Select id={id} name="weekday" defaultValue="1">
                  {weekdays.map((name, index) => <option key={name} value={index}>{name}</option>)}
                </Select>
              )}
              </Field>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Horário">{(id) => <Input id={id} name="first" type="time" required defaultValue="08:00" />}</Field>
            <Field label="Segundo horário" hint="Opcional.">{(id) => <Input id={id} name="second" type="time" />}</Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancelar</Button>
            <Button type="submit">Salvar protocolo</Button>
          </div>
        </form>
        )}
      </Dialog>

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title="Editar protocolo" description="Apagar o segundo horário deixa só o primeiro.">
        {editing ? (
          <form key={editing.id} onSubmit={saveEdit} className="space-y-4">
            <Field label="Dose (mg)">{(id) => <Input id={id} name="dose" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" autoComplete="off" required defaultValue={editing.doseMg ?? ''} />}</Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Frequência">{(id) => (
                <Select id={id} value={editWeekly ? 'weekly' : 'daily'} onChange={(event) => setEditWeekly(event.target.value === 'weekly')}>
                  <option value="daily">Diária</option>
                  <option value="weekly">Semanal</option>
                </Select>
              )}
              </Field>
              {editWeekly ? (
                <Field label="Dia da semana">{(id) => (
                  <Select id={id} name="weekday" defaultValue={String(editing.weekday ?? 1)}>
                    {weekdays.map((name, index) => (
                      <option key={name} value={index}>{name}</option>
                    ))}
                  </Select>
                )}
                </Field>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Horário">{(id) => <Input id={id} name="first" type="time" required defaultValue={editing.times[0] ?? '08:00'} />}</Field>
              <Field label="Segundo horário" hint="Vazio remove o segundo horário.">{(id) => <Input id={id} name="second" type="time" defaultValue={editing.times[1] ?? ''} />}</Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
              <Button type="submit">Salvar alterações</Button>
            </div>
          </form>
        ) : null}
      </Dialog>
    </div>
  );
}
