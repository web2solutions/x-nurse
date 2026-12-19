import { type FormEvent, useEffect, useState } from 'react';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader,
} from '@x-nurse/ui';
import type { z } from 'zod';
import { cycleBoardSchema } from '@x-nurse/contracts';
import { Choice } from '../choice';
import { api } from '../api';
import { MeasureBars } from '../measure-bars';
import { useSession } from '../session';

type Board = z.infer<typeof cycleBoardSchema>;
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
type Saved = {
  id: string;
  lowAmountMg: string;
  lowVials: number;
  lowCostUsd: string;
  lowPriceUsed: 'primary' | 'second';
  createdAt: string;
};
type StackLine = { name: string; text: string };

const frequencies = [
  'diária',
  'duas vezes ao dia',
  'três vezes ao dia',
  'dia sim dia não',
  'semanal',
  '1 vezes por semana',
  '2 vezes por semana',
  '3 vezes por semana',
  '4 vezes por semana',
  '5 vezes por semana',
  '6 vezes por semana',
  '7 vezes por semana',
];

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

function money(value: number | null): string {
  return value === null ? '' : String(value);
}

/** Cycle estimate filled from the catalog, the member's protocols, and stacks (022). */
export function EstimatePage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [board, setBoard] = useState<Board | null>(null);
  const [compoundId, setCompoundId] = useState('');
  const [dose, setDose] = useState('');
  const [frequency, setFrequency] = useState('');
  const [duration, setDuration] = useState('');
  const [vial, setVial] = useState('');
  const [reconstituted, setReconstituted] = useState('');
  const [price, setPrice] = useState('');
  const [second, setSecond] = useState('');
  const [compound, setCompound] = useState('');
  const [source, setSource] = useState('');
  const [shown, setShown] = useState<Shown | null>(null);
  const [stackLines, setStackLines] = useState<StackLine[]>([]);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refreshSaved = () => {
    if (token === '') {
      return;
    }
    void api.savedCycleEstimates(token).then(setSaved).catch(() => setSaved([]));
  };

  useEffect(() => {
    if (token === '') {
      return undefined;
    }
    let current = true;
    void api.cycleBoard(token).then((next) => {
      if (current) {
        setBoard(next);
      }
    }).catch(() => {
      if (current) {
        setError('Não foi possível ler o catálogo.');
      }
    });
    void api.savedCycleEstimates(token).then((rows) => {
      if (current) {
        setSaved(rows);
      }
    }).catch(() => undefined);
    return () => {
      current = false;
    };
  }, [token]);

  const chosen = board?.compounds.find((row) => row.id === compoundId) ?? null;
  const levels = chosen?.levels ?? [];
  const own = (board?.protocols ?? []).filter((row) => (
    chosen === null || row.productId === chosen.id
  ));
  const stacks = (board?.stacks ?? []).filter((stack) => (
    chosen === null || stack.members.some((member) => member.slug === chosen.slug)
  ));

  const fill = (next: {
    doseText: string;
    frequencyText: string;
    durationText: string;
    vialText: string;
    priceUsd?: number | null;
    secondPriceUsd?: number | null;
    name: string;
    from: string;
  }) => {
    setDose(next.doseText);
    setFrequency(next.frequencyText);
    setDuration(next.durationText);
    setVial(next.vialText);
    if (next.priceUsd !== undefined) {
      setPrice(money(next.priceUsd ?? null));
    }
    if (next.secondPriceUsd !== undefined) {
      setSecond(money(next.secondPriceUsd ?? null));
    }
    setCompound(next.name);
    setSource(next.from);
    setStackLines([]);
  };

  const preview = async () => {
    if (token === '') {
      return;
    }
    if (dose === '' && frequency === '' && duration === '' && vial === '' && price === '') {
      setShown(null);
      return;
    }
    try {
      const result = await api.cycleEstimatePreview(token, {
        doseText: dose || null,
        frequencyText: frequency || null,
        durationText: duration || null,
        vialText: vial || null,
        reconstitutedText: reconstituted || null,
        priceUsd: price === '' ? null : Number(price.replace(',', '.')),
        secondPriceUsd: second === '' ? null : Number(second.replace(',', '.')),
        compoundName: compound || null,
      });
      if (result.status === 'estimated') {
        setShown({
          kind: 'estimated', notice: result.notice, low: result.low, high: result.high,
        });
        return;
      }
      setShown({ kind: result.status, reason: reasons[result.reason] ?? result.reason });
    } catch {
      setError('Não foi possível calcular.');
    }
  };

  useEffect(() => {
    void preview();
  }, [dose, frequency, duration, vial, price, second, reconstituted, token]);

  const openStack = async (slug: string) => {
    const stack = board?.stacks.find((row) => row.slug === slug);
    if (!stack || token === '') {
      return;
    }
    const lines: StackLine[] = [];
    let total = 0;
    let counted = 0;
    await stack.members.reduce(async (previous, member) => {
      await previous;
      const product = board?.compounds.find((row) => row.slug === member.slug)
        ?? board?.compounds.find((row) => row.name === member.name);
      const priceUsd = product?.priceUsd ?? null;
      const vialText = product?.vialText ?? '';
      if (!product || priceUsd === null || vialText === '' || member.durationText === '') {
        lines.push({
          name: member.name,
          text: `${member.name}: falta ${priceUsd === null ? 'o preço' : 'um valor'} do catálogo.`,
        });
        return;
      }
      const result = await api.cycleEstimatePreview(token, {
        doseText: member.doseText,
        frequencyText: member.frequencyText,
        durationText: member.durationText,
        vialText,
        priceUsd,
        compoundName: member.name,
      });
      if (result.status !== 'estimated') {
        lines.push({ name: member.name, text: `${member.name}: ${reasons[result.reason] ?? result.reason}` });
        return;
      }
      total += Number(result.low.costUsd);
      counted += 1;
      lines.push({
        name: member.name,
        text: `${member.name}: ${result.low.amountMg} mg, ${result.low.vials} frascos, ${result.low.costUsd} USD`,
      });
    }, Promise.resolve());
    setStackLines([
      ...lines,
      { name: 'total', text: `Total da stack: ${total.toFixed(2)} USD em ${counted} compostos.` },
    ]);
    setSource(`Stack ${stack.name}`);
  };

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
        compoundName: compound || null,
        productId: compoundId || null,
      });
      if (result.status === 'estimated') {
        setShown({
          kind: 'estimated', notice: result.notice, low: result.low, high: result.high,
        });
        refreshSaved();
        return;
      }
      setShown({ kind: result.status, reason: reasons[result.reason] ?? result.reason });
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
        description="O catálogo sugere dose, protocolo e stack. O preço entra quando o catálogo o guarda. A conta devolve massa, frascos e custo. Não grava dose e não abre pedido."
      />
      <Card>
        <CardHeader><CardTitle>Sugestões</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Field label="Composto">
            {(id) => (
              <Choice
                id={id}
                value={compoundId}
                onChange={(event) => {
                  const next = board?.compounds.find((row) => row.id === event.target.value);
                  setCompoundId(event.target.value);
                  if (!next) {
                    return;
                  }
                  fill({
                    doseText: next.doseText,
                    frequencyText: next.frequencyText,
                    durationText: next.durationText || next.levels[0]?.durationText || '',
                    vialText: next.vialText,
                    priceUsd: next.priceUsd,
                    secondPriceUsd: next.secondPriceUsd,
                    name: next.name,
                    from: 'Catálogo',
                  });
                  if (next.frequencyText === '' && next.levels[0]) {
                    setFrequency(next.levels[0].frequencyText);
                    setDose(next.doseText || next.levels[0].doseText);
                  }
                }}
              >
                <option value="">Escolha um composto</option>
                {(board?.compounds ?? []).map((row) => (
                  <option key={row.id} value={row.id}>{row.name}</option>
                ))}
              </Choice>
            )}
          </Field>
          {source ? <p className="text-sm text-subtle">Valores do {source.toLowerCase()}.</p> : null}
          <div className="space-y-2">
            <p className="text-sm font-medium">Protocolos do catálogo</p>
            {levels.length === 0 ? <p className="text-sm text-subtle">Nenhum nível neste composto.</p> : null}
            {levels.map((level) => (
              <Button
                key={level.name}
                type="button"
                variant="secondary"
                onClick={() => fill({
                  doseText: level.doseText,
                  frequencyText: level.frequencyText,
                  durationText: level.durationText,
                  vialText: vial || chosen?.vialText || '',
                  name: chosen?.name ?? compound,
                  from: `protocolo ${level.name}`,
                })}
              >
                {level.name}: {level.doseText} · {level.frequencyText} · {level.durationText}
              </Button>
            ))}
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Seus protocolos</p>
            {own.length === 0 ? <p className="text-sm text-subtle">Nenhum protocolo ativo ou pausado.</p> : null}
            {own.map((protocol) => (
              <Button
                key={protocol.id}
                type="button"
                variant="secondary"
                onClick={() => fill({
                  doseText: protocol.doseText || dose,
                  frequencyText: protocol.frequencyText || frequency,
                  durationText: protocol.durationText,
                  vialText: protocol.vialText || vial,
                  name: protocol.name,
                  from: 'seu protocolo',
                })}
              >
                {protocol.name}: {protocol.doseText}
              </Button>
            ))}
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Stacks</p>
            {stacks.length === 0 ? <p className="text-sm text-subtle">Nenhuma stack com este composto.</p> : null}
            {stacks.map((stack) => (
              <Button key={stack.slug} type="button" variant="secondary" onClick={() => { void openStack(stack.slug); }}>
                {stack.name}
              </Button>
            ))}
          </div>
          {stackLines.map((line) => <p key={line.text} className="text-sm">{line.text}</p>)}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>O que entra na conta</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={(event) => { void submit(event); }} className="space-y-5">
            <Field label="Dose" hint="Número e unidade juntos: mcg, mg, g ou UI. Exemplo: 500 mcg. Uma faixa usa hífen, como 250-500 mcg.">
              {(id) => (
                <Input id={id} name="dose" value={dose} autoComplete="off" onChange={(event) => setDose(event.target.value)} />
              )}
            </Field>
            <Field label="Frequência">
              {(id) => (
                <Choice id={id} name="frequency" required value={frequency} onChange={(event) => setFrequency(event.target.value)}>
                  <option value="" disabled>Escolha</option>
                  {frequencies.map((phrase) => (
                    <option key={phrase} value={phrase}>{phrase}</option>
                  ))}
                  {frequency !== '' && !frequencies.includes(frequency) ? (
                    <option value={frequency}>{frequency}</option>
                  ) : null}
                </Choice>
              )}
            </Field>
            <Field label="Duração" hint="Número e unidade: dias, semanas ou meses. Exemplo: 28 dias. Uma faixa usa hífen, como 4-8 semanas. Mês conta 30 dias.">
              {(id) => (
                <Input id={id} name="duration" value={duration} autoComplete="off" onChange={(event) => setDuration(event.target.value)} />
              )}
            </Field>
            <Field label="Frasco" hint="Conteúdo de um frasco, com unidade: mcg, mg ou g. Exemplo: 10 mg.">
              {(id) => (
                <Input id={id} name="vial" value={vial} autoComplete="off" onChange={(event) => setVial(event.target.value)} />
              )}
            </Field>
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
                  key: 'low', label: 'Faixa baixa', value: lowMg, text: `${shown.low.amountMg} mg`, testId: 'estimate-low',
                },
                {
                  key: 'high', label: 'Faixa alta', value: highMg, text: `${shown.high.amountMg} mg`, testId: 'estimate-high',
                },
              ]}
            />
            <MeasureBars
              caption="Frascos"
              scale={Math.max(shown.low.vials, shown.high.vials)}
              items={[
                {
                  key: 'low', label: 'Faixa baixa', value: shown.low.vials, text: `${shown.low.vials} frascos`, testId: 'estimate-low',
                },
                {
                  key: 'high', label: 'Faixa alta', value: shown.high.vials, text: `${shown.high.vials} frascos`, testId: 'estimate-high',
                },
              ]}
            />
            <MeasureBars
              caption="Custo"
              scale={Math.max(lowCost, highCost)}
              items={[
                {
                  key: 'low', label: 'Faixa baixa', value: lowCost, text: `${shown.low.costUsd} USD`, testId: 'estimate-low',
                },
                {
                  key: 'high', label: 'Faixa alta', value: highCost, text: `${shown.high.costUsd} USD`, testId: 'estimate-high',
                },
              ]}
            />
            {shown.low.priceUsed === 'second' || shown.high.priceUsed === 'second' ? (
              <p>Pelo menos uma faixa usou o segundo preço: 10 frascos ou mais, e ele é o menor.</p>
            ) : null}
            <p>Isto não é a sua dose, não é uma oferta e não altera o que está no estoque.</p>
            <p className="text-subtle">{shown.notice}</p>
          </CardContent>
        </Card>
      ) : null}
      {shown && shown.kind !== 'estimated' ? <p role="status">{shown.reason}</p> : null}
      <Card>
        <CardHeader><CardTitle>Estimativas salvas</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {saved.length === 0 ? <p>Nenhuma estimativa salva.</p> : null}
          {saved.map((row) => (
            <p key={row.id} data-testid="saved-estimate">
              {row.lowAmountMg} mg · {row.lowVials} frascos · {row.lowCostUsd} USD
              {' · '}
              {row.lowPriceUsed === 'second' ? 'segundo preço' : 'preço principal'}
              {' · '}
              {row.createdAt}
            </p>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
