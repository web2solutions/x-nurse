import { type FormEvent, useState } from 'react';
import { Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader } from '@x-nurse/ui';
import { api } from '../api';
import { useSession } from '../session';

type Shown =
  | { kind: 'estimated'; notice: string; low: string; high: string }
  | { kind: 'omitted'; reason: string }
  | { kind: 'refused'; reason: string };

const reasons: Record<string, string> = {
  'missing-duration': 'Falta a duração. A estimativa não inventa um prazo.',
  'missing-dose': 'Falta a dose.',
  'unparsed-dose': 'A dose não pôde ser lida.',
  'percent-dose': 'Uma dose em porcentagem fica de fora.',
  'unparsed-frequency': 'A frequência não pôde ser lida.',
  'missing-vial': 'Falta o frasco.',
  'missing-price': 'Falta o preço. A estimativa não inventa um valor.',
  'unconverted-iu': 'UI só entra para somatropina, HGH 191 e ocitocina.',
  'too-many-vials': 'A conta passa de 800 frascos e é recusada.',
};

/** A labeled estimate stored on the member. It is not a dose, an offer, or an order (XNU-114). */
export function EstimatePage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [shown, setShown] = useState<Shown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const price = String(data.get('price') ?? '').trim();
    const second = String(data.get('second') ?? '').trim();
    setError(null);
    try {
      const result = await api.cycleEstimate(token, {
        doseText: String(data.get('dose') ?? ''),
        frequencyText: String(data.get('frequency') ?? ''),
        durationText: String(data.get('duration') ?? ''),
        vialText: String(data.get('vial') ?? ''),
        reconstitutedText: String(data.get('reconstituted') ?? '') || null,
        priceUsd: price === '' ? null : Number(price.replace(',', '.')),
        secondPriceUsd: second === '' ? null : Number(second.replace(',', '.')),
        compoundName: String(data.get('compound') ?? '') || null,
      });
      if (typeof result === 'object' && result !== null && 'status' in result) {
        const row = result as { status: string; reason?: string; notice?: string; low?: { amountMg: string; vials: number; costUsd: string }; high?: { amountMg: string; vials: number; costUsd: string } };
        if (row.status === 'estimated' && row.low && row.high && row.notice) {
          setShown({
            kind: 'estimated',
            notice: row.notice,
            low: `${row.low.amountMg} mg · ${row.low.vials} frascos · ${row.low.costUsd} USD`,
            high: `${row.high.amountMg} mg · ${row.high.vials} frascos · ${row.high.costUsd} USD`,
          });
          return;
        }
        if (row.status === 'omitted' && row.reason) {
          setShown({ kind: 'omitted', reason: reasons[row.reason] ?? row.reason });
          return;
        }
        if (row.status === 'refused' && row.reason) {
          setShown({ kind: 'refused', reason: reasons[row.reason] ?? row.reason });
          return;
        }
      }
      setError('A resposta não pôde ser lida.');
    } catch {
      setError('Não foi possível calcular.');
    }
  };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Estimativa de ciclo"
        description="Estimativa rotulada. Não é a sua dose, não é uma oferta e não altera o composto."
      />
      <Card>
        <CardHeader><CardTitle>Dados que você informa</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={(event) => { void submit(event); }} className="space-y-4">
            <Field label="Composto">{(id) => <Input id={id} name="compound" />}</Field>
            <Field label="Dose">{(id) => <Input id={id} name="dose" placeholder="500 mcg" />}</Field>
            <Field label="Frequência">{(id) => <Input id={id} name="frequency" placeholder="daily" />}</Field>
            <Field label="Duração">{(id) => <Input id={id} name="duration" placeholder="28 days" />}</Field>
            <Field label="Frasco">{(id) => <Input id={id} name="vial" placeholder="10 mg" />}</Field>
            <Field label="Reconstituído" hint="Só entra se ficar a até 8% do nominal.">{(id) => <Input id={id} name="reconstituted" />}</Field>
            <Field label="Preço (USD)">{(id) => <Input id={id} name="price" inputMode="decimal" />}</Field>
            <Field label="Segundo preço (USD)" hint="Usado a partir de 10 frascos, quando for menor.">{(id) => <Input id={id} name="second" inputMode="decimal" />}</Field>
            <div className="flex justify-end"><Button type="submit">Estimar</Button></div>
          </form>
        </CardContent>
      </Card>
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      {shown?.kind === 'estimated' ? (
        <Card>
          <CardHeader><CardTitle>Estimativa</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p data-testid="estimate-low">Faixa baixa: {shown.low}</p>
            <p data-testid="estimate-high">Faixa alta: {shown.high}</p>
            <p className="text-subtle">{shown.notice}</p>
          </CardContent>
        </Card>
      ) : null}
      {shown && shown.kind !== 'estimated' ? <p role="status">{shown.reason}</p> : null}
    </div>
  );
}
