import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { useNavigate } from 'react-router';
import {
  Check, Pause, Pencil, Play, Plus, Trash2,
} from 'lucide-react';
import {
  Badge, Button, Card, ConfirmDialog, Dialog, Field, Input, PageHeader, TBody, TD, TH,
  THead, TR, Table,
} from '@x-nurse/ui';
import {
  ApiFailure, type InventoryItem, type Member, type Protocol, type RoutineWindow,
  type TitrationPhase,
} from '@x-nurse/contracts';
import { DayField, TimeField } from '../fields';
import { Choice } from '../choice';
import { api } from '../api';
import { useSession } from '../session';
import { ListEmpty } from '../empty';
import { Skeleton } from '../skeletons';
import { AgendaWeek } from './agenda-week';
import { say, spoken, spokenTree } from '../say';
import { FormatLocale } from '../format';

const weekdays = spokenTree(['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']);

/** A table cell that becomes a labelled line when the row stacks below md. */
const stackCell = 'max-md:flex max-md:items-baseline max-md:gap-2 max-md:py-1.5 max-md:before:w-24 max-md:before:shrink-0 max-md:before:text-xs max-md:before:uppercase max-md:before:tracking-wide max-md:before:text-subtle max-md:before:content-[attr(data-label)]';

const stateBadge = spokenTree({
  draft: ['secondary', 'Rascunho'],
  active: ['default', 'Ativo'],
  paused: ['warning', 'Pausado'],
  completed: ['secondary', 'Concluído'],
} as const);

const refusals: Record<string, string> = spoken({
  owner_only: 'Somente o dono do grupo gerencia esta área. Suas doses ficam em Hoje.',
  item_not_linkable: 'Escolha um item em uso e dentro da validade.',
  dose_invalid: 'Informe uma dose maior que zero.',
  times_invalid: 'Informe um ou dois horários válidos.',
  weekday_required: 'Escolha os dias da semana que essa frequência pede.',
  interval_required: 'Informe o intervalo em dias, de 1 para cima.',
  cycle_open: 'Já existe um protocolo aberto para este produto.',
  phases_invalid: 'Revise as fases: no máximo duas, dose maior que zero, e a fase 1 termina após N doses.',
  state_unchanged: 'O protocolo já está neste estado.',
  not_editable: 'Um protocolo concluído não volta a ser editado.',
  validation_failed: 'Revise os campos.',
  unauthorized: 'Sua sessão terminou. Entre de novo.',
});

const failure = (error: unknown) => refusals[error instanceof ApiFailure ? error.code : ''] ?? say('Não foi possível concluir. Tente de novo.');

const frequencyOptions = spokenTree([
  ['daily', 'Diária'],
  ['twice_a_day', 'Duas vezes ao dia'],
  ['2_per_week', '2 vezes por semana'],
  ['3_per_week', '3 vezes por semana'],
  ['4_per_week', '4 vezes por semana'],
  ['5_per_week', '5 vezes por semana'],
  ['6_per_week', '6 vezes por semana'],
  ['weekly', 'Semanal'],
  ['every_two_weeks', 'A cada duas semanas'],
  ['alternate_days', 'Dias alternados'],
  ['every_n_days', 'A cada N dias'],
  ['as_needed', 'Quando necessário'],
] as const);

type FrequencyName = (typeof frequencyOptions)[number][0];

const weekdayFrequency = (frequency: string) => frequency === 'weekly'
  || frequency === 'every_two_weeks'
  || /^[2-6]_per_week$/u.test(frequency);

const requiredWeekdays = (frequency: string) => {
  const count = /^([2-6])_per_week$/u.exec(frequency);
  return count?.[1] ? Number(count[1]) : 1;
};

const frequencyLabel = (protocol: Protocol) => {
  const found = frequencyOptions.find(([value]) => value === protocol.frequency);
  const name = found ? found[1] : protocol.frequency;
  const days = protocol.weekdays.map((day) => weekdays[day] ?? '').filter((day) => day !== '');
  if (days.length > 0) {
    return `${name} · ${days.join(', ')}`;
  }
  if (protocol.intervalDays !== null) {
    return `${name} · ${protocol.intervalDays} dias`;
  }
  return name;
};

const scheduleBody = (data: FormData, frequency: FrequencyName, draft: boolean) => {
  const times = [data.get('first'), data.get('second')]
    .map((value) => String(value ?? '').trim())
    .filter((value) => value !== '');
  const chosen = data.getAll('weekday').map((value) => Number(value));
  const interval = Number(data.get('interval'));
  return {
    frequency,
    times,
    weekdays: weekdayFrequency(frequency) ? chosen : [],
    weekday: weekdayFrequency(frequency) ? (chosen[0] ?? null) : null,
    intervalDays: frequency === 'every_n_days' && Number.isInteger(interval) && interval >= 1
      ? interval
      : null,
    // A chosen window pins every dose of the protocol to it; empty derives it from the dose
    // time (001/FR-038).
    windowId: String(data.get('window') ?? '') || null,
    ...(draft ? { state: 'draft' as const } : {}),
  };
};

const localDate = (day: string) => day.split('-').reverse().join('/');

/** The titration phases of the edit form: phase 1 ends after N doses, phase 2 on a date
 * (001/FR-016). */
const phasesOf = (data: FormData): TitrationPhase[] => {
  const firstDose = String(data.get('phase1Dose') ?? '').replace(',', '.').trim();
  const secondDose = String(data.get('phase2Dose') ?? '').replace(',', '.').trim();
  const phases: TitrationPhase[] = [];
  if (firstDose !== '') {
    const afterDoses = Number(String(data.get('phase1Doses') ?? ''));
    phases.push({
      doseMg: Number(firstDose),
      endAfterDoses: Number.isInteger(afterDoses) && afterDoses >= 1 ? afterDoses : null,
      endOn: null,
    });
  }
  if (secondDose !== '') {
    const until = String(data.get('phase2Until') ?? '').trim();
    phases.push({
      doseMg: Number(secondDose),
      endAfterDoses: null,
      endOn: until === '' ? null : until,
    });
  }
  return phases;
};

const mg = (value: number) => `${value.toLocaleString(FormatLocale.tag(), { maximumFractionDigits: 3 })} mg`;

/** The group's protocols from the API (001/FR-010, FR-011, FR-013). */
export function SchedulePage({ title = say('Agenda') }: { title?: string }) {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const navigate = useNavigate();
  const [protocols, setProtocols] = useState<Protocol[] | null>(null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [windows, setWindows] = useState<RoutineWindow[]>([]);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Protocol | null>(null);
  const [frequency, setFrequency] = useState<FrequencyName>('daily');
  const [editFrequency, setEditFrequency] = useState<FrequencyName>('daily');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  /** An action that cannot be undone waits for a confirmation (016/FR-026). */
  const [confirming, setConfirming] = useState<{ protocol: Protocol; action: 'delete' | 'complete' } | null>(null);
  const [mode, setMode] = useState<'list' | 'week'>('list');
  const [owner, setOwner] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, stock, people, routine] = await Promise.all([
        api.protocols(token), api.inventory(token, false), api.members(token), api.windows(token),
      ]);
      setProtocols(list);
      setItems(stock);
      setMembers(people.filter((member) => member.active));
      setWindows(routine.windows);
      setLoadFailed(false);
      setOwner(true);
    } catch (problem) {
      setLoadFailed(true);
      setOwner(false);
      setError(failure(problem));
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const run = async (work: () => Promise<Protocol>, done: string) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await work();
      setNotice(done);
      setAdding(false);
      setEditing(null);
      setConfirming(null);
      await load();
    } catch (problem) {
      setError(failure(problem));
    } finally {
      setBusy(false);
    }
  };
  /** The failure of a form, shown inside its own dialog so it is never hidden behind it. */
  const formError = error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null;

  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body = scheduleBody(data, frequency, data.get('intent') === 'draft');
    void run(() => api.addProtocol(token, {
      itemId: String(data.get('item') ?? ''),
      doseMg: Number(String(data.get('dose') ?? '').replace(',', '.')),
      ...body,
    }), body.state === 'draft' ? say('Rascunho salvo.') : say('Protocolo criado.'));
  };

  const saveEdit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const body = scheduleBody(data, editFrequency, false);
    const { id } = editing;
    void run(() => api.editProtocol(token, id, {
      itemId: editing.itemId,
      doseMg: Number(String(data.get('dose') ?? '').replace(',', '.')),
      phases: phasesOf(data),
      ...body,
    }), say('Protocolo atualizado.'));
  };

  const linkable = items.filter((item) => item.state === 'in_use');

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title={title}
        description={say('Protocolos do grupo. As doses do dia vêm dos protocolos ativos.')}
        actions={(
          <Button onClick={() => { setAdding(true); setError(null); }}>
            <Plus /> {say('Novo protocolo')}
          </Button>
        )}
      />
      {error && !adding && !editing ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          <p>{error}</p>
          {loadFailed ? <Button size="sm" variant="outline" onClick={() => { setError(null); void load(); }}>{say('Tentar de novo')}</Button> : null}
        </div>
      ) : null}
      {notice ? <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p> : null}
      <div className="flex gap-2">
        <Button type="button" size="sm" variant={mode === 'list' ? 'default' : 'outline'} onClick={() => setMode('list')}>{say('List')}</Button>
        <Button type="button" size="sm" variant={mode === 'week' ? 'default' : 'outline'} onClick={() => setMode('week')}>{say('Week')}</Button>
      </div>
      {mode === 'week' ? <AgendaWeek token={token} members={members} owner={owner} /> : null}

      {protocols === null && !loadFailed ? (
        <div role="status" aria-label={say('Carregando protocolos…')} className="space-y-2">
          <span className="sr-only">{say('Carregando protocolos…')}</span>
          {[0, 1, 2].map((row) => <Skeleton key={row} className="h-16 w-full rounded-lg" />)}
        </div>
      ) : null}
      {protocols !== null && protocols.length === 0 ? (
        <ListEmpty
          testId="empty-protocols"
          variant="agenda"
          title={say('Nenhum protocolo')}
          description={say('Crie um protocolo para um item em uso. As doses do dia passam a aparecer na tela Hoje.')}
        />
      ) : null}
      {protocols !== null && protocols.length > 0 ? (
        <Card>
          {/* Below md rows stack as cards with labelled cells; every action stays in view. */}
          <Table className="max-md:block max-md:min-w-0">
            <THead className="border-b border-border text-left text-xs uppercase tracking-wide text-subtle max-md:hidden"><TR><TH>{say('Produto')}</TH><TH>{say('Estado')}</TH><TH>{say('Dose')}</TH><TH>{say('Frequência')}</TH><TH>{say('Horários')}</TH><TH className="text-right">{say('Ações')}</TH></TR></THead>
            <TBody className="divide-y divide-border max-md:block [&>tr:nth-child(even)]:bg-elevated/30">
              {(protocols ?? []).map((protocol) => {
                const [variant, label] = stateBadge[protocol.state];
                const linked = items.find((item) => item.id === protocol.itemId);
                return (
                  <TR key={protocol.id} data-testid="protocol-row" className="max-md:block max-md:py-2">
                    <TD className="max-md:block max-md:py-1.5">
                      <p className="font-medium">{protocol.name}</p>
                      <p className="text-xs text-subtle">{protocol.memberEmail ?? '—'}{linked?.batch ? `${say(' · Lote ')}${linked.batch}` : ''}</p>
                      {members.length > 1 && protocol.state !== 'completed' ? (
                        <Choice
                          aria-label={`${say('Membro de ')}${protocol.name}`}
                          className="mt-1 h-8 w-full min-w-36 max-w-52 text-xs"
                          value={protocol.memberId ?? ''}
                          onChange={(event) => {
                            const memberId = event.currentTarget.value;
                            void run(() => api.assignMember(token, protocol.id, memberId), say('Membro do protocolo atualizado.'));
                          }}
                        >
                          {protocol.memberId === null ? <option value="">{say('Sem membro')}</option> : null}
                          {members.map((member) => (
                            <option key={member.id} value={member.id}>{member.name}</option>
                          ))}
                        </Choice>
                      ) : null}
                    </TD>
                    <TD className={stackCell} data-label={say('Estado')}>
                      <span className="flex flex-wrap gap-1.5">
                        <Badge variant={variant}>{label}</Badge>
                        {protocol.kind === 'ad-hoc' ? <Badge variant="outline">{say('Avulso')}</Badge> : null}
                      </span>
                      {protocol.endedOn ? <p className="mt-1 text-xs text-subtle" data-testid="ended-on">{say('Encerrado em')} {localDate(protocol.endedOn)}</p> : null}
                    </TD>
                    <TD className={`${stackCell}${' whitespace-nowrap font-mono tabular-nums'}`} data-label={say('Dose')}>{protocol.doseMg === null ? '—' : mg(protocol.doseMg)}</TD>
                    <TD className={stackCell} data-label={say('Frequência')}>{frequencyLabel(protocol)}</TD>
                    <TD className={`${stackCell}${' font-mono tabular-nums'}`} data-label={say('Horários')}>{protocol.times.join(' · ') || '—'}</TD>
                    <TD className="text-right max-md:block max-md:pt-2 max-md:text-left">
                      <div className="flex flex-wrap justify-end gap-1.5 max-md:justify-start">
                        {protocol.state !== 'completed' ? <Button size="sm" variant="secondary" onClick={() => { setEditing(protocol); setEditFrequency(protocol.frequency); setError(null); }}><Pencil /> {say('Editar')}</Button> : null}
                        {protocol.state === 'draft' ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => { void run(() => api.protocolState(token, protocol.id, 'resume'), say('Protocolo ativado.')); }}><Play /> {say('Ativar')}</Button> : null}
                        {protocol.state === 'active' ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => { void run(() => api.protocolState(token, protocol.id, 'pause'), say('Protocolo pausado.')); }}><Pause /> {say('Pausar')}</Button> : null}
                        {protocol.state === 'paused' ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => { void run(() => api.protocolState(token, protocol.id, 'resume'), say('Protocolo retomado.')); }}><Play /> {say('Retomar')}</Button> : null}
                        {protocol.state === 'active' || protocol.state === 'paused' ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming({ protocol, action: 'complete' })}><Check /> {say('Concluir')}</Button> : null}
                        {protocol.state === 'completed' ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => { void run(() => api.reuseProtocol(token, protocol.id), say('Rascunho criado a partir do protocolo concluído.')); }}>{say('Reutilizar')}</Button> : null}
                        <Button size="sm" variant="ghost" aria-label={`${say('Excluir ')}${protocol.name}`} disabled={busy} onClick={() => setConfirming({ protocol, action: 'delete' })}><Trash2 /> {say('Excluir')}</Button>
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </Card>
      ) : null}

      <Dialog open={adding} onClose={() => { setAdding(false); setError(null); }} title={say('Novo protocolo')} description={say('Um protocolo liga um item em uso a uma dose e a horários.')}>
        {linkable.length === 0 ? (
          <div data-testid="no-item-in-use" className="space-y-3 text-sm">
            <h3 className="font-semibold">{say('Nenhum item em uso')}</h3>
            <p className="text-muted">
              {items.length === 0
                ? say('Um protocolo precisa de um item do estoque aberto ou reconstituído. O estoque do grupo ainda está vazio: adicione um item primeiro.')
                : say('Um protocolo precisa de um item do estoque aberto ou reconstituído. Abra ou reconstitua um item no estoque para ligá-lo a um protocolo.')}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setAdding(false)}>{say('Fechar')}</Button>
              <Button type="button" onClick={() => navigate('/estoque')}>{say('Ir para o estoque')}</Button>
            </div>
          </div>
        ) : (
        <form onSubmit={add} className="space-y-4">
          {formError}
          <Field label={say('Item em uso')}>{(id) => (
            <Choice id={id} name="item" required defaultValue="">
              <option value="" disabled>{say('Escolha')}</option>
              {linkable.map((item) => <option key={item.id} value={item.id}>{item.productName}{item.batch ? `${say(' · Lote ')}${item.batch}` : ''}</option>)}
            </Choice>
          )}
          </Field>
          <Field label={say('Dose (mg)')}>{(id) => <Input id={id} name="dose" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" autoComplete="off" required />}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={say('Frequência')}>{(id) => (
              <Choice
                id={id}
                value={frequency}
                onChange={(event) => setFrequency(event.target.value as FrequencyName)}
              >
                {frequencyOptions.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </Choice>
            )}
            </Field>
            {weekdayFrequency(frequency) ? (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">{say('Dias (')}{requiredWeekdays(frequency)})</legend>
                {weekdays.map((name, index) => (
                  <label key={name} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="weekday" value={index} />
                    {name}
                  </label>
                ))}
              </fieldset>
            ) : null}
            <Field
              label={say('Intervalo (dias)')}
              hint={frequency === 'every_n_days'
                ? say('Entra na conta nesta frequência. Começa vazio.')
                : say('Só entra na conta em «A cada N dias».')}
            >
              {(id) => (
                <Input
                  id={id}
                  name="interval"
                  type="number"
                  min={1}
                  required={frequency === 'every_n_days'}
                />
              )}
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={say('Horário')}>{(id) => <TimeField id={id} name="first" required={frequency !== 'as_needed'} />}</Field>
            <Field label={say('Segundo horário')} hint={frequency === 'twice_a_day' ? say('Obrigatório nessa frequência.') : say('Opcional. Vazio não cria um segundo horário.')}>
              {(id) => <TimeField id={id} name="second" required={frequency === 'twice_a_day'} />}
            </Field>
          </div>
          <Field label={say('Janela da rotina')} hint={say('Opcional. Fixa as doses nesta janela; vazio usa o horário da dose.')}>{(id) => (
            <Choice id={id} name="window" defaultValue="">
              <option value="">{say('Pelo horário da dose')}</option>
              {windows.map((window) => (
                <option key={window.id} value={window.id}>{`${window.name} · ${window.startsAt}–${window.endsAt}`}</option>
              ))}
            </Choice>
          )}
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>{say('Cancelar')}</Button>
            <Button type="submit" name="intent" value="draft" variant="secondary" disabled={busy}>{say('Salvar como rascunho')}</Button>
            <Button type="submit" name="intent" value="active" disabled={busy}>{say('Salvar protocolo')}</Button>
          </div>
        </form>
        )}
      </Dialog>

      <Dialog open={editing !== null} onClose={() => { setEditing(null); setError(null); }} title={say('Editar protocolo')} description={say('Apagar o segundo horário deixa só o primeiro.')}>
        {editing ? (
          <form key={editing.id} onSubmit={saveEdit} className="space-y-4">
            {formError}
            <Field label={say('Dose (mg)')}>{(id) => <Input id={id} name="dose" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" autoComplete="off" required defaultValue={editing.doseMg ?? ''} />}</Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={say('Frequência')}>{(id) => (
                <Choice
                  id={id}
                  value={editFrequency}
                  onChange={(event) => setEditFrequency(event.target.value as FrequencyName)}
                >
                  {frequencyOptions.map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Choice>
              )}
              </Field>
              {weekdayFrequency(editFrequency) ? (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">{say('Dias (')}{requiredWeekdays(editFrequency)})</legend>
                  {weekdays.map((name, index) => (
                    <label key={name} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="weekday" value={index} defaultChecked={editing.weekdays.includes(index)} />
                      {name}
                    </label>
                  ))}
                </fieldset>
              ) : null}
              <Field
                label={say('Intervalo (dias)')}
                hint={editFrequency === 'every_n_days'
                  ? say('Entra na conta nesta frequência.')
                  : say('Só entra na conta em «A cada N dias».')}
              >
                {(id) => (
                  <Input
                    id={id}
                    name="interval"
                    type="number"
                    min={1}
                    required={editFrequency === 'every_n_days'}
                    defaultValue={editing.intervalDays ?? ''}
                  />
                )}
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={say('Horário')}>{(id) => (
                <TimeField
                  id={id}
                  name="first"
                  required={editFrequency !== 'as_needed'}
                  defaultValue={editing.times[0] ?? ''}
                />
              )}</Field>
              <Field label={say('Segundo horário')} hint={say('Vazio remove o segundo horário.')}>{(id) => <TimeField id={id} name="second" defaultValue={editing.times[1] ?? ''} />}</Field>
            </div>
            <fieldset className="space-y-2 rounded-lg border border-border p-3">
              <legend className="text-sm font-medium">{say('Titulação em fases')}</legend>
              <p className="text-xs text-muted">
                {say('A fase 1 vale até sua contagem de doses tomadas; depois vale a fase 2 até a data. Vazio mantém a dose única.')}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Field label={say('Fase 1 · quantidade (mg)')}>
                  {(id) => (
                    <Input
                      id={id}
                      name="phase1Dose"
                      inputMode="decimal"
                      pattern="[0-9]+([.,][0-9]+)?"
                      autoComplete="off"
                      defaultValue={editing.phases[0]?.doseMg ?? ''}
                    />
                  )}
                </Field>
                <Field label={say('Fase 1 · após N doses')}>
                  {(id) => (
                    <Input
                      id={id}
                      name="phase1Doses"
                      type="number"
                      min={1}
                      defaultValue={editing.phases[0]?.endAfterDoses ?? ''}
                    />
                  )}
                </Field>
                <Field label={say('Fase 2 · quantidade (mg)')}>
                  {(id) => (
                    <Input
                      id={id}
                      name="phase2Dose"
                      inputMode="decimal"
                      pattern="[0-9]+([.,][0-9]+)?"
                      autoComplete="off"
                      defaultValue={editing.phases[1]?.doseMg ?? ''}
                    />
                  )}
                </Field>
                <Field label={say('Fase 2 · até (data)')}>
                  {(id) => (
                    <DayField
                      id={id}
                      name="phase2Until"
                      defaultValue={editing.phases[1]?.endOn ?? ''}
                    />
                  )}
                </Field>
              </div>
            </fieldset>
            <Field label={say('Janela da rotina')} hint={say('Fixa as doses nesta janela; vazio volta a usar o horário da dose.')}>{(id) => (
              <Choice id={id} name="window" defaultValue={editing.windowId ?? ''}>
                <option value="">{say('Pelo horário da dose')}</option>
                {windows.map((window) => (
                  <option key={window.id} value={window.id}>{`${window.name} · ${window.startsAt}–${window.endsAt}`}</option>
                ))}
              </Choice>
            )}
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>{say('Cancelar')}</Button>
              <Button type="submit" disabled={busy}>{say('Salvar alterações')}</Button>
            </div>
          </form>
        ) : null}
      </Dialog>
      <ConfirmDialog
        open={confirming !== null}
        title={confirming?.action === 'delete' ? `${say('Excluir ')}${confirming.protocol.name}?` : `${say('Concluir ')}${confirming?.protocol.name ?? ''}?`}
        description={confirming?.action === 'delete'
          ? say('O protocolo e as doses futuras saem da agenda. Esta ação não pode ser desfeita.')
          : say('As doses futuras deixam de aparecer. O protocolo concluído pode ser reutilizado como rascunho.')}
        confirmLabel={confirming?.action === 'delete' ? say('Excluir') : say('Concluir')}
        destructive={confirming?.action === 'delete'}
        busy={busy}
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          if (!confirming) return;
          const { protocol, action } = confirming;
          void (action === 'delete'
            ? run(async () => { await api.deleteProtocol(token, protocol.id); return protocol; }, say('Protocolo excluído.'))
            : run(() => api.protocolState(token, protocol.id, 'complete'), say('Protocolo concluído.')));
        }}
      />
    </div>
  );
}
