'use client';

import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { Combo, Reference } from '../../../guide-model';
import { useUiDate, useUiSay } from '../../../ui-locale';
import { CopyValue } from './guide-chrome';

/**
 * Published combinations around the product: peptides on the inner ring, supplements on the outer
 * ring. Names that match a catalog product link to its guide. No price, no purchase.
 */
export function ComboNetwork({ name, combos, hrefFor }: { name: string; combos: Combo[]; hrefFor: Record<string, string> }) {
  const say = useUiSay();
  const [group, setGroup] = useState<'all' | Combo['group']>('all');
  const [focus, setFocus] = useState<string>(combos[0]?.name ?? '');
  if (!combos.length) return null;
  const shown = combos.filter((combo) => group === 'all' || combo.group === group);
  const place = (combo: Combo, index: number, list: Combo[]) => {
    const ring = list.filter((item) => item.group === combo.group);
    const position = ring.indexOf(combo);
    const radius = combo.group === 'peptide' ? 105 : 165;
    const angle = (position / Math.max(1, ring.length)) * Math.PI * 2 - Math.PI / 2 + (combo.group === 'supplement' ? 0.3 : 0);
    return { x: 200 + Math.cos(angle) * radius, y: 200 + Math.sin(angle) * radius, index };
  };
  const current = shown.find((combo) => combo.name === focus) ?? shown[0] ?? null;
  const groups = [...new Set(combos.map((combo) => combo.group))];
  return <div data-testid="combo-network">
    {groups.length > 1 ? <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={say('Filtrar combinações')}>
      {(['all', ...groups] as const).map((item) => <button type="button" key={item} aria-pressed={group === item} onClick={() => setGroup(item)} className="min-h-9 rounded-full border border-border px-3 text-xs transition hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/10">{item === 'all' ? say('Todas') : item === 'peptide' ? say('Peptídeos') : say('Suplementos')}</button>)}
    </div> : null}
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <svg viewBox="0 0 400 400" className="mx-auto h-auto w-full max-w-[420px]" role="img" aria-label={`${name} ${say('e')} ${shown.length} ${say('combinações descritas')}`}>
        <circle cx="200" cy="200" r="105" fill="none" className="stroke-border" strokeDasharray="3 5" />
        <circle cx="200" cy="200" r="165" fill="none" className="stroke-border" strokeDasharray="3 5" />
        {shown.map((combo, index) => {
          const point = place(combo, index, shown);
          const on = current?.name === combo.name;
          return <g key={combo.name} className="cursor-pointer" onClick={() => setFocus(combo.name)}>
            <line x1="200" y1="200" x2={point.x} y2={point.y} className={on ? 'stroke-accent' : 'stroke-border'} strokeWidth={on ? 2 : 1} />
            <circle cx={point.x} cy={point.y} r={on ? 9 : 7} className={combo.group === 'peptide' ? 'fill-accent' : 'fill-info'} />
            <text x={point.x} y={point.y + (point.y > 200 ? 22 : -14)} textAnchor="middle" className="fill-foreground text-[11px]">{combo.name.length > 18 ? `${combo.name.slice(0, 17)}…` : combo.name}</text>
          </g>;
        })}
        <circle cx="200" cy="200" r="34" className="fill-primary/25 stroke-primary" strokeWidth="2" />
        <text x="200" y="204" textAnchor="middle" className="fill-foreground text-[12px] font-semibold">{name.length > 12 ? `${name.slice(0, 11)}…` : name}</text>
      </svg>
      <div className="min-w-0">
        <div role="tablist" aria-label={say('Combinações descritas')} className="flex flex-wrap gap-1">
          {shown.map((combo) => <button key={combo.name} type="button" role="tab" aria-selected={current?.name === combo.name} aria-label={combo.reason ? `${combo.name}. ${combo.reason}` : combo.name} onClick={() => setFocus(combo.name)} className="min-h-9 rounded-lg border border-border px-2 text-left text-[11px] aria-selected:border-accent aria-selected:bg-accent/10">{combo.name}</button>)}
        </div>
        {current ? <div role="tabpanel" className="mt-3 rounded-xl border border-border p-3">
          <p className="flex items-center gap-2 text-sm font-semibold">{current.name}<span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${current.group === 'peptide' ? 'bg-accent/10 text-accent' : 'bg-info/10 text-info'}`}>{current.group === 'peptide' ? say('peptídeo') : say('suplemento')}</span></p>
          <p className="mt-2 text-sm leading-snug">{current.reason || say('Associação citada sem justificativa no registro.')}</p>
          {hrefFor[current.name.toLowerCase()] ? <a href={hrefFor[current.name.toLowerCase()]} className="mt-2 inline-block text-xs text-accent hover:underline">{say('Ver ficha')}</a> : null}
        </div> : null}
      </div>
    </div>
  </div>;
}

/** Bibliography entries with year sort and DOI/PMID links; a plain search link otherwise. */
export function ReferenceList({ references }: { references: Reference[] }) {
  const say = useUiSay();
  const [order, setOrder] = useState<'index' | 'year'>('index');
  if (!references.length) return null;
  const sorted = [...references].sort((a, b) => order === 'year' ? (b.year ?? 0) - (a.year ?? 0) : a.index - b.index);
  return <div data-testid="reference-list">
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="text-sm font-semibold">{say('Bibliografia do registro')}</h3>
      <label className="text-xs text-muted">{say('Ordenar')} <select value={order} onChange={(event) => setOrder(event.target.value as 'index' | 'year')} className="ml-1 min-h-9 rounded-lg border border-border bg-card px-2 text-xs text-foreground"><option value="index">{say('Numeração')}</option><option value="year">{say('Mais recentes')}</option></select></label>
    </div>
    <ol className="space-y-3 text-sm">
      {sorted.map((reference) => <li key={`${reference.index}-${reference.text.slice(0, 24)}`} className="flex gap-3">
        <span className="mt-0.5 w-6 shrink-0 text-right font-mono text-xs text-subtle">{reference.index}.</span>
        <div className="min-w-0">
          <p className="break-words leading-relaxed">{reference.text}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
            {reference.year ? <span className="font-mono">{reference.year}</span> : null}
            {reference.journal ? <span>{reference.journal}</span> : null}
            {reference.link ? <a href={reference.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">{/doi\.org/u.test(reference.link) ? 'DOI' : /\/\d+\/$/u.test(reference.link) ? say("PubMed") : say('Buscar no PubMed')}<ExternalLink className="size-3" aria-hidden /></a> : null}
          </p>
        </div>
      </li>)}
    </ol>
  </div>;
}

type DetailRow = {
  label: string;
  value: string;
  href?: string;
  copy?: boolean;
  formula?: boolean;
  phrase?: boolean;
  wide?: boolean;
};

function FormulaText({ value }: { value: string }) {
  const chemical = /^[A-Za-z0-9()[\]+\-·.]+$/u.test(value) && /\d/u.test(value);
  if (!chemical) return <span className="font-mono text-base">{value}</span>;
  return <span className="font-mono text-lg leading-none tracking-tight">{value.split(/(\d+)/u).map((part, index) => (
    /\d/u.test(part) ? <sub key={`${part}-${index}`} className="text-[0.65em]">{part}</sub> : <span key={`${part}-${index}`}>{part}</span>
  ))}</span>;
}

function FactValue({ row }: { row: DetailRow }) {
  if (row.formula) return <FormulaText value={row.value} />;
  if (!row.href) return row.value;
  return <a href={row.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-accent">{row.value}<ExternalLink className="size-3 shrink-0" aria-hidden /></a>;
}

function FactTile({ row }: { row: DetailRow }) {
  const say = useUiSay();
  let valueClass = 'mt-1 break-words font-mono text-sm';
  if (row.formula) valueClass = 'mt-1';
  else if (row.phrase) valueClass = 'mt-1 text-sm leading-snug';
  return <div className="bg-card px-3 py-3">
    <div className="flex items-start justify-between gap-2">
      <dt className="text-[11px] leading-4 text-muted">{row.label}</dt>
      {row.copy ? <CopyValue value={row.value} label={row.label} /> : null}
    </div>
    <dd className={valueClass}><FactValue row={row} /></dd>
  </div>;
}

/** Chemical identity: formula up front, short facts in a grid, long phrases on their own row. */
export function TechDetails({ rows }: { rows: DetailRow[] }) {
  if (!rows.length) return null;
  const lead = rows.filter((row) => row.formula);
  const wide = rows.filter((row) => row.wide && !row.formula);
  const cells = rows.filter((row) => !row.formula && !row.wide);
  return <div className="mt-3 overflow-hidden rounded-xl border border-border bg-border" data-testid="tech-details">
    <dl className="grid gap-px">
      {lead.map((row) => <FactTile key={row.label} row={row} />)}
      {cells.length ? <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-px">{cells.map((row) => <FactTile key={row.label} row={row} />)}</div> : null}
      {wide.map((row) => <FactTile key={row.label} row={row} />)}
    </dl>
  </div>;
}

function noonToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
}

function shiftDay(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}


/** Discard day from a mixing day and the published shelf range. Starts today. Local only. */
export function DiscardDate({ minDays, maxDays }: { minDays: number; maxDays: number }) {
  const say = useUiSay();
  const date = useUiDate();
  const dayLabel = (value: Date) => date(value, { day: '2-digit', month: 'short', year: 'numeric' });
  const [mixed, setMixed] = useState(noonToday);
  const step = 'inline-flex size-10 items-center justify-center rounded-xl border border-border text-lg';
  return <div className="py-2" data-testid="discard-date">
    <p className="text-xs text-muted">{say('Data em que o frasco foi preparado')}</p>
    <div className="mt-1 flex items-center gap-2">
      <button type="button" className={step} aria-label={say('Dia anterior')} onClick={() => setMixed((current) => shiftDay(current, -1))}>−</button>
      <p className="font-mono text-sm">{dayLabel(mixed)}</p>
      <button type="button" className={step} aria-label={say('Dia seguinte')} onClick={() => setMixed((current) => shiftDay(current, 1))}>+</button>
    </div>
    <p className="mt-3 text-sm" aria-live="polite">{minDays === maxDays ? <>{say('Descarte descrito em')} <strong className="font-mono">{dayLabel(shiftDay(mixed, maxDays))}</strong>.</> : <>{say('Descarte descrito entre')} <strong className="font-mono">{dayLabel(shiftDay(mixed, minDays))}</strong> {say('e')} <strong className="font-mono">{dayLabel(shiftDay(mixed, maxDays))}</strong>.</>}</p>
  </div>;
}

/** Blend components: choose one to see its own published facts. */
export function BlendPicker({ components }: { components: { slug: string; name: string; href?: string; facts: [string, string][] }[] }) {
  const say = useUiSay();
  const [current, setCurrent] = useState(0);
  if (!components.length) return null;
  const component = components[current];
  return <div data-testid="blend-picker">
    <div className="flex flex-wrap gap-2" role="tablist" aria-label={say('Componentes da mistura')}>
      {components.map((item, index) => <button type="button" role="tab" key={item.slug} aria-selected={index === current} onClick={() => setCurrent(index)} className="min-h-10 rounded-xl border border-border px-3 text-xs font-medium transition hover:border-accent aria-selected:border-accent aria-selected:bg-accent/10">{item.name}</button>)}
    </div>
    <div role="tabpanel" className="mt-4 rounded-2xl border border-border bg-card/50 p-4">
      {component.facts.length ? <dl className="grid gap-3 sm:grid-cols-3">{component.facts.map(([label, value]) => <div key={label}><dt className="text-[11px] text-muted">{say(label)}</dt><dd className="font-mono text-sm">{value}</dd></div>)}</dl> : <p className="text-xs text-muted">{say('Este componente ainda não tem dados resumidos.')}</p>}
      {component.href ? <a href={component.href} className="mt-4 inline-block text-xs text-accent hover:underline">{say('Abrir a ficha de')} {component.name}</a> : null}
    </div>
  </div>;
}
