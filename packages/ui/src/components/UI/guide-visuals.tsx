'use client';

import { useUiSay } from '../../ui-locale';

import { useId, useState } from 'react';
import {
  ClipboardCheck, Droplets, FlaskConical, ShieldCheck, Snowflake, Syringe,
} from 'lucide-react';
import { GuideModel } from '../../guide-model';
import PublishedText from '../../published-text';
import { publishedSentences } from '../../step-wizard';
import { GuideDisclosure, GuideText } from './guide-content';
import { AnatomyFigure, GuidePhoto, SkinSection, VialArt } from './guide/anatomy';
import {
  applicationAreas, bodySites, figureMarks, mentionsRotation, needleAngles,
  type ApplicationArea, type BodySide,
} from '../../guide-topics';

/** Editorial diagram of the preparation: sealed powder, diluent down the glass, clear solution, syringe. */
export function PreparationArt() {
  const say = useUiSay();
  const id = useId().replace(/[^a-zA-Z0-9_-]/gu, '');
  return <GuidePhoto mediaKey="prep-reconstitution"><svg viewBox="0 0 360 160" className="h-full max-w-full" role="img" aria-label={say("Frasco com pó, diluente escorrendo pela parede, solução reconstituída e seringa")}>
    <defs><linearGradient id={`${id}-flow`} x1="0" x2="1"><stop stopColor="#38bdf8" stopOpacity=".2" /><stop offset="1" stopColor="#38bdf8" /></linearGradient></defs>
    <VialArt mixed={false} x={8} y={4} width={84} height={148} />
    <path d="M100 80h44" stroke={`url(#${id}-flow)`} strokeWidth="3" strokeLinecap="round" /><path d="m138 72 9 8-9 8" fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M122 60q4 8 0 12q-4-4 0-12Z" fill="#7dd3fc" />
    <VialArt mixed fill={0.5} x={152} y={4} width={84} height={148} />
    <g transform="translate(252 28) rotate(62 40 60)"><rect x="18" y="20" width="44" height="100" rx="5" fill="#dbeafe" fillOpacity=".22" stroke="#93a8c6" strokeWidth="1.5" /><rect x="20" y="78" width="40" height="40" fill="#38bdf8" fillOpacity=".5" /><rect x="20" y="72" width="40" height="7" rx="2" fill="#0f172a" /><rect x="36" y="2" width="8" height="70" fill="#cbd5e1" fillOpacity=".8" /><path d="M30 120h20l-4 10h-12Zm10 10v24" fill="#fb923c" stroke="#cbd5e1" strokeWidth="1.4" />{[34, 48, 62, 76, 90, 104].map((y) => <path key={y} d={`M18 ${y}h9`} stroke="#334155" strokeWidth="1.2" />)}</g>
  </svg></GuidePhoto>;
}

export function MaterialsGrid({ materials }: { materials: string[] }) {
  const say = useUiSay();
  return <ul className="guide-fill-3 !gap-3" aria-label={say("Materiais descritos")}>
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
  const say = useUiSay();
  const [state, setState] = useState<'sealed' | 'mixed'>('sealed');
  const days = state === 'sealed' ? sealedDays : mixedDays;
  const publishedText = state === 'sealed' ? sealedText : mixedText;
  return <div className="grid gap-6 md:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]">
    <div className="rounded-2xl border border-accent/20 bg-accent/5 p-6">
      <div className="flex flex-wrap gap-2" role="group" aria-label={say("Estado do produto")}>
        <button type="button" aria-pressed={state === 'sealed'} onClick={() => setState('sealed')} className="min-h-10 rounded-xl border border-border px-4 text-sm aria-pressed:border-accent aria-pressed:bg-accent/10">{say("Lacrado")}</button>
        <button type="button" aria-pressed={state === 'mixed'} onClick={() => setState('mixed')} className="min-h-10 rounded-xl border border-border px-4 text-sm aria-pressed:border-accent aria-pressed:bg-accent/10">{say("Reconstituído")}</button>
      </div>
      <div className="my-5 flex items-end justify-center gap-6">
        <GuidePhoto mediaKey={state === 'sealed' ? 'vial-powder' : 'vial-mixed'} className="w-32"><VialArt mixed={state === 'mixed'} fill={0.55} className="h-40" label={state === 'sealed' ? say("Frasco lacrado com o pó no fundo") : say("Frasco com a solução reconstituída")} /></GuidePhoto>
        {sealedDays && mixedDays ? <div className="flex h-36 items-end gap-2" aria-hidden>
          {[sealedDays, mixedDays].map((value, index) => <div key={index} className="flex w-7 flex-col items-center gap-1"><span className="font-mono text-[10px] text-muted">{value}d</span><span className={`w-full rounded-t-md ${index === (state === 'sealed' ? 0 : 1) ? 'bg-accent' : 'bg-border'}`} style={{ height: `${Math.max(6, (value / Math.max(sealedDays, mixedDays)) * 100)}px` }} /></div>)}
        </div> : null}
      </div>
      <div aria-live="polite"><p className="text-xs text-muted">{state === 'sealed' ? say("Prazo lacrado informado") : say("Prazo após reconstituição informado")}</p><p className="mt-2 font-mono text-2xl font-semibold">{days === null || days === undefined ? publishedText || say("Consulte o rótulo") : `${days} dias`}</p></div>
      {temperature ? <p className="mt-4 flex items-center gap-2 border-t border-border pt-4 text-sm text-accent"><Snowflake className="size-4 shrink-0" aria-hidden />{say("Temperatura descrita:")} {temperature}</p> : null}
    </div>
    {content ? <div><h3 className="mb-4 text-base font-semibold">{say("Conservação e cuidados")}</h3><GuideText content={content} /></div> : <p className="self-center text-sm text-muted">{say("Confira os prazos e as condições do registro. A validade do seu item depende também do rótulo e da data de preparo.")}</p>}
  </div>;
}

/** Sentences the body figure has not already drawn. */
function figureLeft(content: string, rotationShown: boolean): string {
  return publishedSentences(PublishedText.plain(content)).filter((sentence) => {
    if (/sering|est[eé]ril|agulha/iu.test(sentence)) return true;
    if (/rod[ií]zio|rotacion|altern|irrit/iu.test(sentence)) return !rotationShown;
    if (/abd[oô]men|coxa|bra[cç]o|flanco|gl[uú]teo|subcut|local/iu.test(sentence)) return false;
    return true;
  }).join(' ');
}

export function TechniqueWidget({ content, additional }: { content: string; additional?: string }) {
  const say = useUiSay();
  const all = `${content} ${additional ?? ''}`;
  const areas = applicationAreas(all);
  const named = bodySites(all);
  const subcutaneous = /subcut/iu.test(all);
  const angles = needleAngles(all);
  const rotation = mentionsRotation(all) && named.length > 1;
  const hasBack = areas.some((site) => site.side === 'costas');
  const [selected, setSelected] = useState<string | null>(null);
  const [side, setSide] = useState<BodySide>(areas[0]?.side ?? 'frente');
  const pick = (site: ApplicationArea) => {
    setSelected(site.label);
    setSide(site.side);
  };
  const shown = areas.filter((site) => site.side === side);
  const marksFor = (list: ApplicationArea[]) => figureMarks(list).map((region) => ({
    ...region,
    order: region.caption && rotation
      ? named.findIndex((site) => site.label === region.label) + 1 || undefined
      : undefined,
    on: selected === region.label,
  }));
  const bothSides = subcutaneous && hasBack && areas.some((site) => site.side === 'frente');
  const leftover = areas.length ? figureLeft(content, rotation) : '';
  const sideButton = 'min-h-9 rounded-lg px-3 text-xs aria-pressed:bg-accent/15 aria-pressed:text-accent';
  const figureLabel = subcutaneous
    ? say("Áreas documentadas para aplicação subcutânea")
    : say("Locais citados no registro");
  const viewCard = (view: BodySide, list: ApplicationArea[]) => (
    <div className="rounded-2xl border border-border bg-background/50 p-4">
      <p className="mb-2 text-center text-xs font-medium text-foreground">{view === 'frente' ? say("Frente") : say("Costas")}</p>
      <GuidePhoto mediaKey={view === 'frente' ? 'body-front' : 'body-back'}>
        <AnatomyFigure view={view} className="h-72" label={`${figureLabel}, vista ${view === 'frente' ? say("da frente") : say("das costas")}`} sites={marksFor(list)} />
      </GuidePhoto>
      <ul className="mt-2 flex flex-wrap justify-center gap-1.5" aria-label={view === 'frente' ? say("Áreas da frente") : say("Áreas das costas")}>
        {list.map((region) => <li key={region.label} className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted">{say(region.label)}{region.cited ? say(" · citado") : ''}</li>)}
      </ul>
    </div>
  );
  return <div className="grid gap-6 md:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
    <div className="space-y-4">
      {bothSides ? <div className="space-y-3">
        <div className="flex justify-center gap-1 lg:hidden" role="group" aria-label={say("Vista do corpo")}>
          {(['frente', 'costas'] as const).map((value) => <button key={value} type="button" className={sideButton} aria-pressed={side === value} onClick={() => setSide(value)}>{value === 'frente' ? say("Frente") : say("Costas")}</button>)}
        </div>
        <div className="hidden gap-3 lg:grid lg:grid-cols-2">
          {viewCard('frente', areas.filter((site) => site.side === 'frente'))}
          {viewCard('costas', areas.filter((site) => site.side === 'costas'))}
        </div>
        <div className="lg:hidden">{viewCard(side, areas.filter((site) => site.side === side))}</div>
      </div> : <div className="rounded-2xl border border-border bg-background/50 p-5">
        {hasBack ? <div className="mb-3 flex justify-center gap-1" role="group" aria-label={say("Vista do corpo")}>
          {(['frente', 'costas'] as const).map((value) => <button key={value} type="button" className={sideButton} aria-pressed={side === value} onClick={() => setSide(value)}>{value === 'frente' ? say("Frente") : say("Costas")}</button>)}
        </div> : null}
        <GuidePhoto mediaKey={side === 'frente' ? 'body-front' : 'body-back'}><AnatomyFigure view={side} className="h-72" label={figureLabel} sites={marksFor(shown)} /></GuidePhoto>
      </div>}
      <p className="text-center text-[11px] text-muted">{subcutaneous ? say("As cinco áreas documentadas para aplicação subcutânea. O preenchido é o local citado no registro; o tracejado é a mesma via, nos dois lados do corpo.") : say("Ilustração dos locais citados · sem registro pessoal")}</p>
    </div>
    <div className="min-w-0">
      {areas.length ? <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={subcutaneous ? say("Áreas documentadas para aplicação subcutânea") : say("Locais citados")}>{areas.map((region) => <button key={region.label} type="button" onClick={() => pick(region)} aria-pressed={selected === region.label} className="min-h-10 rounded-xl border border-border px-4 text-sm aria-pressed:border-accent aria-pressed:bg-accent/10">{say(region.label)}{region.cited && subcutaneous ? <span className="ml-1.5 text-[10px] text-accent">{say("citado")}</span> : null}</button>)}</div> : null}
      {selected ? <p className="mb-4 text-sm text-accent" role="status">{say(selected)} {say("destacado na ilustração.")}</p> : null}
      {rotation ? <ol className="mb-4 flex flex-wrap gap-2 text-xs text-muted" aria-label={say("Ordem de rodízio na ordem do texto")}>
        {named.map((region, index) => <li key={region.label} className="rounded-full border border-border px-3 py-1"><span className="font-mono text-accent">{index + 1}</span> {say(region.label)}</li>)}
      </ol> : null}
      {areas.length ? (
        leftover ? <p className="text-sm leading-relaxed">{leftover}</p> : null
      ) : <GuideText content={content} />}
      {angles.length ? <div className="mt-5 max-w-xl"><GuidePhoto mediaKey="skin-section"><SkinSection angles={angles} /></GuidePhoto></div> : null}
      {additional && additional !== content ? <div className="mt-4"><GuideDisclosure title={say("Etapas descritas no registro")} content={additional} /></div> : null}
    </div>
  </div>;
}

export function PublishedRows({ rows, title }: { rows: Record<string, string | number | null>[]; title: string }) {
  const say = useUiSay();
  const [selected, setSelected] = useState(0);
  const row = rows[Math.min(selected, rows.length - 1)];
  if (!row) return null;
  const known: Record<string, string> = {
    vial: say("Apresentação"), ml: say("Diluente (mL)"), concentration: say("Concentração"), name: say("Faixa"),
    dose: say("Quantidade descrita"), frequency: say("Frequência descrita"), route: say("Via descrita"),
    duration: say("Duração descrita"), sourceType: say("Classificação"), note: say("Observação"),
  };
  const translated: Record<string, string> = {
    community: say("Relato da comunidade"), Beginner: say("Iniciante"), Moderate: say("Moderada"),
    Aggressive: say("Avançada"), Daily: say("Diária"), subcutaneous: say("Subcutânea"),
  };
  const show = (key: string, value: string) => {
    const text = translated[value] ?? value;
    if (key === 'name' || key === 'level') return GuideModel.level(text);
    if (key === 'frequency') return GuideModel.frequency(text);
    if (key === 'route') return GuideModel.route(text);
    return text;
  };
  return <div>
    <h3 className="mb-2 text-sm font-semibold">{title}</h3>
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={title}>
      {rows.map((item, index) => {
        const rawName = String(item.name ?? `Registro ${index + 1}`);
        const name = GuideModel.level(translated[rawName] ?? rawName);
        const value = String(item.dose ?? item.vial ?? item.concentration ?? '');
        return <button type="button" key={index} aria-pressed={selected === index} onClick={() => setSelected(index)} className="min-h-9 rounded-full border border-border px-3 text-left text-xs aria-pressed:border-accent aria-pressed:bg-accent/10">
          <span className="text-muted">{name}</span>
          {value ? <span className="ml-2 font-mono font-semibold text-foreground">{value}</span> : null}
        </button>;
      })}
    </div>
    <dl className="mt-2 divide-y divide-border border-y border-border text-sm" aria-live="polite">{Object.entries(row).filter(([, value]) => value !== null && value !== '').map(([key, value]) => <div key={key} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-3 py-1.5"><dt className="text-[11px] uppercase text-muted">{known[key] ?? say("Detalhe")}</dt><dd className="break-words">{show(key, String(value))}</dd></div>)}</dl>
  </div>;
}
