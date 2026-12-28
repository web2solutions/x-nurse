import type { GuideInsights } from '@x-nurse/contracts';
import { CopyBook } from '@x-nurse/i18n';
import InterfaceCopy from './interface-copy';

type Insights = GuideInsights;
export type EffectArea = Insights['effects'][number]['area'];
export type Basis = Insights['effects'][number]['basis'];
export type Tier = Insights['sideEffects'][number]['tier'];
export type Scale = { min: number; max: number; unit: string };
export type Step = { from: number; to: number; dose: number; unit: string; purpose: string };

const areaLabels: Record<EffectArea, string> = {
  fatLoss: 'Perda de gordura',
  muscle: 'Massa muscular',
  strength: 'Força',
  endurance: 'Resistência',
  recovery: 'Recuperação',
  cognition: 'Cognição',
  sleep: 'Sono',
  skin: 'Pele',
  metabolic: 'Metabolismo',
  appetite: 'Apetite',
};

const basisLabels: Record<Basis, string> = {
  trial: 'Ensaio em humanos',
  animal: 'Estudo em animais',
  'in-vitro': 'Estudo in vitro',
  anecdotal: 'Relato de uso',
};

const tierLabels: Record<Tier, string> = {
  common: 'Comuns',
  uncommon: 'Incomuns',
  rare: 'Raros e graves',
  contraindication: 'Não usar quando',
};

const tierOrder: Tier[] = ['common', 'uncommon', 'rare', 'contraindication'];

/**
 * Pure reading of the guide v4 `insights` block. It only reshapes published numbers: it never
 * fills a missing value, and the projection never extrapolates past the cited trial.
 */
export class InsightsModel {
  static area(area: EffectArea): string {
    return areaLabels[area];
  }

  static basis(basis: Basis): string {
    return basisLabels[basis];
  }

  static tier(tier: Tier): string {
    return tierLabels[tier];
  }

  /** Hours in the unit a reader expects: minutes under 1 h, days from 48 h. */
  static hours(value: number): string {
    if (value < 1) return `${Math.round(value * 60)} min`;
    if (value < 48) return `${InsightsModel.num(value)} h`;
    return `${InsightsModel.num(value / 24)} ${CopyBook.say(InterfaceCopy.document(), 'dias')}`;
  }

  static num(value: number): string {
    const tag = InterfaceCopy.document() === 'en' ? 'en-GB' : 'pt-BR';
    return new Intl.NumberFormat(tag, { maximumFractionDigits: 2 }).format(value);
  }

  /** Published pharmacokinetic figures as label and value, without the missing ones. */
  static pk(pk: Insights['pk']): { key: string; label: string; value: string; pro: boolean }[] {
    if (!pk) return [];
    const rows: [string, string, number | null, (v: number) => string, boolean][] = [
      ['halfLife', 'Meia-vida', pk.halfLifeHours, InsightsModel.hours, false],
      ['duration', 'Duração do efeito', pk.durationHours, InsightsModel.hours, false],
      ['tmax', 'Pico no sangue', pk.tmaxHours, InsightsModel.hours, true],
      ['bio', 'Biodisponibilidade', pk.bioavailabilityPct, (v) => `${InsightsModel.num(v)}%`, true],
      ['mass', 'Massa molar', pk.molarMass, (v) => `${InsightsModel.num(v)} g/mol`, true],
    ];
    return rows.filter((row) => row[2] !== null)
      .map(([key, label, value, format, pro]) => ({
        key, label, value: format(value as number), pro,
      }));
  }

  static effects(effects: Insights['effects']): Insights['effects'] {
    return [...effects].sort((a, b) => b.score - a.score);
  }

  /** Adverse events with a published incidence, highest first, with the excess over placebo. */
  static incidence(sideEffects: Insights['sideEffects']) {
    return sideEffects
      .filter((item) => item.incidencePct !== null)
      .map((item) => ({
        name: item.name,
        tier: item.tier,
        drug: item.incidencePct as number,
        placebo: item.placeboPct,
        excess: item.placeboPct === null ? null : (item.incidencePct as number) - item.placeboPct,
      }))
      .sort((a, b) => b.drug - a.drug);
  }

  /** Side effects grouped by tier, in clinical order, without empty tiers. */
  static tiers(sideEffects: Insights['sideEffects']) {
    return tierOrder
      .map((tier) => ({
        tier, label: tierLabels[tier], items: sideEffects.filter((item) => item.tier === tier),
      }))
      .filter((group) => group.items.length);
  }

  /** Bounds of the dose ladder for one shared scale; null when units differ or it is empty. */
  static ladderScale(ladder: Insights['doseLadder']): Scale | null {
    const units = new Set(ladder.map((row) => row.unit));
    const [unit] = [...units];
    if (unit === undefined || units.size > 1) return null;
    return {
      min: Math.min(...ladder.map((row) => row.min)),
      max: Math.max(...ladder.map((row) => row.max)),
      unit,
    };
  }

  /** Position (0–1) of a value on the ladder scale. */
  static position(value: number, scale: { min: number; max: number }): number {
    if (scale.max === scale.min) return 1;
    return (value - scale.min) / (scale.max - scale.min);
  }

  /** Total weeks the cycle widgets draw: published maximum, else the last titration week. */
  static weeks(insights: Pick<Insights, 'cycle' | 'titration' | 'onset'>): number {
    const ends = [
      insights.cycle?.weeksMax ?? 0,
      ...insights.titration.map((row) => row.weekTo ?? row.weekFrom),
      ...insights.onset.map((row) => row.weekTo ?? row.weekFrom),
    ];
    return Math.max(4, ...ends);
  }

  /** Titration as closed steps up to `total` weeks; an open last step runs to the end. */
  static steps(titration: Insights['titration'], total: number): Step[] {
    return [...titration].sort((a, b) => a.weekFrom - b.weekFrom)
      .filter((row) => row.weekFrom <= total)
      .map((row) => ({
        from: row.weekFrom,
        to: Math.min(total, row.weekTo ?? total),
        dose: row.dose,
        unit: row.unit,
        purpose: row.purpose,
      }));
  }

  static stepAt(steps: Step[], week: number): Step | null {
    return steps.find((step) => week >= step.from && week <= step.to) ?? null;
  }

  /** Onset rows active in a week. */
  static onsetAt(onset: Insights['onset'], week: number): Insights['onset'] {
    const end = (row: Insights['onset'][number]) => row.weekTo ?? Number.POSITIVE_INFINITY;
    return onset.filter((row) => week >= row.weekFrom && week <= end(row));
  }

  /** Doses with a published outcome, as chips for the projector. */
  static projectionDoses(projection: Insights['projection']) {
    if (!projection) return [];
    const seen = new Map<number, { dose: number; unit: string; week: number; value: number }>();
    projection.points.forEach((point) => {
      const current = seen.get(point.dose);
      if (!current || point.week > current.week) seen.set(point.dose, point);
    });
    return [...seen.values()].sort((a, b) => a.dose - b.dose);
  }

  /**
   * Illustrative change at `week` for a published arm: the trial endpoint scaled by a saturating
   * curve. Weeks beyond the trial endpoint are clamped to it; nothing is extrapolated.
   */
  static project(point: { week: number; value: number }, week: number): number {
    const t = Math.min(Math.max(week, 0), point.week) / point.week;
    const k = 2.5;
    return point.value * ((1 - Math.exp(-k * t)) / (1 - Math.exp(-k)));
  }

  /** Body weight after a percentage change, one decimal. */
  static weightAfter(weight: number, deltaPct: number): number {
    return Math.round(weight * (1 + deltaPct / 100) * 10) / 10;
  }

  /** Largest absolute arm value of a trial, for one shared bar scale. */
  static trialScale(trial: Insights['trials'][number]): number {
    const values = trial.arms.flatMap((arm) => [arm.value, arm.placebo ?? 0]).map(Math.abs);
    return Math.max(1, ...values);
  }

  /** Multiplier as signed percent: 1.2 → "+20%". */
  static multiplier(value: number | null): string {
    if (value === null) return '—';
    const pct = Math.round((value - 1) * 100);
    return pct > 0 ? `+${pct}%` : `${pct}%`;
  }

  /** True when an insights block has anything a widget can show. */
  static any(insights: Insights | null | undefined): insights is Insights {
    if (!insights) return false;
    return Object.values(insights)
      .some((value) => (Array.isArray(value) ? value.length > 0 : value !== null));
  }
}
