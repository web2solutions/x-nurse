'use client';

import { useUiSay } from '../../../ui-locale';

import { useId, useMemo, useState, type ReactNode } from 'react';
import {
  Activity, AlertTriangle, ArrowRight, Ban, CheckCircle2, Clock, FlaskConical, Gauge, Timer, Wrench,
} from 'lucide-react';
import type { GuideInsights } from '@x-nurse/contracts';
import { InsightsModel, type Basis, type Tier } from '../../../insights-model';
import { AnatomyModel } from '../../../anatomy-model';
import { AnatomyFigure } from './anatomy';
import { Tabs } from '../tabs';
import { cn } from '../../../cn';

type I = GuideInsights;
const fmt = InsightsModel.num;

const basisTone: Record<Basis, string> = {
  trial: 'bg-success', animal: 'bg-accent', 'in-vitro': 'bg-info', anecdotal: 'bg-warning',
};
const tierTone: Record<Tier, string> = {
  common: "border-warning/40 text-warning", uncommon: "border-info/40 text-info",
  rare: "border-danger/40 text-danger", contraindication: "border-danger/60 text-danger",
};
const levelLabel = { low: "Baixa", mid: "Média", high: "Alta" } as const;

function Panel({ title, icon: Icon, children, aside, testId }: {
  title: string; icon: typeof Gauge; children: ReactNode; aside?: ReactNode; testId?: string;
}) {
  return <section className="guide-panel min-w-0" data-testid={testId}>
    <header className="mb-4 flex flex-wrap items-center gap-3">
      <span className="rounded-xl bg-accent/10 p-2 text-accent"><Icon className="size-5" aria-hidden /></span>
      <h3 className="text-base font-semibold">{title}</h3>
      {aside ? <div className="ml-auto text-xs text-muted">{aside}</div> : null}
    </header>
    {children}
  </section>;
}

function Ref({ children }: { children: ReactNode }) {
  const say = useUiSay();
  return <p data-pro className="mt-3 text-[11px] text-subtle">{say("Fonte:")} {children}</p>;
}

/** Pharmacokinetic rail: the two figures everyone needs, the rest for professionals. */
export function PkRail({ pk }: { pk: I['pk'] }) {
  const say = useUiSay();
  const rows = InsightsModel.pk(pk);
  if (!rows.length) return null;
  const half = pk?.halfLifeHours ?? null;
  const duration = pk?.durationHours ?? null;
  return <Panel title={say("No organismo")} icon={Timer} testId="pk-rail">
    <dl className="flex flex-wrap gap-3">
      {rows.map((row) => <div key={row.key} data-pro={row.pro ? '' : undefined} className="min-w-[8rem] flex-1 rounded-xl border border-border bg-card/50 p-3">
        <dt className="text-[11px] text-muted">{say(row.label)}</dt>
        <dd className="mt-1 font-mono text-lg font-semibold">{row.value}</dd>
      </div>)}
    </dl>
    {half && duration ? <div className="mt-4" aria-hidden>
      <div className="relative h-2 rounded-full bg-border/50">
        <span className="absolute inset-y-0 left-0 rounded-full bg-accent/70" style={{ width: `${Math.min(100, (half / duration) * 100)}%` }} />
      </div>
      <p className="mt-2 text-[11px] text-muted">{say("Meia-vida em relação à duração do efeito")}</p>
    </div> : null}
    {pk?.ref ? <Ref>{pk.ref}</Ref> : null}
  </Panel>;
}

/** Effect profile 0–10, colored by the kind of evidence behind each score. */
export function EffectProfile({ effects }: { effects: I['effects'] }) {
  const say = useUiSay();
  if (!effects.length) return null;
  const rows = InsightsModel.effects(effects);
  const bases = [...new Set(rows.map((row) => row.basis))];
  return <Panel title={say("Perfil de efeito")} icon={Activity} testId="effect-profile" aside={say("escala 0–10")}>
    <ul className="space-y-3">
      {rows.map((row, index) => <li key={row.area} data-pro={index > 3 ? '' : undefined} className="grid grid-cols-[minmax(0,9rem)_1fr_2rem] items-center gap-3 text-sm">
        <span className="truncate">{say(InsightsModel.area(row.area))}</span>
        <span className="h-2.5 rounded-full bg-border/40" role="img" aria-label={`${say(InsightsModel.area(row.area))}: ${row.score} ${say("de 10")}, ${say(InsightsModel.basis(row.basis))}`}>
          <span className={cn('block h-full rounded-full', basisTone[row.basis])} style={{ width: `${row.score * 10}%` }} />
        </span>
        <span className="text-right font-mono text-xs">{row.score}</span>
      </li>)}
    </ul>
    <ul className="mt-4 flex flex-wrap gap-3 text-[11px] text-muted">
      {bases.map((basis) => <li key={basis} className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-full', basisTone[basis])} aria-hidden />{say(InsightsModel.basis(basis))}</li>)}
    </ul>
  </Panel>;
}

/** Adverse-event incidence, drug against placebo, from published trials or labels. */
export function IncidenceChart({ sideEffects }: { sideEffects: I['sideEffects'] }) {
  const say = useUiSay();
  const rows = InsightsModel.incidence(sideEffects);
  if (!rows.length) return null;
  const top = Math.max(...rows.map((row) => row.drug));
  return <Panel title={say("Frequência relatada")} icon={Gauge} testId="incidence-chart" aside={<span className="inline-flex gap-3"><span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-warning" aria-hidden />{say("composto")}</span><span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-subtle" aria-hidden />{say("placebo")}</span></span>}>
    <ul className="space-y-4">
      {rows.map((row, index) => <li key={row.name} data-pro={index > 2 ? '' : undefined}>
        <div className="flex items-baseline justify-between gap-3 text-sm"><span>{row.name}</span><span className="font-mono text-xs">{fmt(row.drug)}%{row.excess !== null ? <span className="ml-2 text-muted" data-pro>+{fmt(row.excess)} {say("vs placebo")}</span> : null}</span></div>
        <div className="mt-1.5 space-y-1" role="img" aria-label={`${row.name}: ${fmt(row.drug)}%${row.placebo !== null ? `, placebo ${fmt(row.placebo)}%` : ''}`}>
          <span className="block h-2 rounded-full bg-warning/80" style={{ width: `${(row.drug / top) * 100}%` }} />
          {row.placebo !== null ? <span className="block h-1.5 rounded-full bg-subtle/60" style={{ width: `${(row.placebo / top) * 100}%` }} /> : null}
        </div>
      </li>)}
    </ul>
  </Panel>;
}

/** Side effects by tier with what to do, plus the common mistakes and their fix. */
export function RiskTiers({ sideEffects, mistakes }: { sideEffects: I['sideEffects']; mistakes: I['mistakes'] }) {
  const say = useUiSay();
  const groups = InsightsModel.tiers(sideEffects);
  const [tier, setTier] = useState<string>(groups[0]?.tier ?? 'mistakes');
  const tabs = [
    ...groups.map((group) => ({ id: group.tier as string, label: `${say(group.label)} (${group.items.length})` })),
    ...(mistakes.length ? [{ id: 'mistakes', label: `${say("Erros comuns")} (${mistakes.length})` }] : []),
  ];
  if (!tabs.length) return null;
  const group = groups.find((item) => item.tier === tier);
  return <Panel title={say("Riscos e cuidados")} icon={AlertTriangle} testId="risk-tiers">
    <Tabs tabs={tabs} value={tier} onChange={setTier} label={say("Riscos por gravidade")} />
    <div role="tabpanel" className="mt-4">
      {group ? <ul className="guide-fill-2 !gap-3">{group.items.map((item) => <li key={item.name} className={cn('rounded-xl border bg-card/40 p-4', tierTone[item.tier])}>
        <p className="flex items-start gap-2 text-sm font-semibold text-foreground">{item.tier === 'contraindication' ? <Ban className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden /> : null}{item.name}{item.incidencePct !== null ? <span className="ml-auto font-mono text-xs text-muted">{fmt(item.incidencePct)}%</span> : null}</p>
        {item.mitigation ? <p className="mt-2 flex gap-2 text-xs leading-relaxed text-muted"><Wrench className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />{item.mitigation}</p> : null}
      </li>)}</ul> : <ul className="guide-fill-2 !gap-3">{mistakes.map((item) => <li key={item.title} className="rounded-xl border border-border bg-card/40 p-4">
        <p className="text-sm font-semibold">{item.title}</p>
        <p className="mt-2 flex gap-2 text-xs leading-relaxed text-muted"><CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />{item.fix}</p>
      </li>)}</ul>}
    </div>
  </Panel>;
}

function StepChart({ steps, total, week, unit }: { steps: ReturnType<typeof InsightsModel.steps>; total: number; week?: number; unit: string }) {
  const say = useUiSay();
  const top = Math.max(...steps.map((step) => step.dose));
  const x = (w: number) => ((w - 1) / Math.max(1, total - 1)) * 100;
  const y = (dose: number) => 92 - (dose / top) * 80;
  return <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-40 w-full" role="img" aria-label={`${say("Titulação")}: ${steps.map((step) => `${say("semanas")} ${step.from} ${say("a")} ${step.to}, ${fmt(step.dose)} ${unit}`).join('; ')}`}>
    {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2="100" y1={y(top * f)} y2={y(top * f)} className="stroke-border" strokeWidth="0.3" vectorEffect="non-scaling-stroke" />)}
    {steps.map((step) => <rect key={step.from} x={x(step.from)} width={Math.max(0.8, x(step.to + 1) - x(step.from))} y={y(step.dose)} height={92 - y(step.dose)} className="fill-accent/25 stroke-accent" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
    {week ? <line x1={x(week)} x2={x(week)} y1="4" y2="92" className="stroke-warning" strokeWidth="2" vectorEffect="non-scaling-stroke" /> : null}
  </svg>;
}

/** Dose ladder, goals, titration and taper as one studio with tabs. */
export function ProtocolStudio({ insights }: { insights: Pick<I, 'doseLadder' | 'useCases' | 'titration' | 'taper' | 'cycle' | 'onset'> }) {
  const say = useUiSay();
  const tabs = [
    insights.doseLadder.length ? { id: 'ladder', label: say("Faixas") } : null,
    insights.useCases.length ? { id: 'goals', label: say("Por objetivo") } : null,
    insights.titration.length ? { id: 'titration', label: say("Titulação") } : null,
    insights.taper.length ? { id: 'taper', label: say("Redução") } : null,
  ].filter((tab): tab is { id: string; label: string } => tab !== null);
  const [tab, setTab] = useState(tabs[0]?.id ?? '');
  if (!tabs.length) return null;
  const scale = InsightsModel.ladderScale(insights.doseLadder);
  const total = InsightsModel.weeks(insights);
  const steps = InsightsModel.steps(insights.titration, total);
  const goalMax = Math.max(1, ...insights.useCases.map((row) => row.weeksMax));
  return <Panel title={say("Protocolos descritos")} icon={FlaskConical} testId="protocol-studio">
    <Tabs tabs={tabs} value={tab} onChange={setTab} label={say("Visões do protocolo")} />
    <div role="tabpanel" className="mt-5">
      {tab === 'ladder' ? <ul className="space-y-4">{insights.doseLadder.map((row) => {
        const left = scale ? InsightsModel.position(row.min, scale) * 100 : 0;
        const right = scale ? InsightsModel.position(row.max, scale) * 100 : 100;
        return <li key={row.level} className="grid gap-2 sm:grid-cols-[6rem_1fr_auto] sm:items-center">
          <span className="text-sm font-semibold">{say(levelLabel[row.level])}</span>
          <span className="relative h-3 rounded-full bg-border/40" role="img" aria-label={`${say(levelLabel[row.level])}: ${fmt(row.min)} ${say("a")} ${fmt(row.max)} ${row.unit}, ${row.frequency}`}>
            <span className="absolute inset-y-0 rounded-full bg-accent/70" style={{ left: `${left}%`, width: `${Math.max(2, right - left)}%` }} />
          </span>
          <span className="font-mono text-sm">{fmt(row.min)}–{fmt(row.max)} {row.unit} <span className="text-xs text-muted">· {row.frequency}</span></span>
          {row.note ? <p className="text-xs text-muted sm:col-start-2 sm:col-end-4" data-pro>{row.note}</p> : null}
        </li>;
      })}</ul> : null}
      {tab === 'goals' ? <ul className="guide-fill-2 !gap-3">{insights.useCases.map((row) => <li key={row.goal} className="rounded-xl border border-border bg-card/40 p-4">
        <p className="text-sm font-semibold">{row.goal}</p>
        <p className="mt-1 font-mono text-sm text-accent">{row.dose}</p>
        <div className="mt-3 h-2 rounded-full bg-border/40" role="img" aria-label={`${row.weeksMin} ${say("a")} ${row.weeksMax} ${say("semanas")}`}>
          <span className="block h-full rounded-full bg-accent/60" style={{ marginLeft: `${(row.weeksMin / goalMax) * 100}%`, width: `${Math.max(2, ((row.weeksMax - row.weeksMin) / goalMax) * 100)}%` }} />
        </div>
        <p className="mt-1 text-[11px] text-muted">{row.weeksMin === row.weeksMax ? row.weeksMin : `${row.weeksMin}–${row.weeksMax}`} {say("semanas")}</p>
        {row.titration ? <p className="mt-2 text-xs text-muted" data-pro>{row.titration}</p> : null}
      </li>)}</ul> : null}
      {tab === 'titration' && steps.length ? <div>
        <StepChart steps={steps} total={total} unit={steps[0].unit} />
        <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{steps.map((step) => <li key={step.from} className="rounded-xl border border-border bg-card/40 p-3 text-sm">
          <span className="font-mono text-xs text-muted">sem {step.from}–{step.to}</span>
          <p className="font-mono font-semibold">{fmt(step.dose)} {step.unit}</p>
          <p className="text-xs text-muted">{step.purpose}</p>
        </li>)}</ol>
      </div> : null}
      {tab === 'taper' ? <ol className="flex flex-wrap items-center gap-2">{insights.taper.map((row, index) => <li key={row.weekFrom} className="flex items-center gap-2">
        {index ? <ArrowRight className="size-4 text-muted" aria-hidden /> : null}
        <span className="rounded-xl border border-border bg-card/40 px-3 py-2 text-sm"><span className="block font-mono text-[11px] text-muted">sem {row.weekFrom}</span><span className="font-mono font-semibold">{fmt(row.dose)} {row.unit}</span></span>
      </li>)}</ol> : null}
    </div>
  </Panel>;
}

function cycleSpan(cycle: I['cycles'][number] | I['cycle'], say: (source: string) => string): string {
  if (!cycle?.weeksMin || !cycle.weeksMax) return say('sem término descrito');
  return cycle.weeksMin === cycle.weeksMax ? `${cycle.weeksMin} ${say('sem')}` : `${cycle.weeksMin}–${cycle.weeksMax} ${say('sem')}`;
}

/** Week slider. Each described cycle stays selectable; none is collapsed into the others. */
export function CycleSimulator({ insights }: { insights: Pick<I, 'cycle' | 'cycles' | 'titration' | 'onset'> }) {
  const say = useUiSay();
  const options: I['cycles'] = insights.cycles.length
    ? insights.cycles
    : insights.cycle
      ? [{ ...insights.cycle, label: say("Ciclo descrito"), dose: null, note: null }]
      : [];
  const [index, setIndex] = useState(0);
  const selected = options[Math.min(index, Math.max(0, options.length - 1))] ?? null;
  const activeCycle = selected ?? insights.cycle;
  const total = activeCycle?.weeksMax
    ?? InsightsModel.weeks({ cycle: activeCycle, titration: insights.titration, onset: insights.onset });
  const [week, setWeek] = useState(1);
  const shown = Math.min(week, total);
  const id = useId();
  if (!insights.titration.length && !insights.onset.length && !activeCycle) return null;
  const steps = InsightsModel.steps(insights.titration, total);
  const step = InsightsModel.stepAt(steps, shown);
  const active = InsightsModel.onsetAt(insights.onset, shown);
  const plateau = activeCycle?.plateauWeek ?? null;
  return <Panel title={say("Simulador de ciclo")} icon={Clock} testId="cycle-simulator" aside={selected ? `${selected.label}: ${cycleSpan(selected, say)}` : undefined}>
    {options.length > 1 ? <div className="mb-4 flex flex-wrap gap-2" role="listbox" aria-label={say("Ciclos descritos")}>{options.map((option, optionIndex) => <button key={option.label} type="button" aria-pressed={optionIndex === index} onClick={() => { setIndex(optionIndex); setWeek(1); }} className="min-h-11 rounded-xl border border-border px-3 py-2 text-left transition hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/10">
      <span className="block text-sm font-semibold">{option.label}</span>
      <span className="font-mono text-[11px] text-muted">{option.dose ? `${option.dose} · ` : ''}{cycleSpan(option, say)}</span>
    </button>)}</div> : null}
    {selected?.note ? <p className="mb-3 text-xs text-muted">{selected.note}</p> : null}
    <label htmlFor={id} className="flex items-baseline justify-between text-sm"><span>{say("Semana")}</span><output htmlFor={id} className="font-mono text-2xl font-semibold text-accent">{shown}</output></label>
    <input id={id} type="range" min={1} max={total} value={shown} onChange={(event) => setWeek(Number(event.target.value))} className="mt-2 w-full accent-[var(--color-accent)]" />
    <div className="relative mt-1 h-6" aria-hidden>
      {insights.onset.map((row) => <span key={`${row.weekFrom}-${row.effect}`} className="absolute top-1 h-1.5 rounded-full bg-info/50" style={{ left: `${((row.weekFrom - 1) / Math.max(1, total - 1)) * 100}%`, width: `${(((row.weekTo ?? total) - row.weekFrom) / Math.max(1, total - 1)) * 100}%` }} />)}
      {plateau && plateau <= total ? <span className="absolute top-0 h-4 w-0.5 bg-warning" style={{ left: `${((plateau - 1) / Math.max(1, total - 1)) * 100}%` }} /> : null}
    </div>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-border bg-card/40 p-4"><p className="text-[11px] text-muted">{say("Etapa descrita")}</p><p className="mt-1 font-mono text-lg font-semibold">{step ? `${fmt(step.dose)} ${step.unit}` : '—'}</p>{step ? <p className="text-xs text-muted">{step.purpose}</p> : null}</div>
      <div className="rounded-xl border border-border bg-card/40 p-4"><p className="text-[11px] text-muted">{say("Relatado nesta fase")}</p>{active.length ? <ul className="mt-1 space-y-1 text-sm">{active.map((row) => <li key={row.effect}>{row.effect}</li>)}</ul> : <p className="mt-1 text-sm text-muted">{say("Nada descrito para esta semana.")}</p>}{plateau && shown >= plateau ? <p className="mt-2 text-xs text-warning">{say("Platô descrito a partir da semana")} {plateau}.</p> : null}</div>
    </div>
    {steps.length ? <div className="mt-4" data-pro><StepChart steps={steps} total={total} week={shown} unit={steps[0].unit} /></div> : null}
  </Panel>;
}

/** Before and after from a published trial arm. Illustrative, never past the trial endpoint. */
export function ResultProjector({ projection }: { projection: I['projection'] }) {
  const say = useUiSay();
  const doses = InsightsModel.projectionDoses(projection);
  const [index, setIndex] = useState(doses.length - 1);
  const [week, setWeek] = useState(doses[doses.length - 1]?.week ?? 1);
  const [weight, setWeight] = useState('');
  const weekId = useId();
  const weightId = useId();
  const arm = doses[Math.max(0, Math.min(index, doses.length - 1))];
  const delta = useMemo(() => (arm ? InsightsModel.project(arm, week) : 0), [arm, week]);
  if (!projection || !arm) return null;
  const kg = Number(weight.replace(',', '.'));
  const hasWeight = Number.isFinite(kg) && kg > 0;
  const after = hasWeight ? InsightsModel.weightAfter(kg, delta) : null;
  const start = { fat: 0.6, muscle: 0 };
  return <Panel title={say("Antes e depois")} icon={Activity} testId="result-projector" aside={`${say("Estimativa ilustrativa a partir de")} ${projection.basisTrial}`}>
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-5">
        <fieldset><legend className="text-sm">{say("Braço do estudo")}</legend>
          <div className="mt-2 flex flex-wrap gap-2">{doses.map((dose, i) => <button key={dose.dose} type="button" aria-pressed={i === index} onClick={() => { setIndex(i); setWeek(Math.min(week, dose.week)); }} className="min-h-10 rounded-xl border border-border px-3 font-mono text-sm transition hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/10">{fmt(dose.dose)} {dose.unit}</button>)}</div>
        </fieldset>
        <div><label htmlFor={weekId} className="flex items-baseline justify-between text-sm"><span>{say("Semana (até")} {arm.week}{say(", fim do estudo)")}</span><output htmlFor={weekId} className="font-mono text-lg font-semibold">{week}</output></label>
          <input id={weekId} type="range" min={1} max={arm.week} value={Math.min(week, arm.week)} onChange={(event) => setWeek(Number(event.target.value))} className="mt-2 w-full accent-[var(--color-accent)]" /></div>
        <div><label htmlFor={weightId} className="text-sm">{say("Seu peso, em kg (opcional)")}</label>
          <input id={weightId} inputMode="decimal" value={weight} onChange={(event) => setWeight(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-input bg-background px-3 font-mono" /></div>
        <dl className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-border bg-card/40 p-4"><dt className="text-[11px] text-muted">{say("Variação média no estudo")}</dt><dd className="mt-1 font-mono text-2xl font-semibold text-accent">{fmt(Math.round(delta * 10) / 10)}%</dd></div>
          <div className="rounded-xl border border-border bg-card/40 p-4"><dt className="text-[11px] text-muted">{say("Peso ilustrativo")}</dt><dd className="mt-1 font-mono text-2xl font-semibold">{after !== null ? `${fmt(after)} kg` : '—'}</dd></div>
        </dl>
      </div>
      <div className="flex items-end justify-center gap-6 rounded-2xl border border-border bg-card/30 p-4">
        <figure className="flex flex-col items-center"><AnatomyFigure build={start} className="h-56" label={say("Antes: corpo ilustrativo de partida")} /><figcaption className="mt-1 text-xs text-muted">{say("Antes")}</figcaption></figure>
        <figure className="flex flex-col items-center"><AnatomyFigure build={AnatomyModel.afterBuild(delta, start)} className="h-56" label={`${say("Semana")} ${week}: ${say("corpo ilustrativo após")} ${fmt(delta)}${say("% do peso")}`} /><figcaption className="mt-1 text-xs text-accent">{say("Semana")} {week}</figcaption></figure>
      </div>
    </div>
    <table className="mt-5 w-full text-sm" data-pro>
      <caption className="mb-2 text-left text-xs text-muted">{say("Pontos publicados (")}{projection.metric === 'weightPct' ? say("% do peso") : say("lb de gordura")})</caption>
      <thead><tr className="text-left text-xs text-muted"><th className="py-1 font-normal">{say("Dose")}</th><th className="py-1 font-normal">{say("Semana")}</th><th className="py-1 font-normal">{say("Resultado")}</th></tr></thead>
      <tbody>{projection.points.map((point) => <tr key={`${point.dose}-${point.week}`} className="border-t border-border"><td className="py-1.5 font-mono">{fmt(point.dose)} {point.unit}</td><td className="py-1.5 font-mono">{point.week}</td><td className="py-1.5 font-mono">{fmt(point.value)}</td></tr>)}</tbody>
    </table>
    <p className="mt-4 text-xs leading-relaxed text-muted">{say("A curva liga o início ao resultado médio publicado na semana final do estudo. Resultados individuais variam e não são previstos aqui.")}</p>
  </Panel>;
}

/** Trials with arms against placebo; one trial at a time. */
export function TrialExplorer({ trials }: { trials: I['trials'] }) {
  const say = useUiSay();
  const [index, setIndex] = useState(0);
  if (!trials.length) return null;
  const trial = trials[Math.min(index, trials.length - 1)];
  const scale = InsightsModel.trialScale(trial);
  return <Panel title={say("Ensaios")} icon={FlaskConical} testId="trial-explorer">
    {trials.length > 1 ? <div className="mb-4 flex flex-wrap gap-2">{trials.map((item, i) => <button key={item.name} type="button" aria-pressed={i === index} onClick={() => setIndex(i)} className="min-h-10 rounded-xl border border-border px-3 text-sm transition hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/10">{item.name}</button>)}</div> : null}
    <p className="text-sm font-semibold">{trial.name} · {trial.year}</p>
    <p className="mt-1 text-xs text-muted">{trial.outcome}</p>
    <dl className="mt-3 flex flex-wrap gap-2 text-xs" data-pro>
      {trial.n ? <div className="rounded-full border border-border px-3 py-1"><dt className="sr-only">{say("Participantes")}</dt><dd>{say("n =")} {trial.n}</dd></div> : null}
      {trial.weeks ? <div className="rounded-full border border-border px-3 py-1"><dt className="sr-only">{say("Duração")}</dt><dd>{trial.weeks} semanas</dd></div> : null}
      <div className="rounded-full border border-border px-3 py-1"><dt className="sr-only">{say("População")}</dt><dd>{trial.population}</dd></div>
    </dl>
    {trial.arms.length ? <ul className="mt-4 space-y-3">{trial.arms.map((arm) => <li key={arm.dose} className="grid grid-cols-[minmax(0,6rem)_1fr_3.5rem] items-center gap-3 text-sm">
      <span className="truncate font-mono">{arm.dose}</span>
      <span className="space-y-1" role="img" aria-label={`${arm.dose}: ${fmt(arm.value)}${arm.placebo !== null ? `, placebo ${fmt(arm.placebo)}` : ''}`}>
        <span className="block h-2.5 rounded-full bg-accent/80" style={{ width: `${(Math.abs(arm.value) / scale) * 100}%` }} />
        {arm.placebo !== null ? <span className="block h-1.5 rounded-full bg-subtle/60" style={{ width: `${(Math.abs(arm.placebo) / scale) * 100}%` }} /> : null}
      </span>
      <span className="text-right font-mono text-xs">{fmt(arm.value)}</span>
    </li>)}</ul> : null}
    {trial.ref ? <Ref>{trial.ref}</Ref> : null}
  </Panel>;
}

/** Mechanism as a chain from receptor to effect. */
export function PathwayFlow({ pathway }: { pathway: I['pathway'] }) {
  const say = useUiSay();
  if (!pathway) return null;
  return <Panel title={say("Como age")} icon={Activity} testId="pathway-flow">
    <ol className="grid gap-3 md:auto-cols-fr md:grid-flow-col">
      {pathway.steps.map((step, index) => <li key={step.label} className="relative rounded-xl border border-border bg-card/40 p-4">
        <span className="font-mono text-[11px] text-accent">{index + 1}</span>
        <p className="mt-1 text-sm font-semibold">{step.label}</p>
        {step.detail ? <p className="mt-1 text-xs text-muted">{step.detail}</p> : null}
      </li>)}
    </ol>
  </Panel>;
}

const kindLabel = { synergistic: "Sinérgico", additive: "Aditivo", caution: "Cautela" } as const;

function Heat({ value }: { value: number | null }) {
  const strength = value === null ? 0 : Math.min(1, Math.abs(value - 1) * 4);
  return <span className="inline-block min-w-14 rounded-lg px-2 py-1 text-center font-mono text-xs" style={{ background: `color-mix(in srgb, var(--color-success) ${Math.round(strength * 45)}%, transparent)` }}>{InsightsModel.multiplier(value)}</span>;
}

/** Described combinations with their lean, fat and recovery multipliers. */
export function SynergyTable({ synergy, hrefs = {} }: { synergy: I['synergy']; hrefs?: Record<string, string> }) {
  const say = useUiSay();
  if (!synergy.length) return null;
  const name = (row: I['synergy'][number]) => {
    const href = hrefs[row.partnerSlug] ?? hrefs[row.partnerName.toLowerCase()];
    return href ? <a href={href} className="font-semibold text-accent hover:underline">{row.partnerName}</a> : <span className="font-semibold">{row.partnerName}</span>;
  };
  return <Panel title={say("Combinações descritas")} icon={Activity} testId="synergy-table">
    <table className="hidden w-full text-sm md:table">
      <thead><tr className="text-left text-xs text-muted"><th className="py-2 font-normal">{say("Composto")}</th><th className="py-2 font-normal">{say("Tipo")}</th><th className="py-2 font-normal">{say("Massa magra")}</th><th className="py-2 font-normal">{say("Gordura")}</th><th className="py-2 font-normal">{say("Recuperação")}</th></tr></thead>
      <tbody>{synergy.map((row) => <tr key={row.partnerSlug} className="border-t border-border"><td className="py-2">{name(row)}{row.note ? <p className="text-xs text-muted">{row.note}</p> : null}</td><td className="py-2 text-xs">{say(kindLabel[row.kind])}</td><td className="py-2"><Heat value={row.lean} /></td><td className="py-2"><Heat value={row.fat} /></td><td className="py-2"><Heat value={row.recovery} /></td></tr>)}</tbody>
    </table>
    <ul className="grid gap-3 md:hidden">{synergy.map((row) => <li key={row.partnerSlug} className="rounded-xl border border-border bg-card/40 p-4">
      <p className="flex items-center justify-between gap-2 text-sm">{name(row)}<span className="text-xs text-muted">{say(kindLabel[row.kind])}</span></p>
      {row.note ? <p className="mt-1 text-xs text-muted">{row.note}</p> : null}
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] text-muted">
        <div><dt>{say("Massa magra")}</dt><dd className="mt-1"><Heat value={row.lean} /></dd></div>
        <div><dt>{say("Gordura")}</dt><dd className="mt-1"><Heat value={row.fat} /></dd></div>
        <div><dt>{say("Recuperação")}</dt><dd className="mt-1"><Heat value={row.recovery} /></dd></div>
      </dl>
    </li>)}</ul>
  </Panel>;
}

/** Best-for chips for the hero. */
export function BestFor({ items }: { items: string[] }) {
  const say = useUiSay();
  if (!items.length) return null;
  return <ul className="flex flex-wrap gap-2" aria-label={say("Uso principal descrito")}>{items.map((item) => <li key={item} className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs font-medium text-accent"><CheckCircle2 className="size-3.5" aria-hidden />{item}</li>)}</ul>;
}
