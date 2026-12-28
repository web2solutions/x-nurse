import {
  type FormEvent, useEffect, useRef, useState,
} from 'react';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader,
} from '@x-nurse/ui';
import { Choice } from '../choice';
import { api } from '../api';
import { MeasureBars } from '../measure-bars';
import { useSession } from '../session';
import { say, spoken, spokenTree } from '../say';

type Board = Awaited<ReturnType<typeof api.cycleBoard>>;
type Compound = Board['compounds'][number];
type Protocol = Board['protocols'][number];
type Stack = Board['stacks'][number];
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
  productName: string | null;
  lowAmountMg: string;
  lowVials: number;
  lowCostUsd: string;
  lowPriceUsed: 'primary' | 'second';
  highAmountMg: string;
  highVials: number;
  highCostUsd: string;
  highPriceUsed: 'primary' | 'second';
  createdAt: string;
  notice: string;
};
type StackLine = { name: string; text: string };
type Band = { low: End; high: End };

const frequencies = spokenTree([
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
]);

const reasons: Record<string, string> = spoken({
  'missing-duration': 'Falta a duração. A estimativa não inventa um prazo.',
  'missing-dose': 'Falta a dose.',
  'unparsed-dose': 'A dose precisa de um número e uma unidade: mcg, mg, g ou UI.',
  'percent-dose': 'Uma dose em porcentagem fica de fora.',
  'unparsed-frequency': 'A frequência não está na lista que a conta lê.',
  'missing-vial': 'Falta o frasco, com número e unidade (mcg, mg ou g).',
  'missing-price': 'Falta o preço. A estimativa não inventa um valor.',
  'unconverted-iu': 'UI só entra para somatropina, HGH 191 e ocitocina.',
  'too-many-vials': 'A conta passa de 800 frascos e é recusada.',
});

function money(value: number | null): string {
  return value === null ? '' : String(value);
}

function readable(text: string, choices: string[]): string {
  if (choices.length === 1 && choices[0]) {
    return choices[0];
  }
  return text;
}

function CatalogRead({ compound }: { compound: Compound }) {
  const unread = [
    compound.doseText !== '' && !/^\d/u.test(compound.doseText) ? 'dose' : '',
    compound.frequencyChoices.length === 0 && compound.frequencyText !== '' ? 'frequência' : '',
    compound.durationText === '' ? say('duração') : '',
  ].filter((item) => item !== '');
  return (
    <div className="space-y-1 text-sm">
      <p>
        {say('O catálogo leu dose')} {compound.doseText || 'ausente'}{say(', frequência')}
        {' '}
        {compound.frequencyText || 'ausente'}{say(', frasco')} {compound.vialText || 'ausente'}.
      </p>
      {compound.frequencyChoices.length > 1 ? (
        <p>{say('A frequência é uma faixa. Escolha uma taxa. A conta não escolhe no escuro.')}</p>
      ) : null}
      {unread.length > 0 ? <p>{say('Ficou ilegível ou ausente:')} {unread.join(', ')}.</p> : null}
    </div>
  );
}

function ProtocolCard({ protocol, onChoose }: { protocol: Protocol; onChoose: () => void }) {
  return (
    <Button type="button" variant="secondary" onClick={onChoose}>
      {protocol.name}: {protocol.doseText}
    </Button>
  );
}

function StackCard({ stack, onOpen }: { stack: Stack; onOpen: () => void }) {
  return (
    <Button type="button" variant="secondary" onClick={onOpen}>
      {stack.name}
    </Button>
  );
}

/** Cycle estimate board filled from the catalog, protocols, and stacks (022). */
export function EstimatePage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const previewSeq = useRef(0);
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
  const [stockMg, setStockMg] = useState<number | null>(null);
  const [compare, setCompare] = useState<{ catalog: Band | null; own: Band | null }>({
    catalog: null, own: null,
  });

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
        setError(say('Não foi possível ler o catálogo.'));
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
  const frequencyChoices = chosen?.frequencyChoices ?? [];
  const vialChoices = chosen?.vialChoices ?? [];

  const fill = (next: {
    doseText: string;
    frequencyText: string;
    durationText: string;
    vialText: string;
    priceUsd?: number | null;
    secondPriceUsd?: number | null;
    name: string;
    from: string;
    stock?: number | null;
    keepStack?: boolean;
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
    if (!next.keepStack) {
      setStackLines([]);
    }
    setStockMg(next.stock ?? null);
  };

  const preview = async (seq: number) => {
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
      if (seq !== previewSeq.current) {
        return;
      }
      if (result.status === 'estimated') {
        setShown({
          kind: 'estimated', notice: result.notice, low: result.low, high: result.high,
        });
        return;
      }
      setShown({ kind: result.status, reason: reasons[result.reason] ?? result.reason });
    } catch {
      if (seq === previewSeq.current) {
        setError(say('Não foi possível calcular.'));
      }
    }
  };

  useEffect(() => {
    previewSeq.current += 1;
    const seq = previewSeq.current;
    const timer = window.setTimeout(() => {
      void preview(seq);
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [dose, frequency, duration, vial, price, second, reconstituted, token]);

  useEffect(() => {
    const level = chosen?.levels[0];
    const protocol = (board?.protocols ?? []).find((row) => row.productId === chosen?.id);
    if (!chosen || !level || !protocol || token === '' || price === '') {
      setCompare({ catalog: null, own: null });
      return undefined;
    }
    let current = true;
    const run = async (
      doseText: string,
      frequencyText: string,
      durationText: string,
      vialText: string,
    ): Promise<Band | null> => {
      const result = await api.cycleEstimatePreview(token, {
        doseText,
        frequencyText,
        durationText,
        vialText,
        priceUsd: Number(price.replace(',', '.')),
        secondPriceUsd: second === '' ? null : Number(second.replace(',', '.')),
        compoundName: chosen.name,
      });
      if (result.status !== 'estimated') {
        return null;
      }
      return { low: result.low, high: result.high };
    };
    void Promise.all([
      run(level.doseText, level.frequencyText, level.durationText, vial || chosen.vialText),
      run(
        protocol.doseText,
        protocol.frequencyText,
        protocol.durationText,
        protocol.vialText || vial,
      ),
    ]).then(([catalog, ownBand]) => {
      if (current) {
        setCompare({ catalog, own: ownBand });
      }
    }).catch(() => undefined);
    return () => {
      current = false;
    };
  }, [board, chosen, price, second, token, vial]);

  const openStack = async (slug: string) => {
    const stack = board?.stacks.find((row) => row.slug === slug);
    if (!stack || token === '') {
      return;
    }
    const lines: StackLine[] = [];
    let lowTotal = 0;
    let highTotal = 0;
    let counted = 0;
    await stack.members.reduce(async (previous, member) => {
      await previous;
      const product = board?.compounds.find((row) => row.slug === member.slug);
      const priceUsd = product?.priceUsd ?? null;
      const secondPriceUsd = product?.secondPriceUsd ?? null;
      const vialText = product?.vialText ?? '';
      if (!product || priceUsd === null || vialText === '' || member.durationText === '') {
        lines.push({
          name: member.name,
          text: `${member.name}${say(': falta ')}${priceUsd === null ? say('o preço') : say('um valor')}${say(' do catálogo.')}`,
        });
        return;
      }
      const result = await api.cycleEstimatePreview(token, {
        doseText: member.doseText,
        frequencyText: member.frequencyText,
        durationText: member.durationText,
        vialText,
        priceUsd,
        secondPriceUsd,
        compoundName: member.name,
      });
      if (result.status !== 'estimated') {
        lines.push({
          name: member.name,
          text: `${member.name}: ${reasons[result.reason] ?? result.reason}`,
        });
        return;
      }
      lowTotal += Number(result.low.costUsd);
      highTotal += Number(result.high.costUsd);
      counted += 1;
      lines.push({
        name: member.name,
        text: `${member.name}${say(': faixa baixa ')}${result.low.costUsd}${say(' USD, faixa alta ')}${result.high.costUsd}${say(' USD')}`,
      });
    }, Promise.resolve());
    const open = chosen
      ? stack.members.find((member) => member.slug === chosen.slug)
      : undefined;
    if (open && chosen) {
      fill({
        doseText: open.doseText,
        frequencyText: readable(open.frequencyText, open.frequencyChoices),
        durationText: open.durationText,
        vialText: chosen.vialText,
        priceUsd: chosen.priceUsd,
        secondPriceUsd: chosen.secondPriceUsd,
        name: chosen.name,
        from: `stack ${stack.name}`,
        keepStack: true,
      });
    } else {
      setSource(`${say('Stack ')}${stack.name}`);
    }
    setStackLines([
      ...lines,
      {
        name: 'total',
        text: `${say('Total da stack: faixa baixa ')}${lowTotal.toFixed(2)}${say(' USD, faixa alta ')}${highTotal.toFixed(2)}${say(' USD em ')}${counted} compostos.`,
      },
    ]);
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
      setError(say('Não foi possível calcular.'));
    }
  };

  const chooseCompound = (id: string) => {
    const next = board?.compounds.find((row) => row.id === id);
    setCompoundId(id);
    if (!next) {
      return;
    }
    fill({
      doseText: next.doseText,
      frequencyText: readable(next.frequencyText, next.frequencyChoices),
      durationText: next.durationText,
      vialText: next.vialText,
      priceUsd: next.priceUsd,
      secondPriceUsd: next.secondPriceUsd,
      name: next.name,
      from: say('Catálogo'),
    });
  };

  const lowMg = shown?.kind === 'estimated' ? Number(shown.low.amountMg) : 0;
  const highMg = shown?.kind === 'estimated' ? Number(shown.high.amountMg) : 0;
  const lowCost = shown?.kind === 'estimated' ? Number(shown.low.costUsd) : 0;
  const highCost = shown?.kind === 'estimated' ? Number(shown.high.costUsd) : 0;
  const askedVials = shown?.kind === 'estimated' ? shown.high.vials : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={say('Estimativa de ciclo')}
        description={say('O catálogo sugere dose, protocolo e stack. O preço entra quando o catálogo o guarda. A conta devolve massa, frascos e custo. Não grava dose e não abre pedido.')}
      />
      <Card>
        <CardHeader><CardTitle>{say('Composto')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Field label={say('Composto')}>
            {(id) => (
              <Choice
                id={id}
                value={compoundId}
                onChange={(event) => chooseCompound(event.target.value)}
              >
                <option value="">{say('Escolha um composto')}</option>
                {(board?.compounds ?? []).map((row) => (
                  <option key={row.id} value={row.id}>{row.name}</option>
                ))}
              </Choice>
            )}
          </Field>
          {source ? <p className="text-sm text-subtle">{say('Valores do')} {source.toLowerCase()}.</p> : null}
          {chosen ? <CatalogRead compound={chosen} /> : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{say('Níveis do catálogo')}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {levels.length === 0 ? <p className="text-sm text-subtle">{say('Nenhum nível neste composto.')}</p> : null}
          {levels.map((level) => (
            <Button
              key={level.name}
              type="button"
              variant="secondary"
              onClick={() => fill({
                doseText: level.doseText,
                frequencyText: readable(level.frequencyText, level.frequencyChoices),
                durationText: level.durationText,
                vialText: vial || chosen?.vialText || '',
                name: chosen?.name ?? compound,
                from: `protocolo ${level.name}`,
              })}
            >
              {level.name}: {level.doseText} · {level.frequencyText} · {level.durationText}
            </Button>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{say('Seus protocolos')}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {own.length === 0 ? <p className="text-sm text-subtle">{say('Nenhum protocolo ativo ou pausado.')}</p> : null}
          {own.map((protocol) => (
            <ProtocolCard
              key={protocol.id}
              protocol={protocol}
              onChoose={() => fill({
                doseText: protocol.doseText || dose,
                frequencyText: protocol.frequencyText,
                durationText: protocol.durationText,
                vialText: protocol.vialText || vial,
                name: protocol.name,
                from: say('seu protocolo'),
                stock: protocol.stockMg,
              })}
            />
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{say('Stacks')}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {stacks.length === 0 ? (
            <p className="text-sm text-subtle">{say('Nenhuma stack com este composto.')}</p>
          ) : null}
          {stacks.map((stack) => (
            <StackCard
              key={stack.slug}
              stack={stack}
              onOpen={() => { void openStack(stack.slug); }}
            />
          ))}
          {stackLines.map((line) => <p key={line.text} className="text-sm">{line.text}</p>)}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{say('O que entra na conta')}</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={(event) => { void submit(event); }} className="space-y-5">
            <Field label={say('Dose')} hint={say('Número e unidade juntos: mcg, mg, g ou UI. Exemplo: 500 mcg. Uma faixa usa hífen, como 250-500 mcg.')}>
              {(id) => (
                <Input id={id} name="dose" value={dose} autoComplete="off" onChange={(event) => setDose(event.target.value)} />
              )}
            </Field>
            <Field label={say('Frequência')}>
              {(id) => (
                <Choice id={id} name="frequency" required value={frequency} onChange={(event) => setFrequency(event.target.value)}>
                  <option value="" disabled>{say('Escolha')}</option>
                  {frequencies.map((phrase) => (
                    <option key={phrase} value={phrase}>{phrase}</option>
                  ))}
                  {frequency !== '' && !frequencies.includes(frequency) ? (
                    <option value={frequency}>{frequency}</option>
                  ) : null}
                </Choice>
              )}
            </Field>
            {frequencyChoices.length > 1 ? (
              <div className="flex flex-wrap gap-2">
                {frequencyChoices.map((rate) => (
                  <Button key={rate} type="button" variant="secondary" onClick={() => setFrequency(rate)}>
                    {rate}
                  </Button>
                ))}
              </div>
            ) : null}
            <Field label={say('Duração')} hint={say('Número e unidade: dias, semanas ou meses. Exemplo: 28 dias. Uma faixa usa hífen, como 4-8 semanas. Mês conta 30 dias.')}>
              {(id) => (
                <Input id={id} name="duration" value={duration} autoComplete="off" onChange={(event) => setDuration(event.target.value)} />
              )}
            </Field>
            <Field label={say('Frasco')} hint={say('Conteúdo de um frasco, com unidade: mcg, mg ou g. Exemplo: 10 mg.')}>
              {(id) => (
                <Input id={id} name="vial" value={vial} autoComplete="off" onChange={(event) => setVial(event.target.value)} />
              )}
            </Field>
            {vialChoices.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {vialChoices.map((mass) => (
                  <Button key={mass} type="button" variant="secondary" onClick={() => setVial(mass)}>
                    {mass}
                  </Button>
                ))}
              </div>
            ) : null}
            <Field label={say('Reconstituído')} hint={say('Opcional. Se este peso ficar a até 8% do frasco, a conta usa ele. Fora disso, usa o frasco.')}>
              {(id) => (
                <Input id={id} name="reconstituted" value={reconstituted} autoComplete="off" onChange={(event) => setReconstituted(event.target.value)} />
              )}
            </Field>
            <Field
              label={say('Preço (USD)')}
              hint={price === '' && chosen
                ? say('O catálogo não guarda preço. A estimativa não inventa um valor.')
                : say('Preço de um frasco, em dólares. Sem este valor a estimativa não sai.')}
            >
              {(id) => (
                <Input id={id} name="price" inputMode="decimal" value={price} autoComplete="off" onChange={(event) => setPrice(event.target.value)} />
              )}
            </Field>
            <Field label={say('Segundo preço (USD)')} hint={say('Opcional. Entra a partir de 10 frascos, e só se for menor que o primeiro.')}>
              {(id) => (
                <Input id={id} name="second" inputMode="decimal" value={second} autoComplete="off" onChange={(event) => setSecond(event.target.value)} />
              )}
            </Field>
            <div className="flex justify-end"><Button type="submit">{say('Estimar')}</Button></div>
          </form>
        </CardContent>
      </Card>
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      {shown?.kind === 'estimated' ? (
        <Card>
          <CardHeader><CardTitle>{say('Faixa calculada')}</CardTitle></CardHeader>
          <CardContent className="space-y-4 text-sm">
            <MeasureBars
              caption={say('Massa no período')}
              scale={Math.max(lowMg, highMg)}
              items={[
                {
                  key: 'low', label: say('Faixa baixa'), value: lowMg, text: `${shown.low.amountMg} mg`, testId: 'estimate-low',
                },
                {
                  key: 'high', label: say('Faixa alta'), value: highMg, text: `${shown.high.amountMg} mg`, testId: 'estimate-high',
                },
              ]}
            />
            <MeasureBars
              caption={say('Frascos')}
              scale={Math.max(shown.low.vials, shown.high.vials)}
              items={[
                {
                  key: 'low', label: say('Faixa baixa'), value: shown.low.vials, text: `${shown.low.vials} frascos`, testId: 'estimate-low',
                },
                {
                  key: 'high', label: say('Faixa alta'), value: shown.high.vials, text: `${shown.high.vials} frascos`, testId: 'estimate-high',
                },
              ]}
            />
            <MeasureBars
              caption={say('Custo')}
              scale={Math.max(lowCost, highCost)}
              items={[
                {
                  key: 'low', label: say('Faixa baixa'), value: lowCost, text: `${shown.low.costUsd}${say(' USD')}`, testId: 'estimate-low',
                },
                {
                  key: 'high', label: say('Faixa alta'), value: highCost, text: `${shown.high.costUsd}${say(' USD')}`, testId: 'estimate-high',
                },
              ]}
            />
            {shown.low.priceUsed === 'second' || shown.high.priceUsed === 'second' ? (
              <p>{say('Pelo menos uma faixa usou o segundo preço: 10 frascos ou mais, e ele é o menor.')}</p>
            ) : null}
            {stockMg !== null && askedVials !== null ? (
              <p>
                {say('A conta pede')} {askedVials} {say('frascos. O item ligado tem')} {stockMg} {say('mg. A leitura não baixa o estoque.')}
              </p>
            ) : null}
            <p>
              {say('Sugestão de prescrição. Ainda não foi aceita. Salvar a estimativa não grava protocolo e não altera o estoque.')}
            </p>
            <p className="text-subtle">{shown.notice}</p>
          </CardContent>
        </Card>
      ) : null}
      {shown && shown.kind !== 'estimated' ? <p role="status">{shown.reason}</p> : null}
      {compare.catalog && compare.own ? (
        <Card>
          <CardHeader><CardTitle>{say('Comparação')}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>
              {say('Nível do catálogo:')} {compare.catalog.low.amountMg}–{compare.catalog.high.amountMg} mg,
              {' '}
              {compare.catalog.low.costUsd}–{compare.catalog.high.costUsd} {say('USD.')}
            </p>
            <p>
              {say('Seu protocolo:')} {compare.own.low.amountMg}–{compare.own.high.amountMg} mg,
              {' '}
              {compare.own.low.costUsd}–{compare.own.high.costUsd} {say('USD.')}
            </p>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader><CardTitle>{say('Estimativas salvas')}</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {saved.length === 0 ? <p>{say('Nenhuma estimativa salva.')}</p> : null}
          {saved.map((row) => (
            <div key={row.id} data-testid="saved-estimate" className="space-y-1">
              <p>
                {row.productName ? `${row.productName} · ` : ''}
                {row.lowAmountMg} {say('mg ·')} {row.lowVials} {say('frascos ·')} {row.lowCostUsd} {say('USD')}
                {' · '}
                {row.lowPriceUsed === 'second' ? say('segundo preço') : say('preço principal')}
                {' · '}
                {row.createdAt}
              </p>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShown({
                  kind: 'estimated',
                  notice: row.notice,
                  low: {
                    amountMg: row.lowAmountMg,
                    vials: row.lowVials,
                    costUsd: row.lowCostUsd,
                    priceUsed: row.lowPriceUsed,
                  },
                  high: {
                    amountMg: row.highAmountMg,
                    vials: row.highVials,
                    costUsd: row.highCostUsd,
                    priceUsed: row.highPriceUsed,
                  },
                })}
              >
                {say('Reabrir')}
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
