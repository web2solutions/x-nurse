/**
 * Typed reading of a published guide (005/FR-003, 009/FR-009).
 *
 * Every widget reads the guide through this model, so that a number on screen always comes from a
 * structured field (a protocol tier, a dose-by-objective row, a scalar) and never from free prose.
 * Prose is only split at its published structural markers (arrows, numbered steps, JSON arrays).
 */

import {
  DoseParser, formatNumber, type Dose, type DoseRange, type GuideScalar,
} from './dose-parser';

export { DoseParser, formatNumber };
export type { Dose, DoseRange, GuideScalar };

/** One draw on a U-100 syringe: 100 marks are 1 mL. */
export type SyringeDraw = {
  ml: number;
  marks: number;
  perVial: number;
  mgPerMl: number;
};

export type GuideInput = {
  scalars: Record<string, GuideScalar>;
  texts: Record<string, { pt: string | null; en: string | null }>;
  reconstitution: Record<string, GuideScalar>[] | null;
  protocolTiers: Record<string, GuideScalar>[] | null;
  syringe: Record<string, GuideScalar> | null;
  blendComponents: { slug: string; name: string }[] | null;
};

export type Tier = {
  key: string;
  label: string;
  dose: DoseRange | null;
  doseText: string;
  frequency: string;
  duration: string;
  route: string;
  source: string;
  community: boolean;
};

export type Objective = {
  objective: string; dose: DoseRange | null; doseText: string; frequency: string;
};
export type RoutePlan = {
  route: string; label: string; primary: boolean; phases: { label: string; text: string }[];
};
export type Stage = {
  label: string; detail: string; text: string; from: number | null; to: number | null;
};
export type Rhythm = { on: number; off: number; raw: string };
export type Combo = { name: string; reason: string; group: 'peptide' | 'supplement' };
export type Reference = {
  index: number; text: string; year: number | null; journal: string; link: string | null;
};
export type LevelPoint = { t: number; level: number };
export type Question = { q: string; a: string; topic: string };
export type StudyKind = 'human' | 'animal' | 'cell' | 'review' | 'unspecified';

const levelLabels: Record<string, string> = {
  beginner: 'Iniciante',
  iniciante: 'Iniciante',
  moderate: 'Intermediária',
  intermediate: 'Intermediária',
  intermediário: 'Intermediária',
  intermediario: 'Intermediária',
  aggressive: 'Avançada',
  advanced: 'Avançada',
  avançado: 'Avançada',
  avancado: 'Avançada',
  maintenance: 'Manutenção',
  manutenção: 'Manutenção',
  initiation: 'Início',
  titration: 'Titragem',
  titragem: 'Titragem',
  target: 'Alvo',
  standard: 'Padrão',
  usual: 'Usual',
  loading: 'Ataque',
};

const englishTerms: [RegExp, string][] = [
  [/\bonce daily\b/giu, '1x ao dia'], [/\btwice daily\b/giu, '2x ao dia'], [/\bonce weekly\b/giu, '1x por semana'],
  [/\btwice weekly\b/giu, '2x por semana'], [/\b(\d)x daily\b/giu, '$1x ao dia'], [/\b(\d)x weekly\b/giu, '$1x por semana'],
  [/\/day\b/giu, '/dia'], [/\/week\b/giu, '/semana'], [/\bdaily\b/giu, 'diária'], [/\bweekly\b/giu, 'semanal'],
  [/\bevery other day\b/giu, 'dias alternados'], [/\balternate days\b/giu, 'dias alternados'],
  [/\bmorning\b/giu, 'manhã'], [/\bevening\b/giu, 'noite'], [/\bbedtime\b/giu, 'antes de dormir'],
  [/\bfasting\b/giu, 'em jejum'], [/\bsplit dose\b/giu, 'dose dividida'], [/\bor\b/gu, 'ou'],
  [/\bdays\b/giu, 'dias'], [/\bday\b/giu, 'dia'], [/\bweeks\b/giu, 'semanas'], [/\bweek\b/giu, 'semana'],
  [/\bmonths\b/giu, 'meses'], [/\bmonth\b/giu, 'mês'], [/(\d)w\b/gu, '$1 sem'],
];

const routeLabels: Record<string, string> = {
  subcutaneous: 'Subcutânea',
  intramuscular: 'Intramuscular',
  oral: 'Oral',
  intranasal: 'Intranasal',
  nasal: 'Intranasal',
  topical: 'Tópica',
  sublingual: 'Sublingual',
  intravenous: 'Intravenosa',
  transdermal: 'Transdérmica',
  sc: 'Subcutânea',
  subq: 'Subcutânea',
  im: 'Intramuscular',
  iv: 'Intravenosa',
};

const frequencyLabels: Record<string, string> = {
  daily: 'Diária',
  weekly: 'Semanal',
  'twice daily': 'Duas vezes ao dia',
  'every other day': 'Dias alternados',
  'twice weekly': 'Duas vezes por semana',
  '3x weekly': 'Três vezes por semana',
};

const questionTopics: [string, RegExp][] = [
  ['Preparo e conservação', /reconstitu|armazen|geladeira|refriger|conserv|água bacterio|diluent|frasco/iu],
  ['Dose e uso', /dose|quanto|mcg|\bmg\b|frequên|frequen|ciclo|quando|horário|tomar|aplicar|usar/iu],
  ['Segurança', /efeito|colateral|risco|segur|contraind|interaç|perig|gravidez|lactação/iu],
  ['Resultados e pesquisa', /resultado|funciona|estud|pesquis|evidên|benefício|tempo para/iu],
];

/** Typed view of one product guide. */
export class GuideModel {
  readonly guide: GuideInput | undefined;

  constructor(guide: GuideInput | undefined) {
    this.guide = guide;
  }

  static number(value: number, digits = 2): string {
    return formatNumber(value, digits);
  }

  /** The Portuguese half of a bilingual scalar written as `pt / en`. */
  static pt(value: GuideScalar | undefined): string {
    if (value === null || value === undefined) return '';
    const text = String(value).trim();
    const parts = text.split(/\s+\/\s+/u);
    return parts.length === 2 ? (parts[0] ?? '').trim() : text;
  }

  static json(raw: string): unknown {
    if (!/^\s*[[{]/u.test(raw)) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }

  static level(raw: string): string {
    const clean = raw.trim().replace(/\s+protocol$/iu, '');
    return levelLabels[clean.toLowerCase()] ?? clean;
  }

  /** Portuguese reading of the short English terms used in published frequencies and durations. */
  static terms(raw: string): string {
    return englishTerms
      .reduce((text, [pattern, value]) => text.replace(pattern, value), raw.trim());
  }

  static route(raw: string): string {
    return routeLabels[raw.trim().toLowerCase()] ?? raw.trim();
  }

  /** Subcutaneous, intramuscular and intravenous. An empty or unknown route is not an injection. */
  static injectable(route: string): boolean {
    const label = GuideModel.route(route).toLocaleLowerCase('pt');
    return label === 'subcutânea' || label === 'intramuscular' || label === 'intravenosa';
  }

  static subcutaneous(route: string): boolean {
    return GuideModel.route(route).toLocaleLowerCase('pt') === 'subcutânea';
  }

  /**
   * The published subcutaneous tier for a peptide cycle. The selected tier wins when it is
   * subcutaneous; otherwise the first subcutaneous tier. An oral tier is never rewritten as one.
   */
  static peptideCycleTier(tiers: Tier[], selected: number): Tier | null {
    const current = tiers[selected];
    if (current && GuideModel.subcutaneous(current.route)) return current;
    return tiers.find((tier) => GuideModel.subcutaneous(tier.route)) ?? null;
  }

  /**
   * Syringe mark for one cited amount. Only an injectable route is converted; the arithmetic
   * uses the published vial and water, and returns nothing when either is missing.
   */
  static drawnVolume(
    route: string,
    mcg: number | null,
    vialMg: number | null,
    waterMl: number | null,
    perDay: number | null,
  ): { ml: number; units: number; perVial: number; days: number | null } | null {
    if (!GuideModel.injectable(route) || mcg === null || !(mcg > 0) || !vialMg || !waterMl) {
      return null;
    }
    const ml = mcg / ((vialMg * 1000) / waterMl);
    const perVial = Math.floor((vialMg * 1000) / mcg);
    return {
      ml,
      units: ml * 100,
      perVial,
      days: perDay ? Math.floor(perVial / perDay) : null,
    };
  }

  /** Bacteriostatic water volumes, in mL. A water vial holds at most 3 mL. */
  static readonly waterChoices = [0.5, 1, 1.5, 2, 2.5, 3];

  /** The house default. More water makes a small dose easier to read. */
  static readonly defaultWaterMl = 2;

  /** Marks for one mass dose. Nothing when the inputs cannot make a positive volume. */
  static draw(vialMg: number, waterMl: number, doseMcg: number): SyringeDraw | null {
    if (!(vialMg > 0) || !(waterMl > 0) || !(doseMcg > 0)) return null;
    const mgPerMl = vialMg / waterMl;
    const ml = (doseMcg / 1000) / mgPerMl;
    if (!Number.isFinite(mgPerMl) || !Number.isFinite(ml) || !(ml > 0)) return null;
    return {
      ml,
      marks: ml * 100,
      perVial: Math.floor((vialMg * 1000) / doseMcg),
      mgPerMl,
    };
  }

  /**
   * Water volumes whose draw still fits a 1 mL syringe, richest mark count first.
   * The first one is the easiest to read.
   */
  static waterReads(vialMg: number, doseMcg: number): { waterMl: number; draw: SyringeDraw }[] {
    return GuideModel.waterChoices.flatMap((waterMl) => {
      const drawn = GuideModel.draw(vialMg, waterMl, doseMcg);
      if (!drawn || drawn.ml > 1) return [];
      return [{ waterMl, draw: drawn }];
    }).sort((left, right) => right.draw.marks - left.draw.marks);
  }

  /** The volume with the most marks that still fits in 1 mL. */
  static easiestWaterMl(vialMg: number, doseMcg: number): number | null {
    return GuideModel.waterReads(vialMg, doseMcg)[0]?.waterMl ?? null;
  }

  /** Under two marks, the stopper is hard to line up on the barrel. */
  static hardToRead(marks: number): boolean {
    return marks < 2;
  }

  /** One tenth of the amount, snapped onto 1, 2, 2.5, 5 or 10 times a power of ten. */
  static doseStep(value: number): number {
    if (!(value > 0) || !Number.isFinite(value)) return 1;
    const raw = value / 10;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const factor = [1, 2, 2.5, 5, 10].find((item) => item * pow >= raw) ?? 10;
    return factor * pow;
  }

  static frequency(raw: string): string {
    return frequencyLabels[raw.trim().toLowerCase()] ?? GuideModel.terms(raw);
  }

  get present(): boolean {
    return !!this.guide;
  }

  text(key: string): string {
    const value = this.guide?.texts[key];
    return value?.pt?.trim() || value?.en?.trim() || '';
  }

  scalar(key: string): string {
    const value = this.guide?.scalars[key];
    return value === null || value === undefined ? '' : String(value).trim();
  }

  numeric(key: string): number | null {
    const value = this.guide?.scalars[key];
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string' || !value.trim()) return null;
    const parsed = Number(value.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
  }

  /** A published list: a JSON array of strings, else one item per line or bullet. */
  list(key: string): string[] {
    const raw = this.text(key);
    if (!raw) return [];
    const parsed = GuideModel.json(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => (typeof item === 'string' ? item : String((item as { text?: unknown })?.text ?? ''))).map((item) => item.trim()).filter(Boolean);
    }
    return raw.split(/\n+|(?:^|\s)[•·]\s+/u).map((item) => item.replace(/^[-*]\s+/u, '').trim()).filter(Boolean);
  }

  /** Ordered steps from `[{step,text}]`, a string array or numbered prose. */
  steps(key: string): string[] {
    const raw = this.text(key);
    if (!raw) return [];
    const parsed = GuideModel.json(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => {
        if (item && typeof item === 'object') {
          const record = item as Record<string, unknown>;
          return String(record.text ?? record.description ?? '').trim();
        }
        return String(item).trim();
      }).filter(Boolean);
    }
    return raw.split(/\n+|\s*→\s*|(?<=\.)\s+(?=\d+[.)]\s)/u).map((item) => item.replace(/^\d+[.)]\s*/u, '').trim()).filter(Boolean);
  }

  questions(): Question[] {
    const parsed = GuideModel.json(this.text('faq'));
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      const record = item as Record<string, unknown> | null;
      const q = String(record?.q ?? '').trim();
      const a = String(record?.a ?? '').trim();
      if (!q || !a) return [];
      return [{ q, a, topic: GuideModel.topic(q) }];
    });
  }

  /** The summary cards of the usage overview (`{cards, notes}`). */
  overview(): { cards: { label: string; value: string }[]; notes: string[] } {
    const parsed = GuideModel.json(this.text('usageOverview')) as { cards?: unknown; notes?: unknown } | null;
    if (!parsed || Array.isArray(parsed)) return { cards: [], notes: [] };
    const cards = Array.isArray(parsed.cards) ? parsed.cards.flatMap((card) => {
      const record = card as Record<string, unknown> | null;
      const label = String(record?.label ?? '').trim();
      const value = String(record?.value ?? '').trim();
      return label && value ? [{ label, value }] : [];
    }) : [];
    const notes = Array.isArray(parsed.notes)
      ? parsed.notes.map(String).map((note) => note.trim()).filter(Boolean) : [];
    return { cards, notes };
  }

  tiers(): Tier[] {
    const published = GuideModel.#tierRows(this.guide?.protocolTiers ?? [], 'tier');
    const parsed = GuideModel.json(this.text('dosingProtocol'));
    const levels = Array.isArray(parsed)
      ? GuideModel.#tierRows(parsed as Record<string, GuideScalar>[], 'level')
      : [];
    if (!published.length) return levels;
    const known = new Set(published.map((tier) => GuideModel.#tierKey(tier)));
    return [
      ...published,
      ...levels.filter((tier) => !known.has(GuideModel.#tierKey(tier))),
    ];
  }

  objectives(): Objective[] {
    const parsed = GuideModel.json(this.text('dosingByObjective'));
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      const record = item as Record<string, unknown> | null;
      const frequency = String(record?.frequency ?? '').trim();
      let objective = String(record?.objective ?? '').trim();
      if (frequency && objective.endsWith(frequency)) {
        objective = objective.slice(0, -frequency.length).trim();
      }
      const doseText = String(record?.dose ?? '').trim();
      if (!objective) return [];
      return [{
        objective, dose: DoseParser.range(doseText), doseText, frequency,
      }];
    });
  }

  /**
   * Every published range stays available: protocol tiers (community or studied) and any
   * objective range that is not already the same interval. Nothing is dropped or invented.
   */
  static suggestedTiers(tiers: Tier[], objectives: Objective[]): Tier[] {
    const known = new Set(tiers.flatMap((tier) => (
      tier.dose ? [`${tier.dose.min.mcg}-${tier.dose.max.mcg}`] : []
    )));
    const cycle = objectives.flatMap((item, index) => {
      if (!item.dose) return [];
      const key = `${item.dose.min.mcg}-${item.dose.max.mcg}`;
      if (known.has(key)) return [];
      known.add(key);
      return [{
        key: `cycle-${index}`,
        label: GuideModel.#cycleLabel(item.objective, index),
        dose: item.dose,
        doseText: item.doseText,
        frequency: item.frequency,
        duration: '',
        route: GuideModel.#cycleRoute(`${item.frequency} ${item.objective}`),
        source: 'cycle',
        community: false,
      }];
    });
    return cycle.length ? [...tiers, ...cycle] : tiers;
  }

  /** Index of the range that contains the cited usual dose. Others stay selectable. */
  static citedPhase(tiers: Tier[], commonDose: string): number {
    const usual = DoseParser.dose(commonDose)?.mcg;
    if (!usual) return 0;
    const contains = tiers.findIndex((tier) => (
      tier.dose !== null && tier.dose.min.mcg <= usual && usual <= tier.dose.max.mcg
    ));
    if (contains >= 0) return contains;
    let best = 0;
    let gap = Number.POSITIVE_INFINITY;
    tiers.forEach((tier, index) => {
      if (!tier.dose) return;
      const distance = Math.abs(tier.dose.max.mcg - usual);
      if (distance < gap) {
        gap = distance;
        best = index;
      }
    });
    return best;
  }

  /** Endpoints of injectable tiers only. An oral amount never becomes a syringe option. */
  static syringeDoses(tiers: Tier[], commonDose = ''): number[] {
    const injectable = tiers.filter((tier) => GuideModel.injectable(tier.route) && tier.dose);
    const amounts = injectable.flatMap((tier) => (
      tier.dose ? [tier.dose.min.mcg, tier.dose.max.mcg] : []
    ));
    const usual = DoseParser.dose(commonDose)?.mcg;
    const cited = usual !== undefined && injectable.some((tier) => (
      tier.dose !== null && tier.dose.min.mcg <= usual && usual <= tier.dose.max.mcg
    ));
    if (cited && usual) amounts.push(usual);
    return [...new Set(amounts.filter((value) => value > 0))].sort((left, right) => left - right);
  }

  /** Published amounts whose route names oral use, including a mixed line. */
  static oralAmounts(tiers: Tier[]): string[] {
    const seen = new Set<string>();
    return tiers.flatMap((tier) => {
      const text = tier.doseText.trim();
      if (!text || !/oral/iu.test(tier.route) || seen.has(text)) return [];
      seen.add(text);
      return [text];
    });
  }

  /** Distinct cycle amounts, in micrograms, for the dose control. */
  static cycleDoses(tiers: Tier[], objectives: Objective[], commonDose: string): number[] {
    const amounts = [
      ...tiers.flatMap((tier) => (tier.dose ? [tier.dose.min.mcg, tier.dose.max.mcg] : [])),
      ...objectives.flatMap((item) => (item.dose ? [item.dose.min.mcg, item.dose.max.mcg] : [])),
    ];
    const usual = DoseParser.dose(commonDose)?.mcg;
    if (usual) amounts.push(usual);
    return [...new Set(amounts.filter((value) => value > 0))].sort((left, right) => left - right);
  }

  static #cycleLabel(objective: string, index: number): string {
    const head = objective.split('(')[0]?.trim() ?? '';
    if (!head) return `Faixa ${index + 1}`;
    return head.length > 48 ? `${head.slice(0, 45).trim()}…` : head;
  }

  static #tierRows(rows: Record<string, GuideScalar>[], prefix: string): Tier[] {
    return rows.flatMap((row, index) => {
      const name = String(row.name ?? row.level ?? '').trim();
      const doseText = String(row.dose ?? '').trim();
      if (!name && !doseText) return [];
      const source = String(row.sourceType ?? '').trim();
      return [{
        key: `${prefix}-${index}-${name}`,
        label: name ? GuideModel.level(name) : `Faixa ${index + 1}`,
        dose: DoseParser.range(doseText),
        doseText,
        frequency: GuideModel.frequency(String(row.frequency ?? '')),
        duration: GuideModel.terms(String(row.duration ?? '')),
        route: GuideModel.route(String(row.route ?? '')),
        source,
        community: /community|comunidade/iu.test(source),
      }];
    });
  }

  static #tierKey(tier: Tier): string {
    const route = tier.route.toLocaleLowerCase('pt');
    if (!tier.dose) return `${tier.doseText}|${route}`;
    return `${tier.dose.min.mcg}-${tier.dose.max.mcg}|${route}`;
  }

  static #cycleRoute(text: string): string {
    const value = text.toLocaleLowerCase('pt');
    const oral = /\boral\b/u.test(value);
    const skin = /\bsc\b|subcut/u.test(value);
    const muscle = /\bim\b|intramusc/u.test(value);
    const vein = /\biv\b|intraven/u.test(value);
    if (oral && skin) return 'Oral ou subcutânea';
    if (oral && (muscle || vein)) return 'Oral ou injetável';
    if (skin) return 'Subcutânea';
    if (muscle) return 'Intramuscular';
    if (vein) return 'Intravenosa';
    if (oral) return 'Oral';
    return '';
  }

  routes(): RoutePlan[] {
    const parsed = GuideModel.json(this.scalar('routesPt') || this.scalar('routesEn'));
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      const record = item as Record<string, unknown> | null;
      const route = String(record?.route ?? '').trim();
      if (!route) return [];
      const phases = String(record?.protocol ?? '').split(/\n+/u).flatMap((line) => {
        const [label = '', ...rest] = line.split(':');
        const text = rest.join(':').trim();
        return label.trim() && text ? [{ label: GuideModel.level(label.trim()), text }] : [];
      });
      return [{
        route, label: GuideModel.route(route), primary: record?.primary === true, phases,
      }];
    });
  }

  /** Timeline stages split at the published arrows; day spans only from the stage label. */
  timeline(key: 'timeline' | 'expectationTimeline'): Stage[] {
    const raw = this.text(key);
    if (!raw) return [];
    const parts = raw.split(/\s*→\s*|\n+/u).map((part) => part.trim()).filter(Boolean);
    return parts.map((part) => {
      const head = part.match(/^([^:()]{1,60}?)\s*(?:\(([^)]*)\))?\s*:\s*(.+)$/u);
      const label = head ? (head[1] ?? '').trim() : '';
      const span = GuideModel.span(label);
      return {
        label: label || (part.split(/[.;]/u)[0] ?? '').slice(0, 48),
        detail: head?.[2]?.trim() ?? '',
        text: head ? (head[3] ?? '').trim() : part,
        from: span?.[0] ?? null,
        to: span?.[1] ?? null,
      };
    });
  }

  /** Converts `Dias 1–3`, `Semana 4`, `Weeks 2-3` into a day span. */
  static span(label: string): [number, number] | null {
    const match = label.match(/(semanas?|sem\.?|weeks?|wks?|dias?|days?|m[eê]s(?:es)?|months?)\s+(\d+)(?:\s*(?:–|-|a|to)\s*(\d+))?/iu);
    if (!match) return null;
    const unit = (match[1] ?? '').toLowerCase();
    let factor = 1;
    if (unit.startsWith('sem') || unit.startsWith('w')) factor = 7;
    else if (unit.startsWith('m')) factor = 30;
    const from = Number(match[2]);
    const to = Number(match[3] ?? match[2]);
    return [(from - 1) * factor + 1, to * factor];
  }

  /** On/off rhythms published in the tiers' duration or the cycle text. */
  rhythms(): Rhythm[] {
    const sources = [
      ...this.tiers().map((tier) => tier.duration),
      this.text('cycleInfo'),
      this.text('usageProtocol'),
    ].filter(Boolean);
    const seen = new Set<string>();
    const pattern = /(\d+)(?:\s*(?:–|-|a)\s*(\d+))?\s*(dias?|days?|semanas?|sem|weeks?|w)\s*(?:on|ON|de uso|consecutivos)?\s*(?:·|\/|,|e|seguidos de|followed by)?\s*(\d+)(?:\s*(?:–|-|a)\s*(\d+))?\s*(dias?|days?|semanas?|sem|weeks?|w)\s*(?:off|OFF|de pausa|pausa)/gu;
    const rhythms: Rhythm[] = [];
    sources.forEach((source) => {
      Array.from(source.matchAll(pattern)).forEach((match) => {
        const onFactor = /^(?:sem|w)/iu.test((match[3] ?? '')) ? 7 : 1;
        const offFactor = /^(?:sem|w)/iu.test((match[6] ?? '')) ? 7 : 1;
        const on = Number(match[1]) * onFactor;
        const off = Number(match[4]) * offFactor;
        const key = `${on}/${off}`;
        if (on > 0 && off > 0 && !seen.has(key)) {
          seen.add(key);
          rhythms.push({ on, off, raw: match[0].trim() });
        }
      });
    });
    return rhythms;
  }

  /** Named combinations as published: `Name (reason)`; supplements after their heading. */
  combos(): Combo[] {
    const raw = this.text('combinations');
    const combos: Combo[] = [];
    const seen = new Set<string>();
    if (raw) {
      const [peptides, supplements = ''] = raw.split(/suplementos complementares|complementary supplements/iu);
      const read = (text: string, group: Combo['group']) => {
        const named = /([A-Z0-9][\w\s+\-–./αβ]{1,48}?)\s*\(([^()]{3,}(?:\([^()]*\)[^()]*)*)\)/gu;
        Array.from(text.matchAll(named)).forEach((match) => {
          const name = (match[1] ?? '').replace(/^(?:combinações populares|popular combinations)\s*/iu, '').replace(/[›»:·]/gu, '').trim();
          if (name && name.length <= 40 && !seen.has(name.toLowerCase())) {
            seen.add(name.toLowerCase());
            combos.push({ name, reason: (match[2] ?? '').trim(), group });
          }
        });
      };
      read(peptides ?? '', 'peptide');
      read(supplements, 'supplement');
    }
    this.text('stacks').split(/[,;\n]+/u).map((name) => name.trim())
      .filter((name) => name && name.length <= 40 && !/combina|combination/iu.test(name))
      .forEach((name) => {
        if (!seen.has(name.toLowerCase())) {
          seen.add(name.toLowerCase());
          combos.push({ name, reason: '', group: 'peptide' });
        }
      });
    return combos;
  }

  /** Numbered bibliography entries with year, journal and a DOI/PMID link when present. */
  references(): Reference[] {
    const raw = this.scalar('references');
    if (!raw) return [];
    const entries = raw.split(/\n+|\s(?=\d{1,2}\.\s+[A-Z][^\s]*\s)/u).map((line) => line.trim()).filter(Boolean);
    return entries.map((line, position) => {
      const numbered = line.match(/^(\d+)[.)]?\s+(.*)$/u);
      const body = (numbered ? (numbered[2] ?? '') : line).replace(/\s*(?:DOI|PMID|PubMed)?\s*↗\s*$/u, '')
        .replace(/\s+\.(?=\s|$)/gu, '.').trim();
      const year = body.match(/\b(?:19|20)\d{2}\b/u);
      const journal = body.match(/\.\s([^.]{2,60}?)\.\s(?:19|20)\d{2}/u);
      const doi = body.match(/\b(10\.\d{4,9}\/\S+)/u);
      const pmid = body.match(/PMID:?\s*(\d{5,9})/iu);
      let link: string | null = null;
      if (doi) link = `https://doi.org/${(doi[1] ?? '').replace(/[.,;]$/u, '')}`;
      else if (pmid) link = `https://pubmed.ncbi.nlm.nih.gov/${pmid[1]}/`;
      else if (body.length > 12) link = `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(body.slice(0, 160))}`;
      return {
        index: numbered ? Number(numbered[1]) : position + 1,
        text: body,
        year: year ? Number(year[0]) : null,
        journal: journal ? (journal[1] ?? '').trim() : '',
        link,
      };
    });
  }

  /** Half-life in hours, read from the published scalar (first value of a blend list). */
  halfLifeHours(raw?: string): number | null {
    const text = raw ?? this.scalar('halfLife');
    const match = text.match(/(\d+(?:[.,]\d+)?)(?:\s*(?:–|-)\s*(\d+(?:[.,]\d+)?))?\s*(min|minutes?|minutos?|h|hours?|horas?|d|days?|dias?)\b/iu);
    if (!match) return null;
    const low = Number((match[1] ?? '').replace(',', '.'));
    const high = match[2] ? Number(match[2].replace(',', '.')) : low;
    const value = (low + high) / 2;
    const unit = (match[3] ?? '').toLowerCase();
    if (unit.startsWith('m')) return value / 60;
    if (unit.startsWith('d')) return value * 24;
    return value;
  }

  /** The vial mass in mg when the presentation is a single `N mg`. */
  vialMg(): number | null {
    const match = this.scalar('vialSize').match(/^(\d+(?:[.,]\d+)?)\s*mg$/iu);
    return match ? Number((match[1] ?? '').replace(',', '.')) : null;
  }

  /** Water (mL) of the first published reconstitution row. */
  waterMl(): number | null {
    const row = this.guide?.reconstitution?.[0];
    const value = Number(String(row?.ml ?? '').replace(',', '.'));
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  /** Study kind stated in a sentence; `unspecified` when the text does not say. */
  static study(text: string): StudyKind {
    if (/revis[aã]o|meta-?an[aá]lise|review|meta-?analysis/iu.test(text)) return 'review';
    if (/humano|pacientes|voluntários|ensaio clínico|human|patients|clinical trial|pessoas/iu.test(text)) return 'human';
    if (/ratos?|camundongos?|roedores|animais|animal|rats?|mice|murin|coelhos?|primatas?/iu.test(text)) return 'animal';
    if (/in vitro|células|cultura celular|cell culture|cells/iu.test(text)) return 'cell';
    return 'unspecified';
  }

  /** Doses per day stated by a structured frequency (a tier field); null when it is not stated. */
  static perDay(frequency: string): number | null {
    const text = frequency.toLowerCase();
    if (!text.trim() || /as needed|research only|no schedule|reconstitution|conforme/u.test(text)) return null;
    const words: Record<string, number> = {
      once: 1, twice: 2, three: 3, four: 4, 'uma vez': 1,
    };
    const count = (raw: string) => words[raw] ?? Number(raw.replace(',', '.'));
    const every = text.match(/every\s+(\d+)(?:\s*[–-]\s*\d+)?\s*(hours|days|weeks)/u);
    if (every) {
      const amount = Number(every[1]);
      if (every[2] === 'hours') return 24 / amount;
      return 1 / (amount * (every[2] === 'weeks' ? 7 : 1));
    }
    const daily = text.match(/(uma vez|once|twice|three|four|\d+)\s*(?:[–-]\s*\d+\s*)?(?:x|vezes|times)?\s*(?:\/|per|ao|por)?\s*(?:day|dia|daily)/u);
    if (daily) return count((daily[1] ?? ''));
    const weekly = text.match(/(uma vez|once|twice|three|\d+)\s*(?:[–-]\s*\d+\s*)?(?:x|vezes|times)?\s*(?:\/|per|por)?\s*(?:week|semana|weekly)/u);
    if (weekly) return count((weekly[1] ?? '')) / 7;
    if (/every other day|alternate days|dias alternados/u.test(text)) return 0.5;
    if (/biweekly/u.test(text)) return 1 / 14;
    if (/^(?:daily|diária|diario|diário)\b/u.test(text)) return 1;
    if (/weekly|semanal/u.test(text)) return 1 / 7;
    return null;
  }

  /** Position of an evidence or safety grade on a five-step ladder (A = 5 … E/F = 1). */
  static gradeStep(grade: string | null | undefined): number | null {
    const letter = String(grade ?? '').trim().toUpperCase().charAt(0);
    const steps: Record<string, number> = {
      A: 5, B: 4, C: 3, D: 2, E: 1, F: 1,
    };
    return steps[letter] ?? null;
  }

  /** Topic of a question, from the words of the question itself. */
  static topic(question: string): string {
    return questionTopics.find(([, pattern]) => pattern.test(question))?.[0] ?? 'Visão geral';
  }

  /** Repeated-dose relative level, every `interval` hours, over `hours`. Labeled as a model. */
  static levels(halfLife: number, interval: number, hours: number, samples = 160): LevelPoint[] {
    if (!(halfLife > 0) || !(interval > 0) || !(hours > 0)) return [];
    const k = Math.LN2 / halfLife;
    return Array.from({ length: samples + 1 }, (_, index) => {
      const t = (hours * index) / samples;
      const doses = Math.floor(t / interval) + 1;
      const level = Array.from({ length: doses }, (__, n) => Math.exp(-k * (t - n * interval)))
        .reduce((sum, value) => sum + value, 0);
      return { t, level };
    });
  }
}
