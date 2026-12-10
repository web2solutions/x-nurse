'use client';

import { useMemo, useState } from 'react';
import { GuideModel, type RoutePlan, type Rhythm, type Stage, type StudyKind, type Tier } from '../../../guide-model';
import DayClock, { type FoodNote } from '../../../day-clock';
import { usePhase } from './guide-sync';

const n = GuideModel.number;

/** On/off rhythm for 12–24 weeks, drawn from the published `N on / M off` pattern only. */
export function CycleStrip({ rhythms }: { rhythms: Rhythm[] }) {
  const { phase } = usePhase();
  if (!rhythms.length) return null;
  const rhythm = rhythms[Math.min(phase, rhythms.length - 1)];
  const period = rhythm.on + rhythm.off;
  const total = Math.min(168, Math.max(84, period * 3));
  const blocks: { on: boolean; days: number }[] = [];
  for (let day = 0; day < total; day += period) {
    blocks.push({ on: true, days: Math.min(rhythm.on, total - day) });
    if (day + rhythm.on < total) blocks.push({ on: false, days: Math.min(rhythm.off, total - day - rhythm.on) });
  }
  return <figure data-testid="cycle-strip">
    <figcaption className="text-sm font-semibold">Ritmo descrito: {rhythm.on} dias de uso, {rhythm.off} dias de pausa</figcaption>
    <div className="mt-4 flex h-8 overflow-hidden rounded-xl border border-border" role="img" aria-label={`${Math.round(total / 7)} semanas: ${rhythm.on} dias de uso seguidos de ${rhythm.off} dias de pausa`}>
      {blocks.map((block, index) => <span key={index} style={{ flexGrow: block.days }} className={block.on ? 'bg-accent/60' : 'bg-border/40'} />)}
    </div>
    <div className="mt-2 flex justify-between font-mono text-[10px] text-subtle" aria-hidden><span>sem 1</span><span>sem {Math.round(total / 7)}</span></div>
    <p className="mt-2 text-[11px] text-muted">Texto de origem: {rhythm.raw}</p>
  </figure>;
}

function ics(start: Date, days: number[], title: string): string {
  const stamp = (date: Date) => date.toISOString().slice(0, 10).replace(/-/gu, '');
  const now = new Date().toISOString().replace(/[-:]/gu, '').replace(/\.\d+/u, '');
  const events = days.map((offset, index) => {
    const day = new Date(start);
    day.setDate(day.getDate() + offset);
    const next = new Date(day);
    next.setDate(next.getDate() + 1);
    return ['BEGIN:VEVENT', `UID:${stamp(day)}-${index}@x-coach-plan`, `DTSTAMP:${now}`, `DTSTART;VALUE=DATE:${stamp(day)}`, `DTEND;VALUE=DATE:${stamp(next)}`, `SUMMARY:${title}`, 'END:VEVENT'].join('\r\n');
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//X-Coach//Planejador local//PT', ...events, 'END:VCALENDAR'].join('\r\n');
}

/**
 * Local planner: from a start date and the published rhythm, lists the days and how many vials
 * the period uses. Nothing leaves the browser; the .ics file is built in memory.
 */
export function CyclePlanner({ name, tiers, rhythms, vialMg, appHref }: {
  name: string; tiers: Tier[]; rhythms: Rhythm[]; vialMg: number | null; appHref: string;
}) {
  const { phase, setPhase } = usePhase();
  const [start, setStart] = useState('');
  const [weeks, setWeeks] = useState(8);
  const tier = tiers[Math.min(phase, Math.max(0, tiers.length - 1))];
  const rhythm = rhythms[Math.min(phase, Math.max(0, rhythms.length - 1))];
  const perDay = tier ? GuideModel.perDay(tier.frequency) : null;
  const plan = useMemo(() => {
    if (!perDay) return [];
    const total = weeks * 7;
    const step = perDay >= 1 ? 1 : Math.round(1 / perDay);
    const days: number[] = [];
    for (let day = 0; day < total; day += step) {
      if (!rhythm || day % (rhythm.on + rhythm.off) < rhythm.on) days.push(day);
    }
    return days;
  }, [perDay, weeks, rhythm]);
  if (!tier || !perDay) return null;
  const doses = plan.length * Math.max(1, perDay);
  const mcg = tier.dose ? (tier.dose.min.mcg + tier.dose.max.mcg) / 2 : null;
  const vials = mcg && vialMg ? Math.ceil((doses * mcg) / (vialMg * 1000)) : null;
  const startDate = start ? new Date(`${start}T12:00:00`) : null;
  const download = () => {
    if (!startDate) return;
    const blob = new Blob([ics(startDate, plan, `${name} · ${tier.label}`)], { type: 'text/calendar' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${name.toLowerCase().replace(/[^a-z0-9]+/gu, '-')}-plano.ics`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return <section className="guide-panel" aria-labelledby="planejador" data-testid="cycle-planner">
    <h3 id="planejador" className="text-lg font-semibold">Planejador local</h3>
    <p className="mt-1 text-xs text-muted">Simulação no seu navegador a partir da fase descrita. Nada é enviado.</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-3">
      <label className="text-xs text-muted">Fase<select value={phase} onChange={(event) => setPhase(Number(event.target.value))} className="mt-1 block min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground">{tiers.map((item, index) => <option key={item.key} value={index}>{item.label}</option>)}</select></label>
      <label className="text-xs text-muted">Início<input type="date" value={start} onChange={(event) => setStart(event.target.value)} className="mt-1 block min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground" /></label>
      <label className="text-xs text-muted">Semanas: <span className="font-mono text-foreground">{weeks}</span><input type="range" min={1} max={24} value={weeks} onChange={(event) => setWeeks(Number(event.target.value))} className="mt-3 block w-full accent-[var(--color-accent)]" /></label>
    </div>
    <dl className="mt-5 grid grid-cols-3 gap-3 text-center">
      <div className="rounded-xl border border-border p-3"><dt className="text-[11px] text-muted">Dias de uso</dt><dd className="font-mono text-xl">{plan.length}</dd></div>
      <div className="rounded-xl border border-border p-3"><dt className="text-[11px] text-muted">Aplicações</dt><dd className="font-mono text-xl">{doses}</dd></div>
      <div className="rounded-xl border border-border p-3"><dt className="text-[11px] text-muted">Frascos</dt><dd className="font-mono text-xl">{vials ?? '—'}</dd></div>
    </dl>
    <div className="mt-4 grid grid-cols-7 gap-1" aria-label="Primeiras quatro semanas do plano" role="img">
      {Array.from({ length: 28 }, (_, day) => <span key={day} className={`h-5 rounded ${plan.includes(day) ? 'bg-accent/60' : 'bg-border/40'}`} />)}
    </div>
    <div className="mt-5 flex flex-wrap gap-2">
      <button type="button" disabled={!startDate} onClick={download} className="min-h-10 rounded-xl border border-border px-4 text-xs font-medium transition hover:border-accent disabled:opacity-50">Baixar calendário (.ics)</button>
      <a href={appHref} className="inline-flex min-h-10 items-center rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground">Levar para minha agenda</a>
    </div>
    {!startDate ? <p className="mt-2 text-[11px] text-muted">Escolha uma data de início para baixar o calendário.</p> : null}
  </section>;
}

/** Each published route with its phases; the primary route is marked. */
export function RouteMatrix({ routes }: { routes: RoutePlan[] }) {
  if (!routes.length) return null;
  const phases = [...new Set(routes.flatMap((route) => route.phases.map((item) => item.label)))];
  return <div data-testid="route-matrix">
    <div className="md:hidden"><p className="mb-3 text-sm font-semibold">Vias descritas por fase</p><ul className="grid gap-2">{routes.map((route) => <li key={route.route} className="rounded-xl border border-border p-3 text-xs">
      <p className="font-medium">{route.label}{route.primary ? <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] text-accent">principal</span> : null}</p>
      <dl className="mt-2 grid gap-1.5">{route.phases.map((item) => <div key={item.label} className="flex justify-between gap-3"><dt className="text-muted">{item.label}</dt><dd className="text-right">{item.text}</dd></div>)}</dl>
    </li>)}</ul></div>
    <table className="hidden w-full text-left text-xs md:table">
    <caption className="mb-3 text-left text-sm font-semibold">Vias descritas por fase</caption>
    <thead><tr className="text-muted"><th scope="col" className="py-2 pr-3 font-medium">Via</th>{phases.map((label) => <th key={label} scope="col" className="py-2 pr-3 font-medium">{label}</th>)}</tr></thead>
    <tbody>{routes.map((route) => <tr key={route.route} className="border-t border-border align-top">
      <th scope="row" className="py-3 pr-3 font-medium">{route.label}{route.primary ? <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] text-accent">principal</span> : null}</th>
      {phases.map((label) => <td key={label} className="py-3 pr-3 leading-relaxed text-muted">{route.phases.find((item) => item.label === label)?.text ?? '—'}</td>)}
    </tr>)}</tbody>
  </table></div>;
}

const foodLabels: Record<FoodNote, string> = { jejum: 'Em jejum', 'com refeição': 'Com refeição', 'longe da comida': 'Longe da comida' };

/** A 24-hour dial with the moments the published text names and, in Profissional, the modelled interval. */
export function TimingClock({ text, perDay }: { text: string; perDay?: number | null }) {
  const found = DayClock.moments(text);
  const notes = DayClock.food(text);
  const anytime = DayClock.anytime(text);
  const doses = perDay && perDay > 1 ? DayClock.doses(perDay, found[0]?.hour ?? 8) : [];
  if (!text || (!found.length && !notes.length && !anytime)) return null;
  const hours = [0, 3, 6, 9, 12, 15, 18, 21];
  return <figure data-testid="timing-clock" className="grid items-center gap-6 sm:grid-cols-[220px_minmax(0,1fr)]">
    <svg viewBox="0 0 200 200" className="mx-auto w-full max-w-[220px]" role="img" aria-label={`Relógio de 24 horas: ${found.map((m) => `${m.label} (${DayClock.label(m.hour)})`).join(', ') || (anytime ? 'qualquer hora do dia' : 'sem horário citado')}`}>
      <circle cx="100" cy="100" r="92" className="fill-card stroke-border" />
      <path d={DayClock.arc(6, 18, 78)} className="fill-none stroke-amber-300/50" strokeWidth="10" strokeLinecap="round" />
      <path d={DayClock.arc(18, 6, 78)} className="fill-none stroke-indigo-400/40" strokeWidth="10" strokeLinecap="round" />
      {Array.from({ length: 24 }, (_, hour) => { const a = DayClock.point(hour, 90); const b = DayClock.point(hour, hour % 3 ? 86 : 83); return <line key={hour} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="stroke-subtle" strokeWidth={hour % 3 ? 0.6 : 1.2} />; })}
      {hours.map((hour) => { const at = DayClock.point(hour, 62); return <text key={hour} x={at.x} y={at.y + 3} textAnchor="middle" className="fill-muted font-mono text-[9px]">{hour}h</text>; })}
      {doses.map((hour) => { const at = DayClock.point(hour, 78); return <circle key={`d${hour}`} data-pro cx={at.x} cy={at.y} r="4" className="fill-background stroke-accent" strokeDasharray="2 1.5" />; })}
      {found.map((moment) => { const at = DayClock.point(moment.hour, 78); const hand = DayClock.point(moment.hour, 50); return <g key={moment.label}>
        <line x1="100" y1="100" x2={hand.x} y2={hand.y} className="stroke-accent/60" strokeWidth="1.5" />
        <circle cx={at.x} cy={at.y} r="7" className="fill-accent stroke-background" strokeWidth="2" />
      </g>; })}
      {anytime ? <circle cx="100" cy="100" r="70" className="fill-none stroke-accent/70" strokeWidth="3" strokeDasharray="4 3" /> : null}
      <circle cx="100" cy="100" r="3" className="fill-accent" />
      <text x="100" y="124" textAnchor="middle" className="fill-subtle text-[8px] uppercase tracking-widest">24 h</text>
    </svg>
    <div className="min-w-0">
      <figcaption className="text-sm font-semibold">Horário descrito</figcaption>
      <ul className="mt-3 flex flex-wrap gap-2" aria-label="Momentos citados">
        {found.map((moment) => <li key={moment.label} className="rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs"><span className="font-mono text-accent">{DayClock.label(moment.hour)}</span> {moment.label}</li>)}
        {anytime ? <li className="rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs">Qualquer hora do dia</li> : null}
        {notes.map((note) => <li key={note} className="rounded-full border border-border px-3 py-1 text-xs">{foodLabels[note]}</li>)}
      </ul>
      {doses.length ? <p data-pro className="mt-3 text-xs text-muted">Círculos tracejados: {doses.length} aplicações por dia espaçadas a cada {Math.round(24 / doses.length)} h (modelo do intervalo, não um horário prescrito).</p> : null}
      <p className="mt-3 text-xs leading-relaxed text-muted">{text}</p>
      <p className="mt-2 text-[10px] text-subtle">Horários aproximados a partir das palavras do texto (manhã, noite…).</p>
    </div>
  </figure>;
}

/** Key terms of the mechanism; choosing one highlights the sentences that use it. */
export function TermChain({ text }: { text: string }) {
  const sentences = useMemo(() => text.split(/(?<=[.;])\s+/u).filter(Boolean), [text]);
  const terms = useMemo(() => {
    const counts = new Map<string, number>();
    for (const match of text.matchAll(/\b([A-Z][A-Za-z0-9-]{1,14}|[a-zà-ú]{6,}(?:ção|ina|ase|or|ores|ismo))\b/gu)) {
      const term = match[1];
      if (/^(O|A|Os|As|Em|De|Do|Da|Para|Por|Com|Uma|Este|Esta|Essa|Esse|The|This)$/u.test(term)) continue;
      counts.set(term, (counts.get(term) ?? 0) + 1);
    }
    return [...counts.entries()].filter(([, count]) => count > 1 || counts.size < 10).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([term]) => term);
  }, [text]);
  const [term, setTerm] = useState<string | null>(null);
  if (!sentences.length) return null;
  return <div data-testid="term-chain">
    {terms.length ? <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Termos do mecanismo">
      {terms.map((item, index) => <span key={item} className="inline-flex items-center gap-1.5">
        <button type="button" aria-pressed={term === item} onClick={() => setTerm(term === item ? null : item)} className="min-h-9 rounded-full border border-border px-3 text-xs transition hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/10">{item}</button>
        {index < terms.length - 1 ? <span className="text-subtle" aria-hidden>→</span> : null}
      </span>)}
    </div> : null}
    <p className="mt-4 text-sm leading-relaxed">
      {sentences.map((sentence, index) => <span key={index} className={term && !sentence.includes(term) ? 'text-subtle' : term ? 'rounded bg-accent/10 text-foreground' : 'text-muted'}>{sentence} </span>)}
    </p>
  </div>;
}

/** Published stages as lanes; both timelines render when both exist and differ. */
export function EffectsTimeline({ stages, title }: { stages: Stage[]; title: string }) {
  if (!stages.length) return null;
  const spanned = stages.filter((stage) => stage.to !== null);
  const end = spanned.length ? Math.max(...spanned.map((stage) => stage.to ?? 0)) : 0;
  return <figure data-testid="effects-timeline">
    <figcaption className="text-sm font-semibold">{title}</figcaption>
    <ol className="mt-4 space-y-3">
      {stages.map((stage, index) => <li key={`${stage.label}-${index}`} className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
        <div><p className="text-xs font-semibold text-accent">{stage.label}</p>{stage.detail ? <p className="text-[11px] text-muted">{stage.detail}</p> : null}</div>
        <div className="min-w-0">
          {end && stage.from !== null && stage.to !== null ? <span className="relative mb-2 block h-1.5 rounded-full bg-border/50" aria-hidden><span className="absolute h-full rounded-full bg-accent/70" style={{ left: `${((stage.from - 1) / end) * 100}%`, width: `${Math.max(2, ((stage.to - stage.from + 1) / end) * 100)}%` }} /></span> : null}
          <p className="text-sm leading-relaxed text-muted">{stage.text}</p>
        </div>
      </li>)}
    </ol>
  </figure>;
}

const studyLabels: Record<StudyKind, string> = { human: 'Humanos', animal: 'Animais', cell: 'In vitro', review: 'Revisões', unspecified: 'Não informado' };

/** Published benefits, filterable by the study type each sentence states. */
export function BenefitsExplorer({ items }: { items: string[] }) {
  const tagged = items.map((text) => ({ text, kind: GuideModel.study(text) }));
  const kinds = [...new Set(tagged.map((item) => item.kind))];
  const [filter, setFilter] = useState<StudyKind | 'all'>('all');
  if (!items.length) return null;
  const shown = filter === 'all' ? tagged : tagged.filter((item) => item.kind === filter);
  return <div data-testid="benefits-explorer">
    {kinds.length > 1 ? <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar por tipo de estudo">
      {(['all', ...kinds] as const).map((kind) => <button type="button" key={kind} aria-pressed={filter === kind} onClick={() => setFilter(kind)} className="min-h-9 rounded-full border border-border px-3 text-xs transition hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/10">
        {kind === 'all' ? `Todos (${items.length})` : `${studyLabels[kind]} (${tagged.filter((item) => item.kind === kind).length})`}
      </button>)}
    </div> : null}
    <ul className="guide-fill-2 !gap-3">
      {shown.map((item) => <li key={item.text} className="rounded-2xl border border-border bg-card/50 p-4 text-sm leading-relaxed">
        <span className="mb-2 inline-block rounded-full bg-accent/10 px-2 py-0.5 text-[10px] text-accent">{studyLabels[item.kind]}</span>
        <p>{item.text}</p>
      </li>)}
    </ul>
  </div>;
}

/**
 * Computed model of relative levels under repeated doses from the published half-life.
 * Clearly labelled as a model, with a table equivalent.
 */
export function LevelsChart({ halfLifeHours, halfLifeText, intervalHours }: { halfLifeHours: number; halfLifeText: string; intervalHours: number }) {
  const span = Math.max(intervalHours * 5, halfLifeHours * 6);
  const points = GuideModel.levels(halfLifeHours, intervalHours, span);
  const peak = Math.max(...points.map((point) => point.level));
  const path = points.map((point, index) => `${index ? 'L' : 'M'}${(point.t / span) * 400},${120 - (point.level / peak) * 110}`).join(' ');
  const trough = points.filter((point) => point.t > span - intervalHours).reduce((min, point) => Math.min(min, point.level), Infinity);
  const ratio = peak > 0 ? trough / peak : 0;
  const unit = span > 72 ? 'dias' : 'horas';
  const scale = (hours: number) => (unit === 'dias' ? n(hours / 24, 1) : n(hours, 1));
  return <figure data-testid="levels-chart">
    <figcaption className="flex flex-wrap items-baseline justify-between gap-2"><span className="text-sm font-semibold">Níveis ao longo do tempo</span><span className="rounded-full border border-warning/40 px-2 py-0.5 text-[10px] text-warning">modelo calculado — não é medição</span></figcaption>
    <svg viewBox="0 0 400 130" className="mt-4 h-auto w-full" role="img" aria-label={`Modelo com meia-vida de ${halfLifeText} e uma dose a cada ${scale(intervalHours)} ${unit}`}>
      <line x1="0" x2="400" y1="120" y2="120" className="stroke-border" />
      <path d={path} fill="none" className="stroke-accent" strokeWidth="2" />
    </svg>
    <div className="flex justify-between font-mono text-[10px] text-subtle" aria-hidden><span>0</span><span>{scale(span)} {unit}</span></div>
    <table className="mt-4 w-full text-left text-xs"><tbody>
      <tr className="border-t border-border"><th scope="row" className="py-2 font-medium text-muted">Meia-vida publicada</th><td className="py-2 font-mono">{halfLifeText}</td></tr>
      <tr className="border-t border-border"><th scope="row" className="py-2 font-medium text-muted">Intervalo usado no modelo</th><td className="py-2 font-mono">{scale(intervalHours)} {unit}</td></tr>
      <tr className="border-t border-border"><th scope="row" className="py-2 font-medium text-muted">Vale / pico no fim do período</th><td className="py-2 font-mono">{n(ratio * 100, 0)}%</td></tr>
    </tbody></table>
    <p className="mt-3 text-xs leading-relaxed text-muted">{ratio < 0.05 ? 'Com esta meia-vida, quase nada resta antes da próxima dose: o nível sobe e desce a cada aplicação.' : ratio < 0.5 ? 'Parte do composto permanece entre doses; o nível oscila bastante.' : 'O composto se acumula entre doses e o nível tende a ficar mais estável.'} A curva usa só a meia-vida e o intervalo; absorção e resposta individual não entram.</p>
  </figure>;
}
