'use client';

import { useState, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Field, Input, cn } from '@x-nurse/ui';
import { useSiteDate, useSiteNumber, useSiteSay } from './site-locale-provider';
import {
  accumulation, blendDraw, convertIu, convertMass, discardDate, num, reverseDose, scaleUnits,
  syringeScales, titrationLadder, type SyringeScale,
} from '../lib/tools';

// Labels here never repeat the main calculator's ("Frasco (mg)", "Água (ml)", "Dose (mcg)"),
// and results use aria-live regions, not role="status", so each tool reads on its own.

function NumberInput({
  label, value, onChange, hint,
}: {
  label: string; value: string; onChange: (value: string) => void; hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id) => <Input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

function Result({ children, empty }: { children: ReactNode; empty: string }) {
  return (
    <div className="mt-4 rounded-lg border border-border bg-surface p-4 text-sm" aria-live="polite">
      {children ?? <p className="text-muted">{empty}</p>}
    </div>
  );
}

function ScalePicker({ value, onChange }: {
  value: SyringeScale; onChange: (s: SyringeScale) => void;
}) {
  const say = useSiteSay();

  return (
    <div role="radiogroup" aria-label={say('Escala da seringa')} className="flex flex-wrap gap-1.5">
      {syringeScales.map((s) => (
        <button key={s} type="button" role="radio" aria-checked={value === s} onClick={() => onChange(s)} className={cn('rounded-full border px-3 py-1 text-xs', value === s ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted')}>{say('U-')}{s}</button>
      ))}
    </div>
  );
}

/** K1: units of a blend draw, per component. */
export function BlendTool() {
  const say = useSiteSay();
  const fmt = useSiteNumber();

  const [parts, setParts] = useState([
    { key: 1, name: 'Componente A', mg: '10' }, { key: 2, name: 'Componente B', mg: '10' },
  ]);
  const [water, setWater] = useState('2');
  const [units, setUnits] = useState('10');
  const amounts = parts.map((p) => ({ name: p.name, mg: num(p.mg) }));
  const draw = blendDraw(amounts, num(water), num(units));
  const set = (i: number, key: 'name' | 'mg', value: string) => setParts(parts.map((p, j) => (j === i ? { ...p, [key]: value } : p)));
  return (
    <div>
      <ul className="space-y-2">
        {parts.map((p, i) => (
 <li key={p.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_auto]">
            <Field label={`${say('Nome do componente')} ${i + 1}`}>{(id) => <Input id={id} value={p.name} onChange={(e) => set(i, 'name', e.target.value)} />}</Field>
            <NumberInput label={`${say('Massa')} ${i + 1} (mg)`} value={p.mg} onChange={(v) => set(i, 'mg', v)} />
            <button type="button" onClick={() => setParts(parts.filter((_, j) => j !== i))} disabled={parts.length <= 1} className="mb-1 grid size-9 place-items-center rounded-lg border border-border text-muted disabled:opacity-40" aria-label={`${say('Remover componente')} ${i + 1}`}><Trash2 className="size-4" aria-hidden /></button>
          </li>
        ))}
      </ul>
      {parts.length < 4 ? <button type="button" onClick={() => setParts([...parts, { key: Math.max(...parts.map((q) => q.key)) + 1, name: `Componente ${String.fromCharCode(65 + parts.length)}`, mg: '' }])} className="mt-2 inline-flex items-center gap-1 text-xs text-primary"><Plus className="size-3.5" aria-hidden />{say('Adicionar componente')}</button> : null}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <NumberInput label={say('Diluente no frasco (mL)')} value={water} onChange={setWater} />
        <NumberInput label={say('Unidades aspiradas (U-100)')} value={units} onChange={setUnits} />
      </div>
      <Result empty={say('Informe ao menos um componente, o diluente e as unidades, todos maiores que zero, sem passar do volume do frasco.')}>
        {draw ? (
          <>
            <p className="text-muted">{fmt(draw.ml, 3)} {say('mL contêm:')}</p>
            <ul className="mt-2 space-y-1">
              {draw.parts.map((p) => <li key={p.name} className="flex justify-between gap-3"><span>{p.name}</span><span className="font-mono text-foreground">{fmt(p.mcg, 1)} mcg</span></li>)}
            </ul>
          </>
        ) : null}
      </Result>
    </div>
  );
}

/** K1: mass, IU and syringe-scale converter. */
export function ConverterTool() {
  const say = useSiteSay();
  const fmt = useSiteNumber();

  const [mass, setMass] = useState('1');
  const [from, setFrom] = useState<'mg' | 'mcg'>('mg');
  const [iu, setIu] = useState('');
  const [factor, setFactor] = useState('');
  const [ml, setMl] = useState('0,5');
  const converted = convertMass(num(mass), from);
  const fromIu = convertIu(num(iu), num(factor));
  const scales = scaleUnits(num(ml));
  return (
    <div className="space-y-5">
      <div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <NumberInput label={say('Massa')} value={mass} onChange={setMass} />
          <div role="radiogroup" aria-label={say('Unidade de massa')} className="mb-1 flex gap-1">
            {(['mg', 'mcg'] as const).map((u) => <button key={u} type="button" role="radio" aria-checked={from === u} onClick={() => setFrom(u)} className={cn('rounded-lg border px-3 py-2 text-xs', from === u ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted')}>{u}</button>)}
          </div>
        </div>
        <Result empty={say('Informe uma massa maior que zero.')}>
          {converted ? <p className="font-mono text-foreground">{fmt(converted.mg, 4)} {say('mg =')} {fmt(converted.mcg, 1)} mcg</p> : null}
        </Result>
      </div>
      <div>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberInput label={say('Unidades internacionais (UI)')} value={iu} onChange={setIu} />
          <NumberInput label={say('UI por mg do produto')} value={factor} onChange={setFactor} hint={say('Lido no rótulo; muda de substância para substância.')} />
        </div>
        <Result empty={say('UI não tem conversão fixa: informe as UI e o fator do rótulo do produto.')}>
          {fromIu ? <p className="font-mono text-foreground">{fmt(fromIu.mg, 4)} {say('mg =')} {fmt(fromIu.mcg, 1)} mcg</p> : null}
        </Result>
      </div>
      <div>
        <NumberInput label={say('Volume na seringa (mL)')} value={ml} onChange={setMl} />
        <Result empty={say('Informe um volume maior que zero.')}>
          {scales ? (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {scales.map((s) => <li key={s.scale} className="rounded-lg border border-border p-2 text-center"><span className="block text-xs text-muted">{say('U-')}{s.scale}</span><span className="font-mono text-foreground">{fmt(s.units, 1)} U</span></li>)}
            </ul>
          ) : null}
        </Result>
      </div>
    </div>
  );
}

/** K2: units drawn back to an amount. */
export function ReverseTool() {
  const say = useSiteSay();
  const fmt = useSiteNumber();

  const [vial, setVial] = useState('5');
  const [water, setWater] = useState('2');
  const [units, setUnits] = useState('20');
  const [scale, setScale] = useState<SyringeScale>(100);
  const result = reverseDose(num(vial), num(water), num(units), scale);
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-3">
        <NumberInput label={say('Massa total (mg)')} value={vial} onChange={setVial} />
        <NumberInput label={say('Diluente (mL)')} value={water} onChange={setWater} />
        <NumberInput label={say('Unidades na seringa')} value={units} onChange={setUnits} />
      </div>
      <div className="mt-3"><ScalePicker value={scale} onChange={setScale} /></div>
      <Result empty={say('Preencha os três campos com valores maiores que zero, sem passar do volume do frasco.')}>
        {result ? (
          <dl className="grid gap-3 sm:grid-cols-3">
            <div><dt className="text-xs text-muted">{say('Quantidade')}</dt><dd className="font-mono text-lg text-foreground">{fmt(result.mcg, 1)} mcg</dd></div>
            <div><dt className="text-xs text-muted">{say('Volume')}</dt><dd className="font-mono text-lg text-foreground">{fmt(result.ml, 3)} mL</dd></div>
            <div><dt className="text-xs text-muted">{say('Aplicações por frasco')}</dt><dd className="font-mono text-lg text-foreground">{result.dosesPerVial}</dd></div>
          </dl>
        ) : null}
      </Result>
    </div>
  );
}

const today = () => new Date().toISOString().slice(0, 10);
const asDate = (value: string) => new Date(`${value}T12:00:00`);

/** K1: titration ladder from the values the user writes. */
export function LadderTool() {
  const say = useSiteSay();
  const fmt = useSiteNumber();
  const dateText = useSiteDate();

  const [start, setStart] = useState('0,25');
  const [step, setStep] = useState('0,25');
  const [every, setEvery] = useState('4');
  const [ceiling, setCeiling] = useState('1');
  const [unit, setUnit] = useState<'mg' | 'mcg'>('mg');
  const [begin, setBegin] = useState(today);
  const ladder = titrationLadder(num(start), num(step), num(every), num(ceiling), asDate(begin));
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-3">
        <NumberInput label={say('Quantidade inicial')} value={start} onChange={setStart} />
        <NumberInput label={say('Aumento por degrau')} value={step} onChange={setStep} />
        <NumberInput label={say('A cada (semanas)')} value={every} onChange={setEvery} />
        <NumberInput label={say('Limite')} value={ceiling} onChange={setCeiling} />
        <Field label={say('Início')}>{(id) => <Input id={id} type="date" value={begin} onChange={(e) => setBegin(e.target.value)} />}</Field>
        <div role="radiogroup" aria-label={say('Unidade da escada')} className="flex items-end gap-1 pb-1">
          {(['mg', 'mcg'] as const).map((u) => <button key={u} type="button" role="radio" aria-checked={unit === u} onClick={() => setUnit(u)} className={cn('rounded-lg border px-3 py-2 text-xs', unit === u ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted')}>{u}</button>)}
        </div>
      </div>
      <Result empty={say('Preencha valores maiores que zero, com o limite igual ou acima da quantidade inicial.')}>
        {ladder ? (
          <ol className="space-y-1.5">
            {ladder.map((s, i) => (
              <li key={s.week} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-xs text-muted">{say('Semana')} {s.week}</span>
                <span className="h-2 min-w-4 flex-1 rounded-full bg-primary/70" style={{ maxWidth: `${((i + 1) / ladder.length) * 100}%` }} aria-hidden />
                <span className="font-mono text-foreground">{fmt(s.amount, 3)} {unit} <span className="text-xs text-muted">· {dateText(s.date, { day: '2-digit', month: 'short', year: 'numeric' })}</span></span>
              </li>
            ))}
          </ol>
        ) : null}
      </Result>
      <p className="mt-2 text-xs text-muted">{say('A escada usa só os valores que você escreveu; o site não sugere quantidades.')}</p>
    </div>
  );
}

/** K4: discard date for a mixed vial. */
export function DiscardTool() {
  const say = useSiteSay();
  const dateText = useSiteDate();

  const [mixed, setMixed] = useState(today);
  const [days, setDays] = useState('28');
  const date = discardDate(asDate(mixed), num(days));
  const left = date ? Math.ceil((date.getTime() - Date.now()) / 86_400_000) : null;
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={say('Dia da mistura')}>{(id) => <Input id={id} type="date" value={mixed} onChange={(e) => setMixed(e.target.value)} />}</Field>
        <NumberInput label={say('Dias de validade após misturar')} value={days} onChange={setDays} hint={say('Use o prazo citado na ficha do item.')} />
      </div>
      <Result empty={say('Informe a data e um número de dias maior que zero.')}>
        {date && left !== null ? (
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p>{say('Usar até')} <strong className="font-mono text-lg text-foreground">{dateText(date, { day: '2-digit', month: 'short', year: 'numeric' })}</strong></p>
            <p className={cn('text-xs', left < 0 ? 'text-red-500' : 'text-muted')}>{left < 0 ? `${say('Venceu há')} ${-left} ${say('dias')}` : `${say('Faltam')} ${left} ${say('dias')}`}</p>
          </div>
        ) : null}
      </Result>
    </div>
  );
}

/** K3: accumulation model from a half-life the user enters. Labelled as a model throughout. */
export function AccumulationTool() {
  const say = useSiteSay();
  const fmt = useSiteNumber();

  const [half, setHalf] = useState('24');
  const [gap, setGap] = useState('24');
  const [doses, setDoses] = useState('10');
  const model = accumulation(num(half), num(gap), num(doses));
  const width = 600;
  const height = 180;
  const top = model ? Math.max(...model.samples.map((s) => s.level)) : 1;
  const path = model?.samples.map((s, i) => `${i ? 'L' : 'M'}${((s.hour / model.end) * width).toFixed(1)},${(height - (s.level / top) * (height - 10)).toFixed(1)}`).join(' ');
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-3">
        <NumberInput label={say('Meia-vida (horas)')} value={half} onChange={setHalf} />
        <NumberInput label={say('Intervalo (horas)')} value={gap} onChange={setGap} />
        <NumberInput label={say('Número de aplicações')} value={doses} onChange={setDoses} />
      </div>
      <Result empty={say('Preencha os três campos com valores maiores que zero.')}>
        {model && path ? (
          <>
            <p className="text-xs font-medium uppercase tracking-wider text-warning">{say('Modelo calculado — não é medição')}</p>
            <svg viewBox={`0 0 ${width} ${height}`} className="mt-3 w-full" role="img" aria-label={`${say('Modelo de acúmulo: pico estável cerca de')} ${fmt(model.steadyPeak)} ${say('vezes uma aplicação isolada')}`}>
              <line x1="0" y1={height - 1} x2={width} y2={height - 1} stroke="currentColor" strokeOpacity="0.2" />
              <path d={path} fill="none" stroke="var(--color-primary, #4265f9)" strokeWidth="2" />
            </svg>
            <p className="mt-2 text-muted">
              {say('Com esses valores, o nível tende a um pico de cerca de')}
              {' '}
              <strong>{`${fmt(model.steadyPeak)}×`}</strong>
              {' '}
              {say('o\n              de uma aplicação isolada. O modelo supõe absorção imediata e eliminação constante.')}
            </p>
            <details className="mt-3">
              <summary className="cursor-pointer text-primary">{say('Tabela por aplicação')}</summary>
              <table className="mt-2 w-full text-left text-xs">
                <thead><tr><th scope="col" className="py-1">{say('Aplicação')}</th><th scope="col" className="py-1">{say('Pico relativo')}</th><th scope="col" className="py-1">{say('Vale relativo')}</th></tr></thead>
                <tbody>{model.peaks.map((p) => <tr key={p.dose} className="border-t border-border"><td className="py-1">{p.dose}</td><td className="py-1 font-mono">{fmt(p.peak)}</td><td className="py-1 font-mono">{fmt(p.trough)}</td></tr>)}</tbody>
              </table>
            </details>
          </>
        ) : null}
      </Result>
    </div>
  );
}
