'use client';

import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { Combo, Reference } from '../../../guide-model';
import { CopyValue } from './guide-chrome';

/**
 * Published combinations around the product: peptides on the inner ring, supplements on the outer
 * ring. Names that match a catalog product link to its guide. No price, no purchase.
 */
export function ComboNetwork({ name, combos, hrefFor }: { name: string; combos: Combo[]; hrefFor: Record<string, string> }) {
  const [group, setGroup] = useState<'all' | Combo['group']>('all');
  const [focus, setFocus] = useState<string | null>(null);
  if (!combos.length) return null;
  const shown = combos.filter((combo) => group === 'all' || combo.group === group);
  const place = (combo: Combo, index: number, list: Combo[]) => {
    const ring = list.filter((item) => item.group === combo.group);
    const position = ring.indexOf(combo);
    const radius = combo.group === 'peptide' ? 105 : 165;
    const angle = (position / Math.max(1, ring.length)) * Math.PI * 2 - Math.PI / 2 + (combo.group === 'supplement' ? 0.3 : 0);
    return { x: 200 + Math.cos(angle) * radius, y: 200 + Math.sin(angle) * radius, index };
  };
  const current = combos.find((combo) => combo.name === focus);
  const groups = [...new Set(combos.map((combo) => combo.group))];
  return <div data-testid="combo-network">
    {groups.length > 1 ? <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar combinações">
      {(['all', ...groups] as const).map((item) => <button type="button" key={item} aria-pressed={group === item} onClick={() => setGroup(item)} className="min-h-9 rounded-full border border-border px-3 text-xs transition hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/10">{item === 'all' ? 'Todas' : item === 'peptide' ? 'Peptídeos' : 'Suplementos'}</button>)}
    </div> : null}
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <svg viewBox="0 0 400 400" className="mx-auto h-auto w-full max-w-[420px]" role="img" aria-label={`${name} e ${shown.length} combinações descritas`}>
        <circle cx="200" cy="200" r="105" fill="none" className="stroke-border" strokeDasharray="3 5" />
        <circle cx="200" cy="200" r="165" fill="none" className="stroke-border" strokeDasharray="3 5" />
        {shown.map((combo, index) => {
          const point = place(combo, index, shown);
          const on = focus === combo.name;
          return <g key={combo.name} className="cursor-pointer" onClick={() => setFocus(on ? null : combo.name)}>
            <line x1="200" y1="200" x2={point.x} y2={point.y} className={on ? 'stroke-accent' : 'stroke-border'} strokeWidth={on ? 2 : 1} />
            <circle cx={point.x} cy={point.y} r={on ? 9 : 7} className={combo.group === 'peptide' ? 'fill-accent' : 'fill-info'} />
            <text x={point.x} y={point.y + (point.y > 200 ? 22 : -14)} textAnchor="middle" className="fill-foreground text-[11px]">{combo.name.length > 18 ? `${combo.name.slice(0, 17)}…` : combo.name}</text>
          </g>;
        })}
        <circle cx="200" cy="200" r="34" className="fill-primary/25 stroke-primary" strokeWidth="2" />
        <text x="200" y="204" textAnchor="middle" className="fill-foreground text-[12px] font-semibold">{name.length > 12 ? `${name.slice(0, 11)}…` : name}</text>
      </svg>
      <div>
        {current ? <p className="mb-3 rounded-xl border border-accent/30 bg-accent/5 p-3 text-sm"><strong>{current.name}.</strong> <span className="text-muted">{current.reason || 'Associação citada sem justificativa no registro.'}</span></p> : null}
        <ul className="grid gap-2 sm:grid-cols-2">
          {shown.map((combo) => {
            const href = hrefFor[combo.name.toLowerCase()];
            return <li key={combo.name} className="rounded-xl border border-border bg-card/50 p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <button type="button" onClick={() => setFocus(combo.name)} className="text-left font-medium hover:text-accent">{combo.name}</button>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${combo.group === 'peptide' ? 'bg-accent/10 text-accent' : 'bg-info/10 text-info'}`}>{combo.group === 'peptide' ? 'peptídeo' : 'suplemento'}</span>
              </div>
              {combo.reason ? <p className="mt-1 text-xs leading-relaxed text-muted">{combo.reason}</p> : null}
              {href ? <a href={href} className="mt-2 inline-block text-xs text-accent hover:underline">Ver ficha</a> : null}
            </li>;
          })}
        </ul>
      </div>
    </div>
  </div>;
}

/** Bibliography entries with year sort and DOI/PMID links; a plain search link otherwise. */
export function ReferenceList({ references }: { references: Reference[] }) {
  const [order, setOrder] = useState<'index' | 'year'>('index');
  if (!references.length) return null;
  const sorted = [...references].sort((a, b) => order === 'year' ? (b.year ?? 0) - (a.year ?? 0) : a.index - b.index);
  return <div data-testid="reference-list">
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="text-sm font-semibold">Bibliografia do registro</h3>
      <label className="text-xs text-muted">Ordenar <select value={order} onChange={(event) => setOrder(event.target.value as 'index' | 'year')} className="ml-1 min-h-9 rounded-lg border border-border bg-card px-2 text-xs text-foreground"><option value="index">Numeração</option><option value="year">Mais recentes</option></select></label>
    </div>
    <ol className="space-y-3 text-sm">
      {sorted.map((reference) => <li key={`${reference.index}-${reference.text.slice(0, 24)}`} className="flex gap-3">
        <span className="mt-0.5 w-6 shrink-0 text-right font-mono text-xs text-subtle">{reference.index}.</span>
        <div className="min-w-0">
          <p className="break-words leading-relaxed">{reference.text}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
            {reference.year ? <span className="font-mono">{reference.year}</span> : null}
            {reference.journal ? <span>{reference.journal}</span> : null}
            {reference.link ? <a href={reference.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">{/doi\.org/u.test(reference.link) ? 'DOI' : /\/\d+\/$/u.test(reference.link) ? 'PubMed' : 'Buscar no PubMed'}<ExternalLink className="size-3" aria-hidden /></a> : null}
          </p>
        </div>
      </li>)}
    </ol>
  </div>;
}

/** Stored identifiers with copy buttons and public database links. */
export function TechDetails({ rows }: { rows: { label: string; value: string; href?: string }[] }) {
  if (!rows.length) return null;
  return <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="tech-details">
    {rows.map((row) => <div key={row.label} className="min-w-0 rounded-xl border border-border bg-card/50 p-4">
      <dt className="flex items-center justify-between gap-2 text-xs text-muted">{row.label}<CopyValue value={row.value} label={row.label} /></dt>
      <dd className="mt-1 break-words font-mono text-sm">{row.href ? <a href={row.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-accent">{row.value}<ExternalLink className="size-3" aria-hidden /></a> : row.value}</dd>
    </div>)}
  </dl>;
}

/** Discard date from a mixing date and the published shelf range. Local only. */
export function DiscardDate({ minDays, maxDays }: { minDays: number; maxDays: number }) {
  const [mixed, setMixed] = useState('');
  const date = mixed ? new Date(`${mixed}T12:00:00`) : null;
  const add = (days: number) => {
    if (!date) return '';
    const copy = new Date(date);
    copy.setDate(copy.getDate() + days);
    return copy.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  return <div className="rounded-2xl border border-border bg-card/50 p-4" data-testid="discard-date">
    <label className="text-xs text-muted">Data em que o frasco foi preparado<input type="date" value={mixed} onChange={(event) => setMixed(event.target.value)} className="mt-1 block min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground" /></label>
    <p className="mt-3 text-sm" aria-live="polite">{date ? (minDays === maxDays ? <>Descarte descrito em <strong className="font-mono">{add(maxDays)}</strong>.</> : <>Descarte descrito entre <strong className="font-mono">{add(minDays)}</strong> e <strong className="font-mono">{add(maxDays)}</strong>.</>) : <span className="text-muted">Escolha a data para ver o descarte pelo prazo de {minDays === maxDays ? `${maxDays}` : `${minDays}–${maxDays}`} dias.</span>}</p>
  </div>;
}

/** Blend components: choose one to see its own published facts. */
export function BlendPicker({ components }: { components: { slug: string; name: string; href: string; facts: [string, string][] }[] }) {
  const [current, setCurrent] = useState(0);
  if (!components.length) return null;
  const component = components[current];
  return <div data-testid="blend-picker">
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Componentes da mistura">
      {components.map((item, index) => <button type="button" role="tab" key={item.slug} aria-selected={index === current} onClick={() => setCurrent(index)} className="min-h-10 rounded-xl border border-border px-3 text-xs font-medium transition hover:border-accent aria-selected:border-accent aria-selected:bg-accent/10">{item.name}</button>)}
    </div>
    <div role="tabpanel" className="mt-4 rounded-2xl border border-border bg-card/50 p-4">
      {component.facts.length ? <dl className="grid gap-3 sm:grid-cols-3">{component.facts.map(([label, value]) => <div key={label}><dt className="text-[11px] text-muted">{label}</dt><dd className="font-mono text-sm">{value}</dd></div>)}</dl> : <p className="text-xs text-muted">Este componente ainda não tem dados resumidos.</p>}
      <a href={component.href} className="mt-4 inline-block text-xs text-accent hover:underline">Abrir a ficha de {component.name}</a>
    </div>
  </div>;
}
