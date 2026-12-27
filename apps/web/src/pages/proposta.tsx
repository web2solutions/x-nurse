import { type FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader, RichText,
} from '@x-nurse/ui';
import {
  adjustmentReasons, ApiFailure, type InventoryItem, type Proposal, type Protocol,
} from '@x-nurse/contracts';
import { TimeField } from '../fields';
import { Choice } from '../choice';
import { api } from '../api';
import { useSession } from '../session';
import { say, spoken, spokenTree } from '../say';

/**
 * 001/FR-026, AC-026.1, NFR-004: the person describes a protocol in free text and the app
 * proposes dose, unit, frequency, days, and time, listing what the text left ambiguous.
 * The proposal is parsed in process and never saved on its own — the first write happens
 * only when the person confirms, and it writes the confirmed fields and reason.
 */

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

const weekdays = spokenTree(['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']);

const reasonLabels: Record<(typeof adjustmentReasons)[number], string> = spoken({
  titration_up: 'Titulação para cima',
  titration_down: 'Titulação para baixo',
  side_effect: 'Efeito colateral',
  tolerance: 'Tolerância',
  optimization: 'Otimização',
  manual: 'Ajuste manual',
});

const ambiguityLabels: Record<string, string> = spoken({
  dose: 'a dose (o texto trouxe mais de um valor)',
  unit: 'a unidade (use mcg ou mg)',
  frequency: 'a frequência',
  time: 'o horário',
});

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
        setError(cause instanceof ApiFailure ? cause.message : say('Não foi possível interpretar o texto.'));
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
      setError(say('Informe a dose confirmada.'));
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
        setNotice(say('Protocolo salvo a partir da proposta.'));
        navigate('/protocolos');
      } catch (cause) {
        setError(cause instanceof ApiFailure ? cause.message : say('Não foi possível confirmar a proposta.'));
      }
    })();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={say('Assistente de protocolo')}
        description={say('Descreva o protocolo em texto livre. Nada é salvo até você confirmar a proposta.')}
      />
      <Card>
        <CardHeader><CardTitle>{say('Descrever')}</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={propose} className="space-y-4">
            <Field label={say('Descreva o protocolo')}>{(id) => (
              <RichText
                id={id}
                name="text"
                required
                rows={3}
                value={text}
                onChange={setText}
                placeholder={say('2 mg every monday at 8am')}
              />
            )}
            </Field>
            <Button type="submit" variant="secondary">{say('Propor')}</Button>
          </form>
        </CardContent>
      </Card>
      {proposal ? (
        <Card>
          <CardHeader><CardTitle>{say('Proposta')}</CardTitle></CardHeader>
          <CardContent>
            {proposal.ambiguities.length > 0 ? (
              <p role="alert" className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">
                {`${say('Ambiguidades: ')}${proposal.ambiguities
                  .map((name) => ambiguityLabels[name] ?? name).join('; ')}.`}
              </p>
            ) : null}
            {linkable.length === 0 ? (
              <div className="space-y-3">
                <p className="text-sm text-muted">
                  {say('A proposta precisa de um item em uso no estoque. Nada foi salvo.')}
                </p>
                <Button type="button" onClick={() => navigate('/estoque')}>{say('Ir para o estoque')}</Button>
              </div>
            ) : (
              <form onSubmit={confirm} className="space-y-4">
                <Field label={say('Item em uso')}>{(id) => (
                  <Choice id={id} name="item" required defaultValue="">
                    <option value="" disabled>{say('Escolha')}</option>
                    {linkable.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.productName}{item.batch ? `${say(' · Lote ')}${item.batch}` : ''}
                      </option>
                    ))}
                  </Choice>
                )}
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={say('Dose')}>{(id) => (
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
                  <Field label={say('Unidade')}>{(id) => (
                    <Choice id={id} name="unit" defaultValue={proposal.unit === 'mcg' ? 'mcg' : 'mg'}>
                      <option value="mcg">{'mcg'}</option>
                      <option value="mg">{'mg'}</option>
                    </Choice>
                  )}
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={say('Frequência')}>{(id) => (
                    <Choice
                      id={id}
                      name="frequency"
                      value={frequency}
                      onChange={(event) => setFrequency(event.target.value as FrequencyName)}
                    >
                      {frequencyOptions.map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </Choice>
                  )}
                  </Field>
                  {frequency === 'every_n_days' ? (
                    <Field label={say('Intervalo (dias)')}>{(id) => (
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
                    <legend className="text-sm font-medium">{say('Dias')}</legend>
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
                  <Field label={say('Horário')}>{(id) => (
                    <TimeField
                      id={id}
                      name="first"
                      required={frequency !== 'as_needed'}
                      defaultValue={proposal.time ?? ''}
                    />
                  )}
                  </Field>
                  {frequency === 'twice_a_day' ? (
                    <Field label={say('Segundo horário')}>{(id) => (
                      <TimeField id={id} name="second" required />
                    )}
                    </Field>
                  ) : null}
                  <Field label={say('Motivo da confirmação')}>{(id) => (
                    <Choice id={id} name="reason" defaultValue={'manual'}>
                      {adjustmentReasons.map((reason) => (
                        <option key={reason} value={reason}>{reasonLabels[reason]}</option>
                      ))}
                    </Choice>
                  )}
                  </Field>
                </div>
                <Field label={say('Nota do motivo (opcional)')}>{(id) => (
                  <Input id={id} name="reasonNote" maxLength={280} autoComplete="off" />
                )}
                </Field>
                <p className="text-xs text-muted">
                  {say('Ao confirmar, o protocolo é criado com estes campos e o motivo fica registrado no histórico de ajustes. Antes da confirmação, nada é gravado.')}
                </p>
                <div className="flex gap-2">
                  <Button type="submit">{say('Confirmar proposta')}</Button>
                  <Button type="button" variant="ghost" onClick={() => setProposal(null)}>{say('Descartar')}</Button>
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
