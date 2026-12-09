'use client';

import { useId, useState } from 'react';
import { scaleLinear } from 'd3-scale';
import {
  Beaker, ClipboardCheck, Droplets, FlaskConical, ShieldCheck, Snowflake, Sun, Syringe,
} from 'lucide-react';
import { GuideDisclosure, GuideText } from './guide-content';

/** Editorial diagrams explain the process; neither image is presented as a molecular identity. */
export function PreparationArt() {
  const id = useId().replace(/:/gu, '');
  return <svg viewBox="0 0 360 160" className="h-full max-w-full" aria-hidden="true">
    <defs><linearGradient id={`${id}-fluid`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#4265f9" stopOpacity=".8" /><stop offset="1" stopColor="#38bdf8" stopOpacity=".15" /></linearGradient></defs>
    <ellipse cx="90" cy="144" rx="58" ry="8" fill="#4265f9" opacity=".12" />
    <path d="M63 40h54v20l10 12v57q0 9-10 9H63q-10 0-10-9V72l10-12Z" fill="#152442" stroke="#7592dd" strokeWidth="2" />
    <path d="M55 94h70v34q0 8-9 8H64q-9 0-9-8Z" fill={`url(#${id}-fluid)`} />
    <rect x="61" y="29" width="58" height="14" rx="4" fill="#4265f9" /><path d="M72 53h35" stroke="#95b2f3" strokeWidth="3" strokeLinecap="round" />
    <path d="M147 82h60m-10-9 10 9-10 9" fill="none" stroke="#38bdf8" strokeWidth="2" />
    <g transform="translate(224 23) rotate(24 35 60)"><path d="M30 7v25m-12-25h24M12 32h48v67H12Z" fill="#152442" stroke="#94b6e7" strokeWidth="2" /><path d="M14 68h44v29H14Z" fill={`url(#${id}-fluid)`} /><path d="M24 100h24l-7 12H31Zm12 12v27" fill="none" stroke="#b9cce8" strokeWidth="2" />{[44, 54, 64, 74, 84].map((y) => <path key={y} d={`M46 ${y}h12`} stroke="#b9cce8" />)}</g>
    <circle cx="318" cy="36" r="16" fill="#38bdf8" fillOpacity=".1" stroke="#38bdf8" strokeOpacity=".4" /><path d="m311 36 5 5 9-10" fill="none" stroke="#38bdf8" strokeWidth="2" />
  </svg>;
}

export function MaterialsGrid({ materials }: { materials: string[] }) {
  return <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Materiais descritos">
    {materials.map((material, index) => {
      let Icon = FlaskConical;
      if (/seringa|syringe/iu.test(material)) Icon = Syringe;
      else if (/água|agua|water|diluente/iu.test(material)) Icon = Droplets;
      else if (/álcool|alcool|swab|luva/iu.test(material)) Icon = ShieldCheck;
      else if (/descarte|perfuro|recipiente/iu.test(material)) Icon = ClipboardCheck;
      return <li key={`${index}-${material}`} className="flex items-center gap-4 rounded-2xl border border-border bg-background/40 p-4"><span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent/5 text-accent"><Icon className="size-6" aria-hidden /></span><span className="text-sm leading-relaxed">{material}</span></li>;
    })}
  </ul>;
}

export function StorageWidget({ temperature, sealedDays, mixedDays, sealedText, mixedText, content }: {
  temperature?: string; sealedDays?: number | null; mixedDays?: number | null;
  sealedText?: string; mixedText?: string; content?: string;
}) {
  const [state, setState] = useState<'sealed' | 'mixed'>('sealed');
  const days = state === 'sealed' ? sealedDays : mixedDays;
  const publishedText = state === 'sealed' ? sealedText : mixedText;
  return <div className="grid gap-6 md:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]">
    <div className="rounded-2xl border border-accent/20 bg-accent/5 p-6">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Estado do produto">
        <button type="button" aria-pressed={state === 'sealed'} onClick={() => setState('sealed')} className="min-h-10 rounded-xl border border-border px-4 text-sm aria-pressed:border-accent aria-pressed:bg-accent/10">Lacrado</button>
        <button type="button" aria-pressed={state === 'mixed'} onClick={() => setState('mixed')} className="min-h-10 rounded-xl border border-border px-4 text-sm aria-pressed:border-accent aria-pressed:bg-accent/10">Reconstituído</button>
      </div>
      <div className="my-7 flex items-center justify-center gap-6" aria-hidden><Snowflake className="size-16 text-accent" strokeWidth={1} /><div className="h-16 w-px bg-border" /><Sun className="size-12 text-muted" strokeWidth={1} /></div>
      <div aria-live="polite"><p className="text-xs text-muted">{state === 'sealed' ? 'Prazo lacrado informado' : 'Prazo após reconstituição informado'}</p><p className="mt-2 font-mono text-2xl font-semibold">{days === null || days === undefined ? publishedText || 'Consulte o rótulo' : `${days} dias`}</p></div>
      {temperature ? <p className="mt-4 border-t border-border pt-4 text-sm text-accent">Temperatura descrita: {temperature}</p> : null}
    </div>
    {content ? <div><h3 className="mb-4 text-base font-semibold">Conservação e cuidados</h3><GuideText content={content} /></div> : <p className="self-center text-sm text-muted">Confira os prazos e as condições do registro. A validade do seu item depende também do rótulo e da data de preparo.</p>}
  </div>;
}

export function TechniqueWidget({ content, additional }: { content: string; additional?: string }) {
  const named = [
    { label: 'Abdômen', pattern: /abd[oô]men/iu, cx: 100, cy: 104, rx: 17, ry: 14 },
    { label: 'Coxa', pattern: /coxa/iu, cx: 87, cy: 157, rx: 9, ry: 22 },
  ].filter((region) => region.pattern.test(content));
  const [selected, setSelected] = useState<string | null>(null);
  return <div className="grid gap-6 md:grid-cols-[220px_minmax(0,1fr)]">
    <div className="rounded-2xl border border-border bg-background/50 p-5">
      <svg viewBox="0 0 200 240" className="mx-auto h-60 max-w-full" role="img" aria-label="Diagrama corporal ilustrativo dos locais citados no texto">
        <circle cx="100" cy="24" r="17" fill="#1c2d4c" stroke="#7694c8" /><path d="M81 47q19 7 38 0l15 13 16 62-10 4-18-44-4 51 6 88-13 2-11-72-11 72-13-2 6-88-4-51-18 44-10-4 16-62Z" fill="#142139" stroke="#7694c8" strokeWidth="1.5" />
        {named.map((region) => <ellipse key={region.label} cx={region.cx} cy={region.cy} rx={region.rx} ry={region.ry} fill="#4265f9" fillOpacity={selected === region.label ? 0.8 : 0.2} stroke="#38bdf8" strokeWidth={selected === region.label ? 3 : 1} />)}
      </svg>
      <p className="text-center text-[11px] text-muted">Ilustração dos locais citados · sem registro pessoal</p>
    </div>
    <div className="min-w-0">
      {named.length ? <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Locais citados">{named.map((region) => <button key={region.label} type="button" onClick={() => setSelected(region.label)} aria-pressed={selected === region.label} className="min-h-10 rounded-xl border border-border px-4 text-sm aria-pressed:border-accent aria-pressed:bg-accent/10">{region.label}</button>)}</div> : null}
      {selected ? <p className="mb-4 text-sm text-accent" role="status">{selected} destacado na ilustração.</p> : null}
      <GuideText content={content} />
      {additional && additional !== content ? <div className="mt-4"><GuideDisclosure title="Etapas descritas no registro" content={additional} /></div> : null}
    </div>
  </div>;
}

export function PublishedRows({ rows, title }: { rows: Record<string, string | number | null>[]; title: string }) {
  const [selected, setSelected] = useState(0);
  const row = rows[Math.min(selected, rows.length - 1)];
  if (!row) return null;
  const known: Record<string, string> = {
    vial: 'Apresentação', ml: 'Diluente (mL)', concentration: 'Concentração', name: 'Faixa',
    dose: 'Quantidade descrita', frequency: 'Frequência descrita', route: 'Via descrita',
    duration: 'Duração descrita', sourceType: 'Classificação', note: 'Observação',
  };
  const translated: Record<string, string> = {
    community: 'Relato da comunidade', Beginner: 'Iniciante', Moderate: 'Moderada',
    Aggressive: 'Avançada', Daily: 'Diária', subcutaneous: 'Subcutânea',
  };
  const values = rows.map((item) => typeof item.dose === 'string' ? item.dose.match(/^(\d+(?:[.,]\d+)?)\s*(mcg|µg|mg)$/iu) : null);
  const numeric = values.length > 0 && values.every(Boolean);
  const amounts = values.map((value) => (value ? Number(value[1].replace(',', '.')) * (value[2].toLowerCase() === 'mg' ? 1000 : 1) : 0));
  const scale = scaleLinear().domain([0, Math.max(...amounts, 1)]).range([0, 100]);
  return <div>
    <h3 className="mb-4 flex items-center gap-2 text-base font-semibold"><Beaker className="size-4 text-accent" aria-hidden />{title}</h3>
    <div className="grid gap-3 sm:grid-cols-3" role="group" aria-label={title}>
      {rows.map((item, index) => <button type="button" key={index} aria-pressed={selected === index} onClick={() => setSelected(index)} className="min-w-0 rounded-2xl border border-border bg-background/40 p-4 text-left aria-pressed:border-accent aria-pressed:bg-accent/5">
        <p className="text-xs text-muted">{String(translated[String(item.name)] ?? item.name ?? `Registro ${index + 1}`)}</p><p className="mt-2 break-words font-mono text-xl font-semibold">{String(item.dose ?? item.vial ?? item.concentration ?? index + 1)}</p>
        {numeric ? <svg viewBox="0 0 100 4" role="img" aria-label={`${amounts[index]} mcg descritos`} className="mt-4 w-full"><rect width="100" height="4" rx="2" fill="#243249" /><rect width={scale(amounts[index])} height="4" rx="2" fill="#38bdf8" /></svg> : null}
      </button>)}
    </div>
    {numeric ? <p className="mt-3 text-xs text-muted">Quantidade citada, em mcg. Comparação entre registros; não é uma dose pessoal.</p> : null}
    <dl className="mt-4 grid gap-4 rounded-xl border border-border bg-background/30 p-5 sm:grid-cols-2" aria-live="polite">{Object.entries(row).filter(([, value]) => value !== null && value !== '').map(([key, value]) => <div key={key}><dt className="text-xs text-muted">{known[key] ?? 'Detalhe'}</dt><dd className="mt-1 break-words text-sm">{translated[String(value)] ?? String(value)}</dd></div>)}</dl>
  </div>;
}
