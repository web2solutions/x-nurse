import { type FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader, Select, Textarea,
} from '@x-nurse/ui';
import {
  adjustmentReasons, ApiFailure, type InventoryItem, type Proposal, type Protocol,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useSession } from '../session';

/**
 * 001/FR-026, AC-026.1, NFR-004: the person describes a protocol in free text and the app
 * proposes dose, unit, frequency, days, and time, listing what the text left ambiguous.
 * The proposal is parsed in process and never saved on its own — the first write happens
 * only when the person confirms, and it writes the confirmed fields and reason.
 */

const frequencyOptions = [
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
] as const;

type FrequencyName = (typeof frequencyOptions)[number][0];

const weekdayFrequency = (frequency: string) => frequency === 'weekly'
  || frequency === 'every_two_weeks'
  || /^[2-6]_per_week$/u.test(frequency);

const weekdays = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

const reasonLabels: Record<(typeof adjustmentReasons)[number], string> = {
  titration_up: 'Titulação para cima',
  titration_down: 'Titulação para baixo',
  side_effect: 'Efeito colateral',
  tolerance: 'Tolerância',
  optimization: 'Otimização',
  manual: 'Ajuste manual',
};

const ambiguityLabels: Record<string, string> = {
  dose: 'a dose (o texto trouxe mais de um valor)',
  unit: 'a unidade (use mcg ou mg)',
  frequency: 'a frequência',
  time: 'o horário',
};

export function ProposalPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const navigate = useNavigate();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [text, setText] = useState('');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [frequency, setFrequency] = useState<FrequencyName>('daily');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api.inventory(token, false)
      .then((stock) => { if (current) { setItems(stock.filter((item) => item.state === 'in_use')); } })
      .catch(() => {});
    api.protocols(token)
      .then((list) => { if (current) { setProtocols(list); } })
      .catch(() => {});
    return () => { current = false; };
  }, [token]);

  const linkable = items.filter((item) => item.productId !== null);

  const propose = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    // The text is parsed on our own backend (in process, no outside model) and nothing is
    // saved — the proposal exists only in the answer (001/NFR-004).
    void (async () => {
      try {
        const parsed = await api.proposeProtocol(token, text);
        setProposal(parsed);
        setFrequency(parsed.frequency ?? 'daily');
      } catch (cause) {
        setError(cause instanceof ApiFailure ? cause.message : 'Não foi possível interpretar o texto.');
      }
    })();
  };

  const confirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!proposal) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const rawDose = String(data.get('dose') ?? '').replace(',', '.');
    const dose = Number(rawDose);
    const unit = String(data.get('unit') ?? 'mg');
    const chosen = data.getAll('weekday').map((value) => Number(value));
    const interval = Number(data.get('interval'));
    const first = String(data.get('first') ?? '').trim();
    const second = String(data.get('second') ?? '').trim();
    const times = [first, second].filter((value) => value !== '');
    const reason = String(data.get('reason') ?? 'manual') as (typeof adjustmentReasons)[number];
    const reasonNote = String(data.get('reasonNote') ?? '').trim();
    if (!Number.isFinite(dose) || dose <= 0) {
      setError('Informe a dose confirmada.');
      return;
    }
    setError(null);
    // Stock is tracked in milligrams; a confirmed microgram dose converts (FR-026 dose+unit).
    const doseMg = unit === 'mcg' ? dose / 1000 : dose;
    const itemId = String(data.get('item') ?? '');
    // 001/FR-026: an item already in use has its open cycle (the ad-hoc one included), so the
    // confirmed proposal adjusts that protocol with the reason; an item with no open cycle
    // receives the new protocol, keeping the reason as its first adjustment.
    const open = protocols.find((row) => row.itemId === itemId && row.state !== 'completed') ?? null;
    const body = {
      itemId,
      doseMg,
      frequency,
      times,
      weekdays: weekdayFrequency(frequency) ? chosen : [],
      weekday: weekdayFrequency(frequency) ? (chosen[0] ?? null) : null,
      intervalDays: frequency === 'every_n_days' && Number.isInteger(interval) && interval >= 1
        ? interval
        : null,
      reason,
      reasonNote: reasonNote === '' ? null : reasonNote,
    };
    void (async () => {
      try {
        if (open) {
          await api.editProtocol(token, open.id, body);
        } else {
          await api.addProtocol(token, body);
        }
        setNotice('Protocolo salvo a partir da proposta.');
        navigate('/protocolos');
      } catch (cause) {
        setError(cause instanceof ApiFailure ? cause.message : 'Não foi possível confirmar a proposta.');
      }
    })();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assistente de protocolo"
        description="Descreva o protocolo em texto livre. Nada é salvo até você confirmar a proposta."
      />
      <Card>
        <CardHeader><CardTitle>Descrever</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={propose} className="space-y-4">
            <Field label="Descreva o protocolo">{(id) => (
              <Textarea
                id={id}
                name="text"
                required
                rows={3}
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="2 mg every monday at 8am"
              />
            )}
            </Field>
            <Button type="submit" variant="secondary">Propor</Button>
          </form>
        </CardContent>
      </Card>
      {proposal ? (
        <Card>
          <CardHeader><CardTitle>Proposta</CardTitle></CardHeader>
          <CardContent>
            {proposal.ambiguities.length > 0 ? (
              <p role="alert" className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">
                {`Ambiguidades: ${proposal.ambiguities
                  .map((name) => ambiguityLabels[name] ?? name).join('; ')}.`}
              </p>
            ) : null}
            {linkable.length === 0 ? (
              <div className="space-y-3">
                <p className="text-sm text-muted">
                  A proposta precisa de um item em uso no estoque. Nada foi salvo.
                </p>
                <Button type="button" onClick={() => navigate('/estoque')}>Ir para o estoque</Button>
              </div>
            ) : (
              <form onSubmit={confirm} className="space-y-4">
                <Field label="Item em uso">{(id) => (
                  <Select id={id} name="item" required defaultValue="">
                    <option value="" disabled>Escolha</option>
                    {linkable.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.productName}{item.batch ? ` · Lote ${item.batch}` : ''}
                      </option>
                    ))}
                  </Select>
                )}
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Dose">{(id) => (
                    <Input
                      id={id}
                      name="dose"
                      inputMode="decimal"
                      pattern="[0-9]+([.,][0-9]+)?"
                      autoComplete="off"
                      required
                      defaultValue={proposal.dose ?? ''}
                    />
                  )}
                  </Field>
                  <Field label="Unidade">{(id) => (
                    <Select id={id} name="unit" defaultValue={proposal.unit === 'mcg' ? 'mcg' : 'mg'}>
                      <option value="mcg">mcg</option>
                      <option value="mg">mg</option>
                    </Select>
                  )}
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Frequência">{(id) => (
                    <Select
                      id={id}
                      name="frequency"
                      value={frequency}
                      onChange={(event) => setFrequency(event.target.value as FrequencyName)}
                    >
                      {frequencyOptions.map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </Select>
                  )}
                  </Field>
                  {frequency === 'every_n_days' ? (
                    <Field label="Intervalo (dias)">{(id) => (
                      <Input
                        id={id}
                        name="interval"
                        inputMode="numeric"
                        autoComplete="off"
                        defaultValue={proposal.intervalDays ?? ''}
                      />
                    )}
                    </Field>
                  ) : null}
                </div>
                {weekdayFrequency(frequency) ? (
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Dias</legend>
                    {weekdays.map((name, index) => (
                      <label key={name} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="weekday"
                          value={index}
                          defaultChecked={proposal.weekdays.includes(index)}
                        />
                        {name}
                      </label>
                    ))}
                  </fieldset>
                ) : null}
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Horário">{(id) => (
                    <Input
                      id={id}
                      name="first"
                      type="time"
                      required={frequency !== 'as_needed'}
                      defaultValue={proposal.time ?? ''}
                    />
                  )}
                  </Field>
                  {frequency === 'twice_a_day' ? (
                    <Field label="Segundo horário">{(id) => (
                      <Input id={id} name="second" type="time" required />
                    )}
                    </Field>
                  ) : null}
                  <Field label="Motivo da confirmação">{(id) => (
                    <Select id={id} name="reason" defaultValue="manual">
                      {adjustmentReasons.map((reason) => (
                        <option key={reason} value={reason}>{reasonLabels[reason]}</option>
                      ))}
                    </Select>
                  )}
                  </Field>
                </div>
                <Field label="Nota do motivo (opcional)">{(id) => (
                  <Input id={id} name="reasonNote" maxLength={280} autoComplete="off" />
                )}
                </Field>
                <p className="text-xs text-muted">
                  Ao confirmar, o protocolo é criado com estes campos e o motivo fica registrado
                  no histórico de ajustes. Antes da confirmação, nada é gravado.
                </p>
                <div className="flex gap-2">
                  <Button type="submit">Confirmar proposta</Button>
                  <Button type="button" variant="ghost" onClick={() => setProposal(null)}>Descartar</Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
    </div>
  );
}
