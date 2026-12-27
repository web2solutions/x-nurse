'use client';

import { useUiSay } from '../../../ui-locale';

import { useMemo, useState } from 'react';
import { GuideModel, type RoutePlan, type Rhythm, type Stage, type StudyKind, type Tier } from '../../../guide-model';
import DayClock, { type FoodNote, type Moment } from '../../../day-clock';
import { usePhase, usePreparation } from './guide-sync';

const n = GuideModel.number;

/** On/off rhythm for 12–24 weeks, drawn from the published `N on / M off` pattern only. */
export function CycleStrip({ rhythms }: { rhythms: Rhythm[] }) {
  const say = useUiSay();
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
    <figcaption className="text-sm font-semibold">{say("Ritmo descrito:")} {rhythm.on} {say("dias de uso,")} {rhythm.off} {say("dias de pausa")}</figcaption>
    <div className="mt-4 flex h-8 overflow-hidden rounded-xl border border-border" role="img" aria-label={`${Math.round(total / 7)} ${say("semanas")}: ${rhythm.on} ${say("dias de uso seguidos de")} ${rhythm.off} ${say("dias de pausa")}`}>
      {blocks.map((block, index) => <span key={index} style={{ flexGrow: block.days }} className={block.on ? 'bg-accent/60' : 'bg-border/40'} />)}
    </div>
    <div className="mt-2 flex justify-between font-mono text-[10px] text-subtle" aria-hidden><span>{say("sem 1")}</span><span>{say("sem")} {Math.round(total / 7)}</span></div>
    <p className="mt-2 text-[11px] text-muted">{say("Texto de origem:")} {rhythm.raw}</p>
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

const weekdays = ['seg', 'ter', 'qua', 'qui', 'sex', "sáb", 'dom'];

function noonToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
}

function shiftDay(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function dayLabel(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear()}`;
}

function plannerDose(mcg: number): string {
  if (mcg >= 1000) return `${n(mcg / 1000)} mg`;
  return `${n(mcg)} mcg`;
}

/**
 * Local planner: from a start date and the published rhythm, lists the days and how many vials
 * the period uses. Nothing leaves the browser; the .ics file is built in memory.
 */
export function CyclePlanner({ name, tiers, rhythms, vialMg, appHref, subcutaneous = false }: {
  name: string; tiers: Tier[]; rhythms: Rhythm[]; vialMg: number | null; appHref: string;
  subcutaneous?: boolean;
}) {
  const say = useUiSay();
  const { phase, setPhase } = usePhase();
  const prep = usePreparation();
  const [start, setStart] = useState(noonToday);
  const [weeks, setWeeks] = useState(8);
  const tier = subcutaneous
    ? GuideModel.peptideCycleTier(tiers, phase)
    : tiers[Math.min(phase, Math.max(0, tiers.length - 1))];
  const tierIndex = tier ? Math.max(0, tiers.indexOf(tier)) : 0;
  const rhythm = rhythms[Math.min(tierIndex, Math.max(0, rhythms.length - 1))];
  const choices = (subcutaneous
    ? tiers.flatMap((item, index) => (GuideModel.subcutaneous(item.route) ? [{ item, index }] : []))
    : tiers.map((item, index) => ({ item, index })));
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
  const tierMcg = tier.dose ? (tier.dose.min.mcg + tier.dose.max.mcg) / 2 : null;
  const mcg = prep && prep.doseMcg > 0 && GuideModel.injectable(tier.route)
    ? prep.doseMcg
    : tierMcg;
  const mass = prep && prep.vialMg > 0 ? prep.vialMg : vialMg;
  const vials = mcg && mass && GuideModel.injectable(tier.route)
    ? Math.ceil((doses * mcg) / (mass * 1000)) : null;
  const shownDose = prep && prep.doseMcg > 0 && GuideModel.injectable(tier.route)
    ? plannerDose(prep.doseMcg)
    : tier.doseText;
  const lead = (start.getDay() + 6) % 7;
  const cells: { key: string; day: string; dose: string }[] = [];
  for (let index = 0; index < lead; index += 1) cells.push({ key: `vazio-${index}`, day: '', dose: '' });
  for (let offset = 0; offset < weeks * 7; offset += 1) {
    const on = plan.includes(offset);
    const date = shiftDay(start, offset);
    const day = `${date.getDate()}/${date.getMonth() + 1}`;
    cells.push({ key: `dia-${offset}`, day, dose: on ? shownDose : '' });
  }
  const download = () => {
    const blob = new Blob([ics(start, plan, `${name} · ${tier.label}`)], { type: 'text/calendar' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${name.toLowerCase().replace(/[^a-z0-9]+/gu, '-')}-plano.ics`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return <section className="guide-panel" aria-labelledby="planejador" data-testid="cycle-planner">
    <h3 id="planejador" className="text-sm font-semibold">{say("Planejador")}</h3>
    <div className="mt-2 grid gap-2 sm:grid-cols-3">
      <label className="text-xs text-muted">{say("Fase")}<select value={tierIndex} onChange={(event) => setPhase(Number(event.target.value))} className="mt-1 block min-h-9 w-full rounded-lg border border-border bg-card px-2 text-sm text-foreground">{choices.map(({ item, index }) => <option key={item.key} value={index}>{item.label}{item.route ? ` · ${item.route}` : ''}</option>)}</select></label>
      <div className="text-xs text-muted">{say("Início")}
        <div className="mt-1 flex items-center gap-1">
          <button type="button" className="inline-flex size-9 items-center justify-center rounded-lg border border-border text-base" aria-label={say("Dia anterior")} onClick={() => setStart((current) => shiftDay(current, -1))}>−</button>
          <p className="font-mono text-sm text-foreground">{dayLabel(start)}</p>
          <button type="button" className="inline-flex size-9 items-center justify-center rounded-lg border border-border text-base" aria-label={say("Dia seguinte")} onClick={() => setStart((current) => shiftDay(current, 1))}>+</button>
        </div>
      </div>
      <label className="text-xs text-muted">{say("Semanas:")} <span className="font-mono text-foreground">{weeks}</span><input type="range" min={1} max={24} value={weeks} onChange={(event) => setWeeks(Number(event.target.value))} className="mt-2 block w-full accent-[var(--color-accent)]" /></label>
    </div>
    <div className="mt-2" aria-label={say("Calendário do plano a partir da data escolhida")}>
      <div className="grid grid-cols-7 text-center text-[10px] uppercase text-muted" aria-hidden>{weekdays.map((day) => <span key={day}>{say(day)}</span>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-px">
        {cells.map((cell) => (cell.day ? <span key={cell.key} className={`flex min-h-8 flex-col items-center justify-center px-0.5 text-center leading-none ${cell.dose ? 'bg-accent/15 text-foreground' : 'text-muted'}`} aria-label={cell.dose ? `${cell.day}, ${cell.dose}` : cell.day}>
          <span className="font-mono text-[10px]">{cell.day}</span>
          {cell.dose ? <span className="mt-0.5 max-w-full truncate font-mono text-[10px] text-accent" title={cell.dose}>{cell.dose}</span> : null}
        </span> : <span key={cell.key} />))}
      </div>
    </div>
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="font-mono text-xs">{plan.length} {say("dias ·")} {doses} {say("aplicações ·")} {vials ?? '—'} frascos</p>
      <button type="button" onClick={download} className="min-h-9 rounded-lg border border-border px-3 text-xs font-medium transition hover:border-accent">{say("Baixar calendário")}</button>
      <a href={appHref} className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground">{say("Levar para minha agenda")}</a>
    </div>
  </section>;
}

/** Each published route with its phases; the primary route is marked. */
export function RouteMatrix({ routes }: { routes: RoutePlan[] }) {
  const say = useUiSay();
  if (!routes.length) return null;
  const phases = [...new Set(routes.flatMap((route) => route.phases.map((item) => item.label)))];
  return <div data-testid="route-matrix">
    <div className="md:hidden"><p className="mb-3 text-sm font-semibold">{say("Vias descritas por fase")}</p><ul className="grid gap-2">{routes.map((route) => <li key={route.route} className="rounded-xl border border-border p-3 text-xs">
      <p className="font-medium">{route.label}{route.primary ? <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] text-accent">principal</span> : null}</p>
      <dl className="mt-2 grid gap-1.5">{route.phases.map((item) => <div key={item.label} className="flex justify-between gap-3"><dt className="text-muted">{item.label}</dt><dd className="text-right">{item.text}</dd></div>)}</dl>
    </li>)}</ul></div>
    <table className="hidden w-full text-left text-xs md:table">
    <caption className="mb-3 text-left text-sm font-semibold">{say("Vias descritas por fase")}</caption>
    <thead><tr className="text-muted"><th scope="col" className="py-2 pr-3 font-medium">{say("Via")}</th>{phases.map((label) => <th key={label} scope="col" className="py-2 pr-3 font-medium">{say(label)}</th>)}</tr></thead>
    <tbody>{routes.map((route) => <tr key={route.route} className="border-t border-border align-top">
      <th scope="row" className="py-3 pr-3 font-medium">{say(route.label)}{route.primary ? <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] text-accent">{say("principal")}</span> : null}</th>
      {phases.map((label) => <td key={label} className="py-3 pr-3 leading-relaxed text-muted">{route.phases.find((item) => item.label === label)?.text ?? '—'}</td>)}
    </tr>)}</tbody>
  </table></div>;
}

const foodLabels: Record<FoodNote, string> = { jejum: "Em jejum", 'com refeição': "Com refeição", 'longe da comida': "Longe da comida" };

/** The same day as the dial, stretched across the free width. Night, day, night. */
function DayTrack({ found, anytime, doses }: { found: Moment[]; anytime: boolean; doses: number[] }) {
  const say = useUiSay();
  return <div className={`relative min-h-28 flex-1 overflow-hidden rounded-xl border ${anytime ? 'border-dashed border-accent' : 'border-border'}`}>
    <div className="absolute inset-0 flex" aria-hidden>
      <span className="w-1/4 bg-indigo-400/40" />
      <span className="w-1/2 bg-amber-300/50" />
      <span className="w-1/4 bg-indigo-400/40" />
    </div>
    <p className="absolute inset-x-0 top-2 flex text-[10px] font-semibold uppercase tracking-wide text-muted" aria-hidden>
      <span className="w-1/4 pl-2">{say("Noite")}</span>
      <span className="w-1/2 text-center">{say("Dia")}</span>
      <span className="w-1/4 pr-2 text-right">{say("Noite")}</span>
    </p>
    <p className="absolute inset-x-0 bottom-2 flex justify-between px-2 font-mono text-[10px] text-muted" aria-hidden>
      <span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>24h</span>
    </p>
    {doses.map((hour) => <span key={`d${hour}`} data-pro className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-accent bg-background" style={{ left: `${(hour / 24) * 100}%` }} />)}
    {found.map((moment) => {
      const at = (moment.hour / 24) * 100;
      const towardStart = at < 55;
      return <span key={moment.label} className="absolute inset-y-0" style={{ left: `${at}%` }}>
        <span className="absolute inset-y-3 w-px bg-accent" aria-hidden />
        <span className={`absolute top-1/2 flex -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-accent/40 bg-background/80 px-2 py-0.5 text-xs ${towardStart ? 'left-2' : 'right-2'}`}>
          <span className="size-2 rounded-full bg-accent" aria-hidden />
          <span className="font-mono text-accent">{DayClock.label(moment.hour)}</span>
          {say(moment.label)}
        </span>
      </span>;
    })}
  </div>;
}

/** A 24-hour dial with the moments the published text names and, in Profissional, the modelled interval. */
export function TimingClock({ text, perDay }: { text: string; perDay?: number | null }) {
  const say = useUiSay();
  const found = DayClock.moments(text);
  const notes = DayClock.food(text);
  const anytime = DayClock.anytime(text);
  const doses = perDay && perDay > 1 ? DayClock.doses(perDay, found[0]?.hour ?? 8) : [];
  if (!text || (!found.length && !notes.length && !anytime)) return null;
  const hours = [0, 3, 6, 9, 12, 15, 18, 21];
  const spoken = found.map((moment) => `${say(moment.label)} (${DayClock.label(moment.hour)})`).join(', ') || (anytime ? say("qualquer hora do dia") : say("sem horário citado"));
  return <figure data-testid="timing-clock" className="grid items-stretch gap-4 sm:grid-cols-[13.75rem_minmax(0,1fr)]">
    <svg viewBox="0 0 200 200" className="mx-auto aspect-square w-full max-w-[13.75rem] self-center" role="img" aria-label={`${say("Relógio de 24 horas")}: ${spoken}`}>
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
      <text x="100" y="124" textAnchor="middle" className="fill-subtle text-[8px] uppercase tracking-widest">{say("24 h")}</text>
    </svg>
    <div className="flex h-full min-w-0 flex-col rounded-xl border border-border p-3">
      <figcaption className="text-sm font-semibold">{say("Horário descrito")}</figcaption>
      <div className="mt-3 flex min-h-28 flex-1 flex-col">
        <DayTrack found={found} anytime={anytime} doses={doses} />
      </div>
      {anytime || notes.length ? <ul className="mt-3 flex flex-wrap gap-2" aria-label={say("Momentos citados")}>
        {anytime ? <li className="rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs">{say("Qualquer hora do dia")}</li> : null}
        {notes.map((note) => <li key={note} className="rounded-full border border-border px-3 py-1 text-xs">{say(foodLabels[note])}</li>)}
      </ul> : null}
      {doses.length ? <p data-pro className="mt-3 text-xs text-muted">{say("Círculos tracejados:")} {doses.length} {say("aplicações por dia espaçadas a cada")} {Math.round(24 / doses.length)} {say("h (modelo do intervalo, não um horário prescrito).")}</p> : null}
      <p className="mt-3 text-sm leading-snug">{text}</p>
      <p className="mt-1 text-[10px] text-subtle">{say("Horários aproximados a partir das palavras do texto (manhã, noite…).")}</p>
    </div>
  </figure>;
}

function markPattern(): RegExp {
  return /ATCUN|VEGF|NF-κB|TNF-α|IL-1β|IL-6|GHK-Cu|SOD|Cu²\+|log K\s*~\s*\d+/gu;
}

function sentenceChip(text: string): string {
  const ratio = text.match(/(\d+)\s*:\s*(\d+)/u);
  if (ratio) return `${ratio[1]}:${ratio[2]}`;
  const named = text.match(markPattern());
  if (named) return named[0];
  const measure = text.match(/\d+(?:[.,]\d+)?(?:\s*[–-]\s*\d+(?:[.,]\d+)?)?\s*(?:mg|mcg|%|semanas?|dias?|meses)/iu);
  if (measure) return measure[0].replace(/\s+/gu, ' ').trim();
  const head = text.split(/[—–.:]/u)[0]?.trim() ?? text;
  return head.split(/\s+/u).slice(0, 3).join(' ');
}

function sentenceMarks(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(markPattern())) {
    if (!found.includes(match[0])) found.push(match[0]);
  }
  return found.slice(0, 6);
}

/** One published sentence at a time. Every sentence stays one press away. */
function SentenceDeck({ label, items }: { label: string; items: { key: string; text: string; mark?: string }[] }) {
  const say = useUiSay();
  const [picked, setPicked] = useState(0);
  const index = Math.min(picked, Math.max(0, items.length - 1));
  const item = items[index];
  if (!item) return null;
  const marks = sentenceMarks(item.text);
  const face = <div className="rounded-xl border border-border p-3">
    {item.mark ? <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">{item.mark}</p> : null}
    {marks.length ? <ul className="flex flex-wrap gap-1" aria-hidden>{marks.map((mark) => <li key={mark} className="rounded-md border border-border px-1.5 py-0.5 font-mono text-[11px]">{mark}</li>)}</ul> : null}
    <p className={`${item.mark || marks.length ? 'mt-2' : ''} text-sm leading-snug`}>{item.text}</p>
  </div>;
  if (items.length === 1) return face;
  const step = 'inline-flex size-9 items-center justify-center rounded-lg border border-border text-base';
  return <div>
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-1">
      {items.map((entry, itemIndex) => <button key={entry.key} type="button" role="tab" aria-selected={itemIndex === index} aria-label={entry.text} onClick={() => setPicked(itemIndex)} className="min-h-9 rounded-lg border border-border px-2 py-1 text-left text-[11px] leading-tight aria-selected:border-accent aria-selected:bg-accent/10">
        <span className="font-mono text-[10px] text-muted">{itemIndex + 1}</span>
        <span className="ml-1 font-medium">{sentenceChip(entry.text)}</span>
      </button>)}
    </div>
    <div role="tabpanel" className="mt-3">{face}</div>
    <div className="mt-2 flex items-center justify-between gap-2">
      <button type="button" className={step} aria-label={`${label}: ${say("anterior")}`} onClick={() => setPicked((current) => (current + items.length - 1) % items.length)}>−</button>
      <p className="font-mono text-xs">{index + 1}/{items.length}</p>
      <button type="button" className={step} aria-label={`${label}: ${say("seguinte")}`} onClick={() => setPicked((current) => (current + 1) % items.length)}>+</button>
    </div>
  </div>;
}

/** Plain published prose, one sentence at a time. A single sentence stays a line. */
export function SentenceRead({ text, label }: { text: string; label: string }) {
  const sentences = text.split(/\s*(?:›|(?<=[.;!?]))\s+/u).map((part) => part.trim()).filter((part) => part.length > 1);
  if (!sentences.length) return null;
  if (sentences.length === 1) return <p className="text-sm leading-snug">{sentences[0]}</p>;
  return <SentenceDeck label={label} items={sentences.map((sentence, index) => ({ key: String(index), text: sentence }))} />;
}

/** The mechanism, one published sentence at a time, with the names that sentence already uses. */
export function TermChain({ text }: { text: string }) {
  const say = useUiSay();
  const sentences = useMemo(() => text.split(/(?<=[.;])\s+/u).map((part) => part.trim()).filter(Boolean), [text]);
  if (!sentences.length) return null;
  return <div data-testid="term-chain">
    <SentenceDeck label={say("Como é investigado")} items={sentences.map((sentence, index) => ({ key: String(index), text: sentence }))} />
  </div>;
}

function stageAt(item: Stage, itemIndex: number, count: number, end: number): number {
  if (item.from !== null && end > 0) return ((item.from - 1) / end) * 100;
  if (end > 0 && itemIndex === count - 1) return 100;
  if (count <= 1) return 0;
  return (itemIndex / (count - 1)) * 100;
}

/** One axis. Each published stage is a point on it; the open point keeps its sentence. */
export function EffectsTimeline({ stages, title }: { stages: Stage[]; title: string }) {
  const say = useUiSay();
  const [picked, setPicked] = useState(0);
  if (!stages.length) return null;
  const index = Math.min(picked, stages.length - 1);
  const stage = stages[index];
  const spanned = stages.filter((item) => item.to !== null);
  const end = spanned.length ? Math.max(...spanned.map((item) => item.to ?? 0)) : 0;
  if (!stage) return null;
  const from = stage.from;
  const to = stage.to;
  const ranged = end > 0 && from !== null && to !== null;
  const rangeLeft = ranged ? ((from - 1) / end) * 100 : 0;
  const rangeWidth = ranged ? Math.max(1.5, ((to - from + 1) / end) * 100) : 0;
  const step = 'inline-flex size-9 items-center justify-center rounded-lg border border-border text-base';
  const node = (item: Stage, itemIndex: number, vertical: boolean) => {
    const on = itemIndex === index;
    const at = stageAt(item, itemIndex, stages.length, end);
    const edge = at <= 2 ? '' : at >= 98 ? '-translate-x-full' : '-translate-x-1/2';
    const dot = <span className={`size-3 shrink-0 rounded-full border-2 ${on ? 'border-accent bg-accent' : 'border-muted bg-background'}`} />;
    if (vertical) {
      return <li key={`${item.label}-${itemIndex}`} className="relative">
        <button type="button" aria-pressed={on} onClick={() => setPicked(itemIndex)} className="flex items-center gap-3 text-left">
          <span className={`absolute top-0.5 -left-6 size-3 rounded-full border-2 ${on ? 'border-accent bg-accent' : 'border-muted bg-background'}`} />
          <span className={`text-xs font-semibold ${on ? 'text-accent' : 'text-muted'}`}>{item.label}</span>
        </button>
      </li>;
    }
    return <li key={`${item.label}-${itemIndex}`} className={`absolute top-0 ${edge}`} style={{ left: `${at}%` }}>
      <button type="button" aria-pressed={on} onClick={() => setPicked(itemIndex)} className="flex flex-col items-center">
        {dot}
        <span className={`mt-3 w-max max-w-28 text-center text-xs font-semibold leading-tight ${on ? 'text-accent' : 'text-muted'}`}>{item.label}</span>
      </button>
    </li>;
  };
  return <figure data-testid="effects-timeline" className="rounded-xl border border-border p-3">
    <figcaption className="text-sm font-semibold">{title}</figcaption>
    <div className="relative mt-4 hidden h-20 md:block">
      <span className="absolute top-[5px] right-0 left-0 h-px bg-border" aria-hidden />
      {ranged ? <span className="absolute top-[4px] h-0.5 rounded-full bg-accent" style={{ left: `${rangeLeft}%`, width: `${rangeWidth}%` }} aria-hidden /> : null}
      <ol className="relative h-full">{stages.map((item, itemIndex) => node(item, itemIndex, false))}</ol>
    </div>
    <ol className="relative mt-4 space-y-3 border-l border-border pl-5 md:hidden">
      {stages.map((item, itemIndex) => node(item, itemIndex, true))}
    </ol>
    <div className="mt-3 rounded-xl border border-border p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">{stage.label}</p>
      {stage.detail ? <p className="mt-1 text-[11px] text-muted">{stage.detail}</p> : null}
      <p className="mt-1 text-sm leading-snug">{stage.text}</p>
    </div>
    {stages.length > 1 ? <div className="mt-2 flex items-center justify-between gap-2">
      <button type="button" className={step} aria-label={say("Etapa anterior")} onClick={() => setPicked((current) => (current + stages.length - 1) % stages.length)}>−</button>
      <p className="font-mono text-xs">{index + 1}/{stages.length}</p>
      <button type="button" className={step} aria-label={say("Etapa seguinte")} onClick={() => setPicked((current) => (current + 1) % stages.length)}>+</button>
    </div> : null}
  </figure>;
}

const studyLabels: Record<StudyKind, string> = { human: "Humanos", animal: "Animais", cell: "In vitro", review: "Revisões", unspecified: "Não informado" };

/** Published benefits, filterable by the study type each sentence states. */
export function BenefitsExplorer({ items }: { items: string[] }) {
  const say = useUiSay();
  const tagged = items.map((text) => ({ text, kind: GuideModel.study(text) }));
  const kinds = [...new Set(tagged.map((item) => item.kind))];
  const [filter, setFilter] = useState<StudyKind | 'all'>('all');
  if (!items.length) return null;
  const shown = filter === 'all' ? tagged : tagged.filter((item) => item.kind === filter);
  return <div data-testid="benefits-explorer">
    {kinds.length > 1 ? <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label={say("Filtrar por tipo de estudo")}>
      {(['all', ...kinds] as const).map((kind) => <button type="button" key={kind} aria-pressed={filter === kind} onClick={() => setFilter(kind)} className="min-h-9 rounded-full border border-border px-3 text-xs transition hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/10">
        {kind === 'all' ? `${say("Todos")} (${items.length})` : `${say(studyLabels[kind])} (${tagged.filter((item) => item.kind === kind).length})`}
      </button>)}
    </div> : null}
    <SentenceDeck key={filter} label={say("Efeitos descritos")} items={shown.map((item) => ({
      key: item.text,
      text: item.text,
      mark: item.kind === 'unspecified' ? undefined : say(studyLabels[item.kind]),
    }))} />
  </div>;
}

function clockAmount(hours: number): string {
  if (hours >= 24 && Math.abs(hours / 24 - Math.round(hours / 24)) < 1e-6) {
    const days = Math.round(hours / 24);
    return `${n(days, 0)} ${days === 1 ? 'dia' : 'dias'}`;
  }
  const whole = Math.abs(hours - Math.round(hours)) < 1e-6;
  const text = whole ? n(Math.round(hours), 0) : n(hours, 1);
  return `${text} ${Math.abs(hours - 1) < 1e-9 ? 'hora' : 'horas'}`;
}

/**
 * Computed model of relative levels from the published half-life.
 * One dose shows the decay; several doses show whether the model stacks.
 */
export function LevelsChart({ halfLifeHours, halfLifeText, intervalHours }: { halfLifeHours: number; halfLifeText: string; intervalHours: number }) {
  const say = useUiSay();
  const [windowed, setWindowed] = useState<'one' | 'repeat'>('one');
  const repeatSpan = Math.max(intervalHours * 5, halfLifeHours * 6);
  const oneSpan = halfLifeHours * 8 < intervalHours ? halfLifeHours * 8 : intervalHours;
  const span = windowed === 'one' ? oneSpan : repeatSpan;
  const points = GuideModel.levels(halfLifeHours, intervalHours, span);
  const full = GuideModel.levels(halfLifeHours, intervalHours, repeatSpan);
  const peak = Math.max(...points.map((point) => point.level), 1e-9);
  const fullPeak = Math.max(...full.map((point) => point.level), 1e-9);
  const plotX = (at: number) => 36 + (at / span) * 356;
  const line = (source: { t: number; level: number }[], top: number) => source.map((point, index) => {
    const y = 112 - (point.level / top) * 96;
    // Render the same SVG on the server and browser despite tiny differences
    // in the exponential curve. Keep full precision in the model and labels.
    return `${index ? 'L' : 'M'}${plotX(point.t).toFixed(4)},${y.toFixed(4)}`;
  }).join(' ');
  const path = line(points, peak);
  const trough = full.filter((point) => point.t > repeatSpan - intervalHours).reduce((min, point) => Math.min(min, point.level), Infinity);
  const ratio = fullPeak > 0 && Number.isFinite(trough) ? trough / fullPeak : 0;
  const before = ratio < 0.01 ? say("0% do pico, de volta à base") : `${n(ratio * 100, 0)}% do pico`;
  const ticks: number[] = [];
  if (windowed === 'repeat') {
    for (let at = intervalHours; at < span - intervalHours * 0.05; at += intervalHours) ticks.push(at);
  }
  const halfX = plotX(halfLifeHours);
  const showHalf = halfLifeHours > 0 && halfLifeHours < span * 0.98;
  const choice = 'min-h-9 rounded-lg border px-3 text-xs font-medium';
  return <figure data-testid="levels-chart" className="rounded-xl border border-border p-3">
    <figcaption className="flex flex-wrap items-baseline justify-between gap-2"><span className="text-sm font-semibold">{say("Níveis ao longo do tempo")}</span><span className="rounded-full border border-warning/40 px-2 py-0.5 text-[10px] text-warning">{say("modelo calculado — não é medição")}</span></figcaption>
    <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={say("Janela do modelo")}>
      <button type="button" aria-pressed={windowed === 'one'} className={`${choice} ${windowed === 'one' ? 'border-accent bg-accent/10 text-foreground' : 'border-border text-muted'}`} onClick={() => setWindowed('one')}>{say("Uma dose")}</button>
      <button type="button" aria-pressed={windowed === 'repeat'} className={`${choice} ${windowed === 'repeat' ? 'border-accent bg-accent/10 text-foreground' : 'border-border text-muted'}`} onClick={() => setWindowed('repeat')}>{say("Várias doses")}</button>
    </div>
    <svg viewBox="0 0 400 128" className="mt-3 h-auto w-full" role="img" aria-label={`${say("Modelo com meia-vida de")} ${halfLifeText} ${say("e uma dose a cada")} ${clockAmount(intervalHours)}`}>
      <line x1={plotX(0)} x2={plotX(span)} y1="112" y2="112" className="stroke-border" />
      <text x="0" y="16" className="fill-muted font-mono text-[9px]">pico</text>
      <text x="0" y="112" className="fill-muted font-mono text-[9px]">base</text>
      {showHalf ? <line x1={halfX} x2={halfX} y1="16" y2="112" className="stroke-warning" strokeDasharray="3 3" /> : null}
      {showHalf ? <text x={Math.min(halfX + 4, 360)} y="28" className="fill-warning font-mono text-[9px]">½</text> : null}
      {ticks.map((at) => <line key={at} x1={plotX(at)} x2={plotX(at)} y1="104" y2="112" className="stroke-muted" />)}
      <path d={`${path} L${plotX(span)},112 L${plotX(0)},112 Z`} className="fill-accent/15" />
      <path d={path} fill="none" className="stroke-accent" strokeWidth="2" />
    </svg>
    <div className="flex justify-between font-mono text-[10px] text-subtle" aria-hidden><span>0</span><span>{clockAmount(span)}</span></div>
    {windowed === 'one' && oneSpan < intervalHours ? <p className="mt-2 text-xs leading-snug text-muted">{say("A curva mostra")} {clockAmount(oneSpan)} {say("após uma dose. A dose seguinte, no modelo, entra em")} {clockAmount(intervalHours)}.</p> : null}
    <table className="mt-3 w-full text-left text-xs"><tbody>
      <tr className="border-t border-border"><th scope="row" className="py-2 font-medium text-muted">{say("Meia-vida descrita")}</th><td className="py-2">{halfLifeText}</td></tr>
      <tr className="border-t border-border"><th scope="row" className="py-2 font-medium text-muted">{say("Intervalo usado no modelo")}</th><td className="py-2 font-mono">{clockAmount(intervalHours)}</td></tr>
      <tr className="border-t border-border"><th scope="row" className="py-2 font-medium text-muted">{say("Antes da dose seguinte")}</th><td className="py-2 font-mono">{before}</td></tr>
    </tbody></table>
  </figure>;
}
