import { type FormEvent, useState } from 'react';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader,
} from '@x-nurse/ui';
import { api } from '../api';
import { MeasureBars } from '../measure-bars';
import { useSession } from '../session';

type End = {
  amountMg: string;
  vials: number;
  costUsd: string;
  priceUsed: 'primary' | 'second';
};

type Shown =
  | { kind: 'estimated'; notice: string; low: End; high: End }
  | { kind: 'omitted'; reason: string }
  | { kind: 'refused'; reason: string };

const reasons: Record<string, string> = {
  'missing-duration': 'Falta a duração. A estimativa não inventa um prazo.',
  'missing-dose': 'Falta a dose.',
  'unparsed-dose': 'A dose precisa de um número e uma unidade: mcg, mg, g ou UI.',
  'percent-dose': 'Uma dose em porcentagem fica de fora.',
  'unparsed-frequency': 'A frequência não está na lista que a conta lê.',
  'missing-vial': 'Falta o frasco, com número e unidade (mcg, mg ou g).',
  'missing-price': 'Falta o preço. A estimativa não inventa um valor.',
  'unconverted-iu': 'UI só entra para somatropina, HGH 191 e ocitocina.',
  'too-many-vials': 'A conta passa de 800 frascos e é recusada.',
};

const doseChoices = ['250 mcg', '500 mcg', '1 mg'];
const frequencyChoices = ['diária', 'duas vezes ao dia', 'dia sim dia não', 'semanal', '3 vezes por semana'];
const durationChoices = ['7 dias', '28 dias', '4 semanas', '1 mês'];
const vialChoices = ['2 mg', '5 mg', '10 mg'];

function Choices({ options, onPick }: { options: string[]; onPick: (value: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onPick(option)}
          className="min-h-8 rounded-full border border-border px-2.5 text-xs font-medium transition hover:border-accent"
        >
          {option}
        </button>
      ))}
    </div>
  );
}

function line(end: End): string {
  return `${end.amountMg} mg · ${end.vials} frascos · ${end.costUsd} USD`;
}

/** A labeled estimate stored on the member. It is not a dose, an offer, or an order (XNU-114). */
export function EstimatePage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [dose, setDose] = useState('');
  const [frequency, setFrequency] = useState('');
  const [duration, setDuration] = useState('');
  const [vial, setVial] = useState('');
  const [reconstituted, setReconstituted] = useState('');
  const [price, setPrice] = useState('');
  const [second, setSecond] = useState('');
  const [compound, setCompound] = useState('');
  const [shown, setShown] = useState<Shown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const priceText = String(data.get('price') ?? '').trim();
    const secondText = String(data.get('second') ?? '').trim();
    setError(null);
    try {
      const result = await api.cycleEstimate(token, {
        doseText: String(data.get('dose') ?? ''),
        frequencyText: String(data.get('frequency') ?? ''),
        durationText: String(data.get('duration') ?? ''),
        vialText: String(data.get('vial') ?? ''),
        reconstitutedText: String(data.get('reconstituted') ?? '') || null,
        priceUsd: priceText === '' ? null : Number(priceText.replace(',', '.')),
        secondPriceUsd: secondText === '' ? null : Number(secondText.replace(',', '.')),
        compoundName: String(data.get('compound') ?? '') || null,
      });
      if (result.status === 'estimated') {
        setShown({
          kind: 'estimated', notice: result.notice, low: result.low, high: result.high,
        });
        return;
      }
      const reason = reasons[result.reason] ?? result.reason;
      setShown({ kind: result.status, reason });
    } catch {
      setError('Não foi possível calcular.');
    }
  };
  const lowMg = shown?.kind === 'estimated' ? Number(shown.low.amountMg) : 0;
  const highMg = shown?.kind === 'estimated' ? Number(shown.high.amountMg) : 0;
  const lowCost = shown?.kind === 'estimated' ? Number(shown.low.costUsd) : 0;
  const highCost = shown?.kind === 'estimated' ? Number(shown.high.costUsd) : 0;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Estimativa de ciclo"
        description="Você informa dose, frequência, duração, frasco e preço. A conta devolve uma faixa de massa, frascos e custo. Não grava dose, não oferece produto e não abre pedido."
      />
      <Card>
        <CardHeader><CardTitle>O que entra na conta</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={(event) => { void submit(event); }} className="space-y-5">
            <Field label="Composto" hint="Só muda a conta quando a dose está em UI.">
              {(id) => (
                <Input id={id} name="compound" value={compound} autoComplete="off" onChange={(event) => setCompound(event.target.value)} />
              )}
            </Field>
            <div className="space-y-2">
              <Field label="Dose" hint="Número e unidade juntos: mcg, mg, g ou UI. Uma faixa usa hífen, como 250-500 mcg.">
                {(id) => (
                  <Input id={id} name="dose" placeholder="500 mcg" value={dose} autoComplete="off" onChange={(event) => setDose(event.target.value)} />
                )}
              </Field>
              <Choices options={doseChoices} onPick={setDose} />
            </div>
            <div className="space-y-2">
              <Field label="Frequência" hint="A conta lê: diária, duas vezes ao dia, três vezes ao dia, dia sim dia não, semanal, duas vezes por semana, ou de 1 a 7 vezes por semana.">
                {(id) => (
                  <Input id={id} name="frequency" placeholder="diária" value={frequency} autoComplete="off" onChange={(event) => setFrequency(event.target.value)} />
                )}
              </Field>
              <Choices options={frequencyChoices} onPick={setFrequency} />
            </div>
            <div className="space-y-2">
              <Field label="Duração" hint="Número e unidade: dias, semanas ou meses. Uma faixa usa hífen, como 4-8 semanas. Mês conta 30 dias.">
                {(id) => (
                  <Input id={id} name="duration" placeholder="28 dias" value={duration} autoComplete="off" onChange={(event) => setDuration(event.target.value)} />
                )}
              </Field>
              <Choices options={durationChoices} onPick={setDuration} />
            </div>
            <div className="space-y-2">
              <Field label="Frasco" hint="Conteúdo de um frasco, com unidade: mcg, mg ou g.">
                {(id) => (
                  <Input id={id} name="vial" placeholder="10 mg" value={vial} autoComplete="off" onChange={(event) => setVial(event.target.value)} />
                )}
              </Field>
              <Choices options={vialChoices} onPick={setVial} />
            </div>
            <Field label="Reconstituído" hint="Opcional. Se este peso ficar a até 8% do frasco, a conta usa ele. Fora disso, usa o frasco.">
              {(id) => (
                <Input id={id} name="reconstituted" value={reconstituted} autoComplete="off" onChange={(event) => setReconstituted(event.target.value)} />
              )}
            </Field>
            <Field label="Preço (USD)" hint="Preço de um frasco, em dólares. Sem este valor a estimativa não sai.">
              {(id) => (
                <Input id={id} name="price" inputMode="decimal" value={price} autoComplete="off" onChange={(event) => setPrice(event.target.value)} />
              )}
            </Field>
            <Field label="Segundo preço (USD)" hint="Opcional. Entra a partir de 10 frascos, e só se for menor que o primeiro.">
              {(id) => (
                <Input id={id} name="second" inputMode="decimal" value={second} autoComplete="off" onChange={(event) => setSecond(event.target.value)} />
              )}
            </Field>
            <div className="flex justify-end"><Button type="submit">Estimar</Button></div>
          </form>
        </CardContent>
      </Card>
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      {shown?.kind === 'estimated' ? (
        <Card>
          <CardHeader><CardTitle>Faixa calculada</CardTitle></CardHeader>
          <CardContent className="space-y-4 text-sm">
            <MeasureBars
              caption="Massa no período"
              scale={Math.max(lowMg, highMg)}
              items={[
                {
                  key: 'low', label: 'Faixa baixa', value: lowMg, text: `${shown.low.amountMg} mg`,
                },
                {
                  key: 'high', label: 'Faixa alta', value: highMg, text: `${shown.high.amountMg} mg`,
                },
              ]}
            />
            <MeasureBars
              caption="Frascos"
              scale={Math.max(shown.low.vials, shown.high.vials)}
              items={[
                {
                  key: 'low', label: 'Faixa baixa', value: shown.low.vials, text: `${shown.low.vials} frascos`,
                },
                {
                  key: 'high', label: 'Faixa alta', value: shown.high.vials, text: `${shown.high.vials} frascos`,
                },
              ]}
            />
            <MeasureBars
              caption="Custo"
              scale={Math.max(lowCost, highCost)}
              items={[
                {
                  key: 'low', label: 'Faixa baixa', value: lowCost, text: `${shown.low.costUsd} USD`,
                },
                {
                  key: 'high', label: 'Faixa alta', value: highCost, text: `${shown.high.costUsd} USD`,
                },
              ]}
            />
            <p data-testid="estimate-low">{`Faixa baixa: ${line(shown.low)}`}</p>
            <p data-testid="estimate-high">{`Faixa alta: ${line(shown.high)}`}</p>
            {shown.low.priceUsed === 'second' || shown.high.priceUsed === 'second' ? (
              <p>Pelo menos uma faixa usou o segundo preço: 10 frascos ou mais, e ele é o menor.</p>
            ) : null}
            <p>Isto não é a sua dose, não é uma oferta e não altera o que está no estoque.</p>
            <p className="text-subtle">{shown.notice}</p>
          </CardContent>
        </Card>
      ) : null}
      {shown && shown.kind !== 'estimated' ? <p role="status">{shown.reason}</p> : null}
    </div>
  );
}
