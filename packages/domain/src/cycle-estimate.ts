/**
 * Cycle estimate (decision 0007, 001/FR-050, XNU-114). Arithmetic only.
 * A missing duration, dose, frequency, vial, or price omits the row.
 * Nothing here is a dose, an offer, or an order.
 */

const MCG_PER_MG = 1000;
const WEEK_DAYS = 7;
const MONTH_DAYS = 30;
const VIAL_CAP = 800;
const RECONSTITUTION_BAND = 8;
const BULK_VIALS = 10;
const IU_PER_MG: Record<string, number> = {
  somatropin: 3,
  'hgh 191': 3,
  oxytocin: 600,
};

export type CycleOmitReason =
  | 'missing-duration'
  | 'missing-dose'
  | 'unparsed-dose'
  | 'percent-dose'
  | 'unparsed-frequency'
  | 'missing-vial'
  | 'missing-price'
  | 'unconverted-iu';

export type CycleEnd = {
  amountMg: string;
  vials: number;
  costUsd: string;
  priceUsed: 'primary' | 'second';
};

export type CycleEstimateValue = {
  label: 'estimate';
  notice: 'not-an-offer-or-member-dose';
  low: CycleEnd;
  high: CycleEnd;
};

export type CycleEstimateResult =
  | { status: 'estimated'; value: CycleEstimateValue }
  | { status: 'omitted'; reason: CycleOmitReason }
  | { status: 'refused'; reason: 'too-many-vials' };

type Rational = { num: number; den: number };

type Span = { low: number; high: number };

export type CycleEstimateInput = {
  doseText?: string | null;
  frequencyText?: string | null;
  durationText?: string | null;
  vialText?: string | null;
  reconstitutedText?: string | null;
  priceUsd?: number | null;
  secondPriceUsd?: number | null;
  compoundName?: string | null;
};

function reduce(value: Rational): Rational {
  const sign = value.num < 0 ? -1 : 1;
  let left = Math.abs(value.num);
  let right = Math.abs(value.den);
  while (right !== 0) {
    const next = left % right;
    left = right;
    right = next;
  }
  const divisor = left === 0 ? 1 : left;
  return { num: sign * (Math.abs(value.num) / divisor), den: Math.abs(value.den) / divisor };
}

function centsOf(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) {
    return null;
  }
  const cents = Math.round(value * 100);
  if (Math.abs(value * 100 - cents) > 0.001) {
    return null;
  }
  return cents;
}

function money(cents: number): string {
  const whole = Math.trunc(cents / 100);
  const part = String(Math.abs(cents % 100)).padStart(2, '0');
  return `${whole}.${part}`;
}

function milligrams(mcg: number): string {
  const whole = Math.trunc(mcg / MCG_PER_MG);
  const part = String(mcg % MCG_PER_MG).padStart(3, '0').replace(/0+$/u, '');
  return part.length === 0 ? String(whole) : `${whole}.${part}`;
}

function compoundKey(name: string | null | undefined): string {
  return (name ?? '').trim().toLowerCase().replace(/\s+/gu, ' ');
}

function parseCount(text: string): Span | null {
  const match = /^(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?$/u.exec(text.trim());
  if (!match?.[1]) {
    return null;
  }
  const low = Number(match[1]);
  const high = match[2] ? Number(match[2]) : low;
  if (!(low > 0) || !(high > 0)) {
    return null;
  }
  return { low: Math.min(low, high), high: Math.max(low, high) };
}

export default class CycleEstimate {
  static estimate(input: CycleEstimateInput): CycleEstimateResult {
    const days = CycleEstimate.#days(input.durationText);
    if (days === 'missing') {
      return { status: 'omitted', reason: 'missing-duration' };
    }
    const dose = CycleEstimate.#dose(input.doseText, input.compoundName);
    if (typeof dose === 'string') {
      return { status: 'omitted', reason: dose };
    }
    const times = CycleEstimate.#timesPerDay(input.frequencyText);
    if (times === null) {
      return { status: 'omitted', reason: input.frequencyText ? 'unparsed-frequency' : 'unparsed-frequency' };
    }
    const vial = CycleEstimate.#vialMg(input.vialText, input.reconstitutedText);
    if (vial === null) {
      return { status: 'omitted', reason: 'missing-vial' };
    }
    const price = centsOf(input.priceUsd);
    if (price === null) {
      return { status: 'omitted', reason: 'missing-price' };
    }
    const second = centsOf(input.secondPriceUsd);
    const vialMcg = Math.round(vial * MCG_PER_MG);
    if (!(vialMcg > 0)) {
      return { status: 'omitted', reason: 'missing-vial' };
    }
    const ends = (['low', 'high'] as const).map((side) => {
      const amount = CycleEstimate.#amountMcg(dose[side], times, days[side]);
      const vials = Math.ceil(amount / vialMcg);
      return { side, amount, vials };
    });
    if (ends.some((end) => end.vials > VIAL_CAP)) {
      return { status: 'refused', reason: 'too-many-vials' };
    }
    const priced = ends.map((end) => {
      const useSecond = end.vials >= BULK_VIALS && second !== null && second < price;
      const unit = useSecond ? second : price;
      return {
        amountMg: milligrams(end.amount),
        vials: end.vials,
        costUsd: money(end.vials * unit),
        priceUsed: useSecond ? 'second' as const : 'primary' as const,
      };
    });
    const low = priced[0];
    const high = priced[1];
    if (!low || !high) {
      return { status: 'omitted', reason: 'missing-dose' };
    }
    return {
      status: 'estimated',
      value: {
        label: 'estimate', notice: 'not-an-offer-or-member-dose', low, high,
      },
    };
  }

  static #days(text: string | null | undefined): Span | 'missing' {
    if (text === null || text === undefined || text.trim() === '') {
      return 'missing';
    }
    const match = /^(\d+)(?:\s*-\s*(\d+))?\s+(day|days|dia|dias|week|weeks|semana|semanas|month|months|mes|mês|meses)$/iu
      .exec(text.trim());
    if (!match?.[1]) {
      return 'missing';
    }
    const unit = match[3]?.toLowerCase() ?? '';
    let factor = 1;
    if (unit.startsWith('w') || unit.startsWith('s')) {
      factor = WEEK_DAYS;
    } else if (unit.startsWith('m') || unit.startsWith('mês')) {
      factor = MONTH_DAYS;
    }
    const low = Number(match[1]) * factor;
    const high = (match[2] ? Number(match[2]) : Number(match[1])) * factor;
    if (!(low > 0) || !(high > 0)) {
      return 'missing';
    }
    return { low: Math.min(low, high), high: Math.max(low, high) };
  }

  static #dose(
    text: string | null | undefined,
    compoundName: string | null | undefined,
  ): Span | CycleOmitReason {
    if (text === null || text === undefined || text.trim() === '') {
      return 'missing-dose';
    }
    if (/%/u.test(text)) {
      return 'percent-dose';
    }
    const match = /^(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*(mcg|µg|ug|mg|g|iu)$/iu.exec(text.trim());
    if (!match?.[1] || !match[3]) {
      return 'unparsed-dose';
    }
    const span = parseCount(`${match[1]}${match[2] ? `-${match[2]}` : ''}`);
    if (!span) {
      return 'unparsed-dose';
    }
    const unit = match[3].toLowerCase();
    if (unit === 'iu') {
      const perMg = IU_PER_MG[compoundKey(compoundName)];
      if (!perMg) {
        return 'unconverted-iu';
      }
      return { low: (span.low / perMg) * MCG_PER_MG, high: (span.high / perMg) * MCG_PER_MG };
    }
    let toMcg = 1;
    if (unit === 'g') {
      toMcg = 1_000_000;
    } else if (unit === 'mg') {
      toMcg = MCG_PER_MG;
    }
    return { low: span.low * toMcg, high: span.high * toMcg };
  }

  static #timesPerDay(text: string | null | undefined): Rational | null {
    const value = (text ?? '').trim().toLowerCase().replace(/\s+/gu, ' ');
    if (value === '') {
      return null;
    }
    const known: Record<string, Rational> = {
      daily: { num: 1, den: 1 },
      'once daily': { num: 1, den: 1 },
      diária: { num: 1, den: 1 },
      diaria: { num: 1, den: 1 },
      'twice a day': { num: 2, den: 1 },
      'twice daily': { num: 2, den: 1 },
      'duas vezes ao dia': { num: 2, den: 1 },
      'three times a day': { num: 3, den: 1 },
      'três vezes ao dia': { num: 3, den: 1 },
      'tres vezes ao dia': { num: 3, den: 1 },
      'every other day': { num: 1, den: 2 },
      'alternate days': { num: 1, den: 2 },
      'dia sim dia não': { num: 1, den: 2 },
      'dia sim dia nao': { num: 1, den: 2 },
      weekly: { num: 1, den: 7 },
      'once a week': { num: 1, den: 7 },
      semanal: { num: 1, den: 7 },
      'twice a week': { num: 2, den: 7 },
      'twice weekly': { num: 2, den: 7 },
      'duas vezes por semana': { num: 2, den: 7 },
    };
    const direct = known[value];
    if (direct) {
      return direct;
    }
    const perWeek = /^([1-7]) (?:times per week|x per week|vezes por semana)$/u.exec(value);
    if (perWeek?.[1]) {
      return reduce({ num: Number(perWeek[1]), den: 7 });
    }
    return null;
  }

  static #vialMg(
    vialText: string | null | undefined,
    reconstitutedText: string | null | undefined,
  ): number | null {
    const nominal = CycleEstimate.#massMg(vialText);
    if (nominal === null) {
      return null;
    }
    const reconstituted = CycleEstimate.#massMg(reconstitutedText);
    if (reconstituted === null) {
      return nominal;
    }
    const nominalMcg = Math.round(nominal * MCG_PER_MG);
    const reconstitutedMcg = Math.round(reconstituted * MCG_PER_MG);
    const gap = Math.abs(reconstitutedMcg - nominalMcg) * 100;
    const within = gap <= nominalMcg * RECONSTITUTION_BAND;
    return within ? reconstituted : nominal;
  }

  static #massMg(text: string | null | undefined): number | null {
    if (text === null || text === undefined || text.trim() === '') {
      return null;
    }
    const match = /^(\d+(?:\.\d+)?)\s*(mcg|µg|ug|mg|g)$/iu.exec(text.trim());
    if (!match?.[1] || !match[2]) {
      return null;
    }
    const amount = Number(match[1]);
    if (!(amount > 0)) {
      return null;
    }
    const unit = match[2].toLowerCase();
    if (unit === 'g') {
      return amount * 1000;
    }
    if (unit === 'mg') {
      return amount;
    }
    return amount / MCG_PER_MG;
  }

  static #amountMcg(doseMcg: number, times: Rational, days: number): number {
    return Math.round((doseMcg * times.num * days) / times.den);
  }
}
