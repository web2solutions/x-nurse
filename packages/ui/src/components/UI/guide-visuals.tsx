'use client';

import { useId, useState } from 'react';
import { scaleLinear } from 'd3-scale';
import {
  Beaker, ClipboardCheck, Droplets, FlaskConical, ShieldCheck, Snowflake, Syringe,
} from 'lucide-react';
import { GuideDisclosure, GuideText } from './guide-content';
import { AnatomyFigure, GuidePhoto, SkinSection, VialArt } from './guide/anatomy';
import {
  bodySites, mentionsRotation, needleAngles, type BodySide, type BodySite,
} from '../../guide-topics';

/** Editorial diagram of the preparation: sealed powder, diluent down the glass, clear solution, syringe. */
export function PreparationArt() {
  const id = useId().replace(/[^a-zA-Z0-9_-]/gu, '');
  return <GuidePhoto mediaKey="prep-reconstitution"><svg viewBox="0 0 360 160" className="h-full max-w-full" role="img" aria-label="Frasco com pó, diluente escorrendo pela parede, solução reconstituída e seringa">
    <defs><linearGradient id={`${id}-flow`} x1="0" x2="1"><stop stopColor="#38bdf8" stopOpacity=".2" /><stop offset="1" stopColor="#38bdf8" /></linearGradient></defs>
    <VialArt mixed={false} x={8} y={4} width={84} height={148} />
    <path d="M100 80h44" stroke={`url(#${id}-flow)`} strokeWidth="3" strokeLinecap="round" /><path d="m138 72 9 8-9 8" fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M122 60q4 8 0 12q-4-4 0-12Z" fill="#7dd3fc" />
    <VialArt mixed fill={0.5} x={152} y={4} width={84} height={148} />
    <g transform="translate(252 28) rotate(62 40 60)"><rect x="18" y="20" width="44" height="100" rx="5" fill="#dbeafe" fillOpacity=".22" stroke="#93a8c6" strokeWidth="1.5" /><rect x="20" y="78" width="40" height="40" fill="#38bdf8" fillOpacity=".5" /><rect x="20" y="72" width="40" height="7" rx="2" fill="#0f172a" /><rect x="36" y="2" width="8" height="70" fill="#cbd5e1" fillOpacity=".8" /><path d="M30 120h20l-4 10h-12Zm10 10v24" fill="#fb923c" stroke="#cbd5e1" strokeWidth="1.4" />{[34, 48, 62, 76, 90, 104].map((y) => <path key={y} d={`M18 ${y}h9`} stroke="#334155" strokeWidth="1.2" />)}</g>
  </svg></GuidePhoto>;
}

export function MaterialsGrid({ materials }: { materials: string[] }) {
  return <ul className="guide-fill-3 !gap-3" aria-label="Materiais descritos">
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
      <div className="my-5 flex items-end justify-center gap-6">
        <GuidePhoto mediaKey={state === 'sealed' ? 'vial-powder' : 'vial-mixed'} className="w-32"><VialArt mixed={state === 'mixed'} fill={0.55} className="h-40" label={state === 'sealed' ? 'Frasco lacrado com o pó no fundo' : 'Frasco com a solução reconstituída'} /></GuidePhoto>
        {sealedDays && mixedDays ? <div className="flex h-36 items-end gap-2" aria-hidden>
          {[sealedDays, mixedDays].map((value, index) => <div key={index} className="flex w-7 flex-col items-center gap-1"><span className="font-mono text-[10px] text-muted">{value}d</span><span className={`w-full rounded-t-md ${index === (state === 'sealed' ? 0 : 1) ? 'bg-accent' : 'bg-border'}`} style={{ height: `${Math.max(6, (value / Math.max(sealedDays, mixedDays)) * 100)}px` }} /></div>)}
        </div> : null}
      </div>
      <div aria-live="polite"><p className="text-xs text-muted">{state === 'sealed' ? 'Prazo lacrado informado' : 'Prazo após reconstituição informado'}</p><p className="mt-2 font-mono text-2xl font-semibold">{days === null || days === undefined ? publishedText || 'Consulte o rótulo' : `${days} dias`}</p></div>
      {temperature ? <p className="mt-4 flex items-center gap-2 border-t border-border pt-4 text-sm text-accent"><Snowflake className="size-4 shrink-0" aria-hidden />Temperatura descrita: {temperature}</p> : null}
    </div>
    {content ? <div><h3 className="mb-4 text-base font-semibold">Conservação e cuidados</h3><GuideText content={content} /></div> : <p className="self-center text-sm text-muted">Confira os prazos e as condições do registro. A validade do seu item depende também do rótulo e da data de preparo.</p>}
  </div>;
}

export function TechniqueWidget({ content, additional }: { content: string; additional?: string }) {
  const all = `${content} ${additional ?? ''}`;
  const named = bodySites(content);
  const angles = needleAngles(all);
  const rotation = mentionsRotation(all) && named.length > 1;
  const hasBack = named.some((site) => site.side === 'costas');
  const [selected, setSelected] = useState<string | null>(null);
  const [side, setSide] = useState<BodySide>(named[0]?.side ?? 'frente');
  const pick = (site: BodySite) => {
    setSelected(site.label);
    setSide(site.side);
  };
  const shown = named.filter((site) => site.side === side);
  const sideButton = 'min-h-9 rounded-lg px-3 text-xs aria-pressed:bg-accent/15 aria-pressed:text-accent';
  return <div className="grid gap-6 md:grid-cols-[280px_minmax(0,1fr)]">
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-background/50 p-5">
        {hasBack ? <div className="mb-3 flex justify-center gap-1" role="group" aria-label="Vista do corpo">
          {(['frente', 'costas'] as const).map((value) => <button key={value} type="button" className={sideButton} aria-pressed={side === value} onClick={() => setSide(value)}>{value === 'frente' ? 'Frente' : 'Costas'}</button>)}
        </div> : null}
        <GuidePhoto mediaKey={side === 'frente' ? 'body-front' : 'body-back'}><AnatomyFigure view={side} className="h-72" label={`Diagrama corporal ilustrativo dos locais citados no texto, vista ${side === 'frente' ? 'de frente' : 'de costas'}`} sites={shown.map((region) => ({ ...region, order: rotation ? named.indexOf(region) + 1 : undefined, on: selected === region.label }))} /></GuidePhoto>
        <p className="text-center text-[11px] text-muted">Ilustração dos locais citados · sem registro pessoal</p>
      </div>
    </div>
    <div className="min-w-0">
      {named.length ? <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Locais citados">{named.map((region) => <button key={region.label} type="button" onClick={() => pick(region)} aria-pressed={selected === region.label} className="min-h-10 rounded-xl border border-border px-4 text-sm aria-pressed:border-accent aria-pressed:bg-accent/10">{region.label}</button>)}</div> : null}
      {selected ? <p className="mb-4 text-sm text-accent" role="status">{selected} destacado na ilustração.</p> : null}
      {rotation ? <ol className="mb-4 flex flex-wrap gap-2 text-xs text-muted" aria-label="Ordem de rodízio na ordem do texto">
        {named.map((region, index) => <li key={region.label} className="rounded-full border border-border px-3 py-1"><span className="font-mono text-accent">{index + 1}</span> {region.label}</li>)}
      </ol> : null}
      <GuideText content={content} />
      {angles.length ? <div className="mt-5 max-w-xl"><GuidePhoto mediaKey="skin-section"><SkinSection angles={angles} /></GuidePhoto></div> : null}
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
    <div className="guide-fill-3 !gap-3" role="group" aria-label={title}>
      {rows.map((item, index) => <button type="button" key={index} aria-pressed={selected === index} onClick={() => setSelected(index)} className="min-w-0 rounded-2xl border border-border bg-background/40 p-4 text-left aria-pressed:border-accent aria-pressed:bg-accent/5">
        <p className="text-xs text-muted">{String(translated[String(item.name)] ?? item.name ?? `Registro ${index + 1}`)}</p><p className="mt-2 break-words font-mono text-xl font-semibold">{String(item.dose ?? item.vial ?? item.concentration ?? index + 1)}</p>
        {numeric ? <svg viewBox="0 0 100 4" role="img" aria-label={`${amounts[index]} mcg descritos`} className="mt-4 w-full"><rect width="100" height="4" rx="2" fill="#243249" /><rect width={scale(amounts[index])} height="4" rx="2" fill="#38bdf8" /></svg> : null}
      </button>)}
    </div>
    {numeric ? <p className="mt-3 text-xs text-muted">Quantidade citada, em mcg. Comparação entre registros; não é uma dose pessoal.</p> : null}
    <dl className="mt-4 grid gap-4 rounded-xl border border-border bg-background/30 p-5 sm:grid-cols-2" aria-live="polite">{Object.entries(row).filter(([, value]) => value !== null && value !== '').map(([key, value]) => <div key={key}><dt className="text-xs text-muted">{known[key] ?? 'Detalhe'}</dt><dd className="mt-1 break-words text-sm">{translated[String(value)] ?? String(value)}</dd></div>)}</dl>
  </div>;
}
