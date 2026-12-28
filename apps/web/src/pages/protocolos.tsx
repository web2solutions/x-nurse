import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, Field, Input, PageHeader,
} from '@x-nurse/ui';
import {
  ApiFailure, adjustmentReasons, type Adjustment, type Adherence, type Member, type Protocol,
} from '@x-nurse/contracts';
import { DayField, TimeField } from '../fields';
import { Choice } from '../choice';
import { api } from '../api';
import { useSession } from '../session';
import { ListEmpty } from '../empty';
import { say, spoken, spokenTree } from '../say';
import { FormatLocale } from '../format';

const weekdays = spokenTree(['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']);

const stateBadge = spokenTree({
  draft: ['secondary', 'Rascunho'],
  active: ['default', 'Ativo'],
  paused: ['warning', 'Pausado'],
  completed: ['secondary', 'Concluído'],
} as const);

const reasonLabels: Record<(typeof adjustmentReasons)[number], string> = spoken({
  titration_up: 'Titulação para cima',
  titration_down: 'Titulação para baixo',
  side_effect: 'Efeito colateral',
  tolerance: 'Tolerância',
  optimization: 'Otimização',
  manual: 'Ajuste manual',
});

const frequencyLabels: Record<string, string> = spoken({
  daily: 'Diária',
  twice_a_day: 'Duas vezes ao dia',
  weekly: 'Semanal',
  every_two_weeks: 'A cada duas semanas',
  alternate_days: 'Dias alternados',
  every_n_days: 'A cada N dias',
  as_needed: 'Quando necessário',
  '2_per_week': '2 vezes por semana',
  '3_per_week': '3 vezes por semana',
  '4_per_week': '4 vezes por semana',
  '5_per_week': '5 vezes por semana',
  '6_per_week': '6 vezes por semana',
});

const refusals: Record<string, string> = spoken({
  owner_only: 'Somente o dono do grupo gerencia os protocolos.',
  not_editable: 'Um protocolo concluído não volta a ser editado.',
  state_unchanged: 'O protocolo já está neste estado.',
  validation_failed: 'Revise os campos.',
  unauthorized: 'Sua sessão terminou. Entre de novo.',
  not_found: 'O protocolo não existe mais.',
  cycle_open: 'Este membro já tem um ciclo aberto deste produto.',
});

const failure = (error: unknown) => (
  refusals[error instanceof ApiFailure ? error.code : ''] ?? say('Não foi possível concluir. Tente de novo.')
);

const localDate = (day: string) => day.split('-').reverse().join('/');

const mg = (value: number) => `${value.toLocaleString(FormatLocale.tag(), { maximumFractionDigits: 3 })} mg`;

const frequencyLabel = (protocol: Protocol) => {
  const name = frequencyLabels[protocol.frequency] ?? protocol.frequency;
  const days = protocol.weekdays.map((day) => weekdays[day] ?? '').filter((day) => day !== '');
  if (days.length > 0) {
    return `${name} · ${days.join(', ')}`;
  }
  if (protocol.intervalDays !== null) {
    return `${name} · ${protocol.intervalDays} dias`;
  }
  return name;
};

type Detail = {
  protocol: Protocol;
  adherence: Adherence | null;
  adjustments: Adjustment[];
};

/** The group's protocols with detail, adherence, and adjustments (012/FR-001..FR-004). */
export function ProtocolsPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [protocols, setProtocols] = useState<Protocol[] | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [editingDose, setEditingDose] = useState(false);
  const [copying, setCopying] = useState<Protocol | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [list, people] = await Promise.all([
      api.protocols(token),
      api.members(token).catch(() => [] as Member[]),
    ]);
    setProtocols(list);
    setMembers(people);
  }, [token]);

  useEffect(() => {
    let current = true;
    api.protocols(token)
      .then((list) => { if (current) setProtocols(list); })
      .catch((problem: unknown) => { if (current) setError(failure(problem)); });
    api.members(token).then((people) => { if (current) setMembers(people); }).catch(() => {});
    return () => { current = false; };
  }, [token]);

  const memberName = (protocol: Protocol) => {
    const found = members.find((member) => member.id === protocol.memberId);
    return found?.name ?? protocol.memberEmail ?? say('Grupo');
  };

  const run = (action: Promise<unknown>, message: string) => {
    setError(null);
    setNotice(null);
    action.then(async () => {
      setNotice(message);
      await load();
    }, (problem: unknown) => setError(failure(problem)));
  };

  const open = (protocol: Protocol) => {
    setError(null);
    setEditingDose(false);
    Promise.all([
      api.protocolAdherence(token, protocol.id).catch(() => null),
      api.protocolAdjustments(token, protocol.id).catch(() => [] as Adjustment[]),
    ]).then(([adherence, adjustments]) => {
      setDetail({ protocol, adherence, adjustments });
    });
  };

  const saveDetail = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detail) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const plannedEnd = String(data.get('plannedEnd') ?? '');
    setError(null);
    api.saveProtocolDetail(token, detail.protocol.id, {
      description: String(data.get('description') ?? ''),
      notes: String(data.get('notes') ?? '') || null,
      plannedEnd: plannedEnd === '' ? null : plannedEnd,
    }).then(async (protocol) => {
      setDetail({ ...detail, protocol });
      setNotice(say('Detalhes salvos.'));
      await load();
    }, (problem: unknown) => setError(failure(problem)));
  };

  const saveDose = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detail) {
      return;
    }
    const { protocol } = detail;
    const data = new FormData(event.currentTarget);
    setError(null);
    api.editProtocol(token, protocol.id, {
      itemId: protocol.itemId,
      doseMg: Number(data.get('doseMg') ?? 0),
      frequency: protocol.frequency,
      weekday: protocol.weekday,
      weekdays: protocol.weekdays,
      intervalDays: protocol.intervalDays,
      times: protocol.times.length > 0 ? protocol.times : [String(data.get('time') ?? '')],
      reason: String(data.get('reason') ?? '') as (typeof adjustmentReasons)[number],
      reasonNote: String(data.get('reasonNote') ?? '') || null,
    }).then(async (saved) => {
      const adjustments = await api.protocolAdjustments(token, saved.id).catch(() => []);
      setDetail({ ...detail, protocol: saved, adjustments });
      setEditingDose(false);
      setNotice(say('Dose atualizada e ajuste registrado.'));
      await load();
    }, (problem: unknown) => setError(failure(problem)));
  };

  const shown = (protocols ?? []).filter((protocol) => filter === 'all' || protocol.state === filter);

  const saveCopy = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!copying) {
      return;
    }
    const memberId = String(new FormData(event.currentTarget).get('memberId') ?? '');
    const name = members.find((member) => member.id === memberId)?.name ?? 'membro';
    setError(null);
    setNotice(null);
    api.copyProtocol(token, copying.id, memberId).then(async () => {
      setCopying(null);
      setNotice(`${say('Configuração copiada para ')}${name}.`);
      await load();
    }, (problem: unknown) => setError(failure(problem)));
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={say('Protocolos')}
        description={say('Cada protocolo do grupo, com adesão, detalhes e ajustes de dose.')}
      />
      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p>
      ) : null}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle>{say('Protocolos do grupo')}</CardTitle>
          <Field label={say('Filtrar por estado')}>
            {(id) => (
              <Choice id={id} value={filter} onChange={(event) => setFilter(event.target.value)}>
                <option value="all">{say('Todos')}</option>
                <option value="draft">{say('Rascunho')}</option>
                <option value="active">{say('Ativo')}</option>
                <option value="paused">{say('Pausado')}</option>
                <option value="completed">{say('Concluído')}</option>
              </Choice>
            )}
          </Field>
        </CardHeader>
        <CardContent>
          {protocols !== null && shown.length === 0 ? (
            <ListEmpty
              variant="agenda"
              title={say('Nenhum protocolo aqui')}
              description={say('Crie protocolos na Agenda; eles aparecem nesta lista.')}
              testId="protocols-empty"
            />
          ) : null}
          <ul className="space-y-2">
            {shown.map((protocol) => {
              const [variant, label] = stateBadge[protocol.state];
              return (
                <li
                  key={protocol.id}
                  data-testid="protocol-row"
                  className="flex flex-col gap-2 rounded-lg border border-border p-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {protocol.name}
                      <Badge variant={variant}>{label}</Badge>
                      {protocol.kind === 'ad-hoc' ? <Badge variant="secondary">{say('Sob demanda')}</Badge> : null}
                    </p>
                    <p className="text-xs text-muted">
                      {memberName(protocol)}
                      {protocol.doseMg !== null ? ` · ${mg(protocol.doseMg)}` : ''}
                      {` · ${frequencyLabel(protocol)}`}
                      {protocol.times.length > 0 ? ` · ${protocol.times.join(say(' e '))}` : ''}
                    </p>
                    <p className="text-xs text-muted">
                      {say('Início')} {localDate(protocol.startedOn)}
                      {protocol.plannedEnd ? `${say(' · fim planejado ')}${localDate(protocol.plannedEnd)}` : ''}
                      {protocol.endedOn ? `${say(' · encerrado ')}${localDate(protocol.endedOn)}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => open(protocol)}>{say('Detalhes')}</Button>
                    {protocol.state === 'draft' || protocol.state === 'paused' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => run(api.protocolState(token, protocol.id, 'resume'), say('Protocolo ativado.'))}
                      >
                        {say('Ativar')}
                      </Button>
                    ) : null}
                    {protocol.state === 'active' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => run(api.protocolState(token, protocol.id, 'pause'), say('Protocolo pausado.'))}
                      >
                        {say('Pausar')}
                      </Button>
                    ) : null}
                    {protocol.state === 'active' || protocol.state === 'paused' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => run(api.protocolState(token, protocol.id, 'complete'), say('Protocolo concluído.'))}
                      >
                        {say('Concluir')}
                      </Button>
                    ) : null}
                    {protocol.state === 'active' || protocol.state === 'paused' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => { setError(null); setCopying(protocol); }}
                      >
                        {say('Copiar')}
                      </Button>
                    ) : null}
                    {protocol.state === 'completed' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => run(api.reuseProtocol(token, protocol.id), say('Novo rascunho criado.'))}
                      >
                        {say('Reusar')}
                      </Button>
                    ) : null}
                    {protocol.state !== 'completed' ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => run(api.deleteProtocol(token, protocol.id), say('Protocolo removido.'))}
                      >
                        {say('Excluir')}
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
      {detail ? (
        <Dialog open onClose={() => setDetail(null)} title={detail.protocol.name}>
          <div className="space-y-4">
            {detail.adherence ? (
              <section data-testid="protocol-adherence" className="rounded-lg border border-border p-3">
                <h3 className="text-sm font-semibold">{say('Adesão dos últimos 30 dias')}</h3>
                <p className="mt-1 text-sm text-muted">
                  {`${detail.adherence.scheduled}${say(' programadas · ')}${detail.adherence.taken}${say(' tomadas · ')}`}
                  {`${detail.adherence.skipped}${say(' puladas · ')}${detail.adherence.percentage}${say('% de adesão')}`}
                </p>
                {detail.adherence.daysLeft !== null ? (
                  <p className="text-sm text-muted">
                    {`${say('O item ligado dura cerca de ')}${detail.adherence.daysLeft}${say(' dias nesta dose.')}`}
                  </p>
                ) : null}
              </section>
            ) : null}
            <form onSubmit={saveDetail} className="space-y-3">
              <Field label={say('Descrição')}>
                {(id) => (
                  <Input
                    id={id}
                    name="description"
                    maxLength={500}
                    defaultValue={detail.protocol.description}
                    disabled={detail.protocol.state === 'completed'}
                  />
                )}
              </Field>
              <Field label={say('Notas')}>
                {(id) => (
                  <Input
                    id={id}
                    name="notes"
                    maxLength={1000}
                    defaultValue={detail.protocol.notes ?? ''}
                    disabled={detail.protocol.state === 'completed'}
                  />
                )}
              </Field>
              <Field label={say('Fim planejado')}>
                {(id) => (
                  <DayField
                    id={id}
                    name="plannedEnd"
                    defaultValue={detail.protocol.plannedEnd ?? ''}
                    disabled={detail.protocol.state === 'completed'}
                  />
                )}
              </Field>
              {detail.protocol.state !== 'completed' ? (
                <Button type="submit" size="sm">{say('Salvar detalhes')}</Button>
              ) : null}
            </form>
            <section>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{say('Ajustes de dose')}</h3>
                {detail.protocol.state === 'active' || detail.protocol.state === 'paused' ? (
                  <Button size="sm" variant="outline" onClick={() => setEditingDose(!editingDose)}>
                    {say('Editar dose')}
                  </Button>
                ) : null}
              </div>
              {editingDose ? (
                <form onSubmit={saveDose} className="mt-2 space-y-3 rounded-lg border border-border p-3">
                  <Field label={say('Nova dose (mg)')}>
                    {(id) => (
                      <Input
                        id={id}
                        name="doseMg"
                        type="number"
                        step="any"
                        min="0"
                        required
                        defaultValue={detail.protocol.doseMg ?? ''}
                      />
                    )}
                  </Field>
                  <Field label={say('Motivo')}>
                    {(id) => (
                      <Choice id={id} name="reason" required defaultValue="">
                        <option value="" disabled>{say('Escolha')}</option>
                        {adjustmentReasons.map((reason) => (
                          <option key={reason} value={reason}>{reasonLabels[reason]}</option>
                        ))}
                      </Choice>
                    )}
                  </Field>
                  <Field label={say('Nota do ajuste')}>
                    {(id) => <Input id={id} name="reasonNote" maxLength={280} />}
                  </Field>
                  {detail.protocol.times.length === 0 ? (
                    <Field label={say('Horário da dose')}>
                      {(id) => <TimeField id={id} name="time" required />}
                    </Field>
                  ) : null}
                  <Button type="submit" size="sm">{say('Salvar dose')}</Button>
                </form>
              ) : null}
              {detail.adjustments.length === 0 ? (
                <p className="mt-2 text-sm text-muted">{say('Nenhum ajuste registrado ainda.')}</p>
              ) : (
                <ul className="mt-2 space-y-2" data-testid="adjustment-list">
                  {detail.adjustments.map((adjustment) => (
                    <li key={adjustment.id} className="rounded-lg border border-border p-2 text-sm">
                      <p className="font-medium">
                        {adjustment.previousDoseMg !== null && adjustment.newDoseMg !== null
                          ? `${mg(adjustment.previousDoseMg)} → ${mg(adjustment.newDoseMg)}`
                          : say('Frequência alterada')}
                        {` · ${reasonLabels[adjustment.reason]}`}
                      </p>
                      <p className="text-xs text-muted">
                        {`${say('Vale desde ')}${localDate(adjustment.effectiveOn)}`}
                        {adjustment.note ? ` · ${adjustment.note}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </Dialog>
      ) : null}
      {copying ? (
        <Dialog open onClose={() => setCopying(null)} title={`${say('Copiar ')}${copying.name}`}>
          <form onSubmit={saveCopy} className="space-y-3">
            <Field label={say('Copiar a configuração para')}>
              {(id) => (
                <Choice id={id} name="memberId" required defaultValue="">
                  <option value="" disabled>{say('Escolha o membro')}</option>
                  {members
                    .filter((member) => member.id !== copying.memberId)
                    .map((member) => (
                      <option key={member.id} value={member.id}>{member.name}</option>
                    ))}
                </Choice>
              )}
            </Field>
            <p className="text-sm text-muted">
              {say('Dose, frequência, dias e horários vão junto. Depois da cópia cada membro mantém a própria dose.')}
            </p>
            <Button type="submit" size="sm">{say('Copiar configuração')}</Button>
          </form>
        </Dialog>
      ) : null}
    </div>
  );
}
