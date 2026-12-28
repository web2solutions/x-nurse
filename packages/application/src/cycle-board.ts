import {
  CycleEstimate, CyclePhrase, type CycleEstimateInput, type CycleEstimateResult,
} from '@x-nurse/domain';

type Row = Record<string, unknown>;

type Level = {
  name: string;
  doseText: string;
  frequencyText: string;
  durationText: string;
  frequencyChoices: string[];
};

/** Shapes the estimate board and runs a preview that stores nothing (022). */
export default class CycleBoard {
  static input(input: CycleEstimateInput): CycleEstimateInput {
    return {
      doseText: CyclePhrase.dose(input.doseText) || null,
      frequencyText: CyclePhrase.frequency(input.frequencyText) || null,
      durationText: CyclePhrase.duration(input.durationText) || null,
      vialText: input.vialText ?? null,
      reconstitutedText: input.reconstitutedText ?? null,
      priceUsd: input.priceUsd ?? null,
      secondPriceUsd: input.secondPriceUsd ?? null,
      compoundName: input.compoundName ?? null,
    };
  }

  static preview(input: CycleEstimateInput): CycleEstimateResult {
    return CycleEstimate.estimate(CycleBoard.input(input));
  }

  static body(board: { compounds: Row[]; protocols: Row[]; stacks: Row[] }) {
    const stacks = new Map<string, {
      slug: string;
      name: string;
      members: {
        slug: string;
        name: string;
        doseText: string;
        frequencyText: string;
        durationText: string;
        frequencyChoices: string[];
      }[];
    }>();
    board.stacks.forEach((row) => {
      const slug = String(row.slug);
      const current = stacks.get(slug) ?? { slug, name: String(row.name), members: [] };
      const low = Number(row.dose_min);
      const high = Number(row.dose_max);
      const unit = String(row.unit);
      const frequency = row.frequency === null ? '' : String(row.frequency);
      current.members.push({
        slug: row.product_slug === null || row.product_slug === undefined
          ? String(row.compound_slug)
          : String(row.product_slug),
        name: String(row.compound_name),
        doseText: CyclePhrase.dose(low === high ? `${low} ${unit}` : `${low}-${high} ${unit}`),
        frequencyText: CyclePhrase.frequency(frequency),
        durationText: CyclePhrase.weekSpan(
          row.week_from === null ? null : Number(row.week_from),
          row.week_to === null ? null : Number(row.week_to),
          row.span === null ? null : String(row.span),
        ),
        frequencyChoices: CyclePhrase.frequencyChoices(frequency),
      });
      stacks.set(slug, current);
    });
    return {
      compounds: board.compounds.map((row) => CycleBoard.#compound(row)),
      protocols: board.protocols.map((row) => ({
        id: String(row.id),
        name: String(row.name ?? ''),
        productId: row.product_id === null ? null : String(row.product_id),
        doseText: row.dose_mg === null ? '' : `${Number(row.dose_mg)} mg`,
        frequencyText: CycleBoard.#protocolFrequency(String(row.frequency ?? '')),
        durationText: CycleBoard.#plannedDays(row.started_on, row.planned_end),
        vialText: row.total_mg === null ? '' : `${Number(row.total_mg)} mg`,
        stockMg: row.total_mg === null ? null : Number(row.total_mg),
      })),
      stacks: [...stacks.values()],
    };
  }

  static #compound(row: Row) {
    const levels = CycleBoard.#tiers(row.guide).flatMap((tier) => CycleBoard.#level(tier));
    const scalars = CycleBoard.#scalars(row.guide);
    const minWeeks = row.cycle_min_weeks === null ? null : Number(row.cycle_min_weeks);
    const maxWeeks = row.cycle_max_weeks === null ? null : Number(row.cycle_max_weeks);
    let durationText = '';
    if (minWeeks !== null && maxWeeks !== null && maxWeeks >= minWeeks && minWeeks > 0) {
      durationText = minWeeks === maxWeeks ? `${minWeeks} weeks` : `${minWeeks}-${maxWeeks} weeks`;
    }
    const frequency = row.dose_frequency === null || String(row.dose_frequency) === ''
      ? String(scalars.frequencyEn ?? scalars.frequencyPt ?? '')
      : String(row.dose_frequency);
    const vialText = row.vial_size === null ? String(scalars.vialSize ?? '') : String(row.vial_size);
    return {
      id: String(row.id),
      slug: String(row.slug),
      name: String(row.name),
      doseText: CyclePhrase.dose(
        row.common_dose === null ? String(scalars.commonDose ?? '') : String(row.common_dose),
      ),
      frequencyText: CyclePhrase.frequency(frequency),
      frequencyChoices: CyclePhrase.frequencyChoices(frequency),
      durationText,
      vialText,
      vialChoices: CycleBoard.#vialChoices(scalars.offeredVialMg, vialText),
      priceUsd: row.reference_unit_price_usd === null ? null : Number(row.reference_unit_price_usd),
      secondPriceUsd: row.second_reference_unit_price_usd === null
        ? null
        : Number(row.second_reference_unit_price_usd),
      levels,
    };
  }

  static #level(tier: Record<string, unknown>): Level[] {
    const name = typeof tier.name === 'string' ? tier.name : '';
    if (name === '') {
      return [];
    }
    const frequency = typeof tier.frequency === 'string' ? tier.frequency : '';
    return [{
      name,
      doseText: CyclePhrase.dose(typeof tier.dose === 'string' ? tier.dose : ''),
      frequencyText: CyclePhrase.frequency(frequency),
      durationText: CyclePhrase.duration(typeof tier.duration === 'string' ? tier.duration : ''),
      frequencyChoices: CyclePhrase.frequencyChoices(frequency),
    }];
  }

  static #vialChoices(offered: unknown, vialText: string): string[] {
    const masses = typeof offered === 'string'
      ? offered.split(',').map((part) => part.trim()).filter((part) => part !== '')
      : [];
    const choices = masses.map((mass) => (/\s/u.test(mass) ? mass : `${mass} mg`));
    if (vialText !== '' && !choices.includes(vialText)) {
      choices.push(vialText);
    }
    return choices;
  }

  static #document(value: unknown): Record<string, unknown> | null {
    const parsed = typeof value === 'string' ? JSON.parse(value) as unknown : value;
    return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : null;
  }

  static #scalars(value: unknown): Record<string, unknown> {
    const document = CycleBoard.#document(value);
    const scalars = document?.scalars;
    return typeof scalars === 'object' && scalars !== null ? scalars as Record<string, unknown> : {};
  }

  static #tiers(value: unknown): Record<string, unknown>[] {
    const tiers = CycleBoard.#document(value)?.protocolTiers;
    if (!Array.isArray(tiers)) {
      return [];
    }
    return tiers.filter((tier) => typeof tier === 'object' && tier !== null) as Record<string, unknown>[];
  }

  static #protocolFrequency(value: string): string {
    const mapped: Record<string, string> = {
      daily: 'diária',
      twice_a_day: 'duas vezes ao dia',
      weekly: 'semanal',
      alternate_days: 'dia sim dia não',
      '2_per_week': '2 vezes por semana',
      '3_per_week': '3 vezes por semana',
      '4_per_week': '4 vezes por semana',
      '5_per_week': '5 vezes por semana',
      '6_per_week': '6 vezes por semana',
    };
    return mapped[value] ?? '';
  }

  static #plannedDays(start: unknown, end: unknown): string {
    const from = CycleBoard.#dayStamp(start);
    const to = CycleBoard.#dayStamp(end);
    if (from === null || to === null || to < from) {
      return '';
    }
    return `${Math.round((to - from) / 86_400_000) + 1} days`;
  }

  /** A stored day is a date string or the Date a driver returns for that column. */
  static #dayStamp(value: unknown): number | null {
    if (value === null || value === undefined) return null;
    const text = value instanceof Date
      ? value.toISOString().slice(0, 10)
      : String(value).slice(0, 10);
    const stamp = Date.parse(`${text}T00:00:00Z`);
    return Number.isFinite(stamp) ? stamp : null;
  }
}
