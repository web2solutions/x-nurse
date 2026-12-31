import type { BodyPlace, Product, PublicBodyTimeline } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { localText } from './catalog';
import { guideList, guideText } from './compare';

export type PeptideUnit = 'minuto' | 'hora' | 'dia' | 'semana' | 'mes';

export type PeptideSpan = { from: number; to: number; unit: PeptideUnit };

export type PeptideMoment = {
  label: string;
  text: string;
  span: PeptideSpan | null;
};

export type PeptideEffect = {
  text: string;
  place: BodyPlace | null;
  system: BodyPlace['system'];
};

export type PeptideReading = {
  what: string;
  how: string;
  effects: PeptideEffect[];
  timeline: PeptideMoment[];
  expectation: string;
  bodyTimeline?: PublicBodyTimeline;
};

const head = /^([^:()]{1,60}?)\s*(?:\(([^)]*)\))?\s*:\s*(.+)$/u;
const placeholder = /ficha de referência/iu;
const spanOf = new RegExp(
  [
    String.raw`\b(?:poucos dias|few days)\b`,
    String.raw`\b(?:primeira semana|first week)\b`,
    String.raw`\b(?:\d+\s*[–−-]\s*\d+|\d+\s+(?:a|to)\s+\d+|\d+)\s*`
      + String.raw`(?:minutos?|horas?|dias?|semanas?|meses|minutes?|hours?|days?|weeks?|months?)\b`,
  ].join('|'),
  'giu',
);

const gut = /intestino|gastrointestinal|est[oô]mago|g[aá]stric|mucosa|esvaziamento g[aá]strico|intestin|stomach|gastric/iu;

const units: [RegExp, PeptideUnit][] = [
  [/minutos?|minutes?/iu, 'minuto'],
  [/horas?|hours?/iu, 'hora'],
  [/dias?|days?/iu, 'dia'],
  [/semanas?|^sem\b|weeks?/iu, 'semana'],
  [/meses|m[eê]s|months?/iu, 'mes'],
];

const named: [RegExp, string][] = [
  [/cabelo|capilar|couro cabeludo|\bhair\b|scalp/iu, 'topo-da-cabeca'],
  [/pele|rugas|textura da pele|\bskin\b|wrinkles?/iu, 'rosto'],
  [/cardiovascular|cora[cç][aã]o|press[aã]o arterial|endotelial|\bheart\b|blood pressure|endothelial/iu, 'coracao'],
  [
    new RegExp(
      'intestino|gastrointestinal|est[oô]mago|g[aá]stric|mucosa|'
      + 'esvaziamento g[aá]strico|regi[aã]o abdominal|intestin|stomach|gastric',
      'iu',
    ),
    'abdome',
  ],
  [/f[ií]gado|hep[aá]tic|hepatocelular|\bliver\b|hepatic|hepatocellular/iu, 'figado'],
  [/glic[eê]mic|diabetes|p[aâ]ncreas|glyc(?:e|ae)mic|pancreas/iu, 'pancreas'],
  [/sistema nervoso|neuroprote|fun[cç][aã]o cognitiva|mem[oó]ria|nervous system|cognitive function|\bmemory\b/iu, 'lobo-frontal'],
  [/gordura visceral|abdominal|abd[oô]men|visceral fat/iu, 'abdome'],
  [/articula[cç][aã]o|joelho|massa muscular|m[uú]sculo|\bjoint|\bknee|muscle/iu, 'joelho'],
  [/desejo sexual|libido|excita[cç][aã]o sexual|sexual desire|sexual arousal/iu, 'regiao-genital'],
  [/hip[oó]fise|hipofis|pituitary/iu, 'hipofise'],
];

const splitMarks = (raw: string): string[] => {
  const parts = raw.split(/\s*;\s*/u).map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 && parts.every((part) => head.test(part)) ? parts : [raw];
};

const unitOf = (text: string): PeptideUnit | null => (
  units.find(([words]) => words.test(text))?.[1] ?? null
);

/** The published range of a span, or none when the words give no number. */
export const spanOfLabel = (label: string): PeptideSpan | null => {
  const text = label.trim();
  if (!text) return null;
  const unit = unitOf(text);
  if (!unit) return null;
  const range = text.match(/(\d+)\s*(?:[–−-]|a|to)\s*(\d+)/u);
  if (range) {
    return { from: Number(range[1]), to: Number(range[2]), unit };
  }
  const one = text.match(/\b(\d+)\b/u);
  return one ? { from: Number(one[1]), to: Number(one[1]), unit } : null;
};

const labelledOf = (raw: string): PeptideMoment[] => {
  const arrows = raw.split(/\s*→\s*|\n+/u).map((part) => part.trim()).filter(Boolean);
  const parts = arrows.length > 1 ? arrows : splitMarks(arrows[0] ?? '');
  const labelled = parts.flatMap((part) => {
    const found = part.match(head);
    if (!found) return [];
    const span = found[2]?.trim();
    const label = [(found[1] ?? '').trim(), span ? `(${span})` : ''].filter(Boolean).join(' ');
    return [{
      label,
      text: (found[3] ?? '').trim(),
      span: spanOfLabel(`${found[1] ?? ''} ${span ?? ''}`),
    }];
  });
  return labelled.length === parts.length ? labelled : [];
};

const spansIn = (text: string): RegExpMatchArray[] => [...text.matchAll(spanOf)];

const proseOf = (raw: string): PeptideMoment[] => {
  const text = raw.trim();
  if (!text) return [];
  const sentences = text.split(/(?<=\.)\s+/u).map((part) => part.trim()).filter(Boolean);
  const stations = sentences.flatMap((sentence) => {
    const hits = spansIn(sentence);
    if (hits.length <= 1) {
      const label = hits[0]?.[0] ?? '';
      return [{ label, text: sentence, span: spanOfLabel(label) }];
    }
    let from = 0;
    return hits.map((hit, index) => {
      const next = hits[index + 1]?.index ?? sentence.length;
      const chunk = sentence.slice(from, next).trim();
      from = next;
      return { label: hit[0], text: chunk, span: spanOfLabel(hit[0]) };
    });
  });
  return stations.length ? stations : [{ label: '', text, span: null }];
};

const momentsOf = (raw: string): PeptideMoment[] => {
  const labelled = labelledOf(raw);
  return labelled.length ? labelled : proseOf(raw);
};

const textsOf = (product: Product, locale: Locale): string[] => {
  const listed = guideList(product.guide, 'benefits', locale);
  if (listed.length) return listed;
  const raw = guideText(product.guide, 'benefits', locale) ?? '';
  if (raw.startsWith('[')) return [];
  return raw.split(/\n+|(?:^|\s)[•·]\s+/u)
    .map((item) => item.replace(/^[-*]\s+/u, '').trim())
    .filter(Boolean);
};

/** The atlas place named by the published words, or none. */
export const placeSlugOf = (text: string): string | null => (
  named.find(([words]) => words.test(text))?.[1] ?? null
);

/** The system an effect opens, or none when the effect is external or has no place. */
export const systemOf = (
  text: string,
  place: BodyPlace | null,
): BodyPlace['system'] => {
  if (!place) return null;
  if (place.system) return place.system;
  if (gut.test(text) && place.slug === 'abdome') return 'digestive';
  return place.slug === 'lobo-frontal' ? 'nervous' : null;
};

/** The published reading of one peptide: what it is, its effects, and its timeline. */
export function peptideReading(
  product: Product,
  places: readonly BodyPlace[] = [],
  locale: Locale = 'pt',
): PeptideReading {
  const summary = localText(product.texts, 'summary', locale);
  const expectation = guideText(product.guide, 'expectationTimeline', locale)
    || guideText(product.guide, 'timeline', locale)
    || '';
  const timeline = momentsOf(expectation);
  const known = new Map(places.map((place) => [place.slug, place]));
  const bodyTimeline = product.guide?.insights?.bodyTimeline;
  return {
    what: placeholder.test(summary) ? '' : summary,
    how: guideText(product.guide, 'mechanism', locale) ?? '',
    effects: textsOf(product, locale).map((text) => {
      const place = known.get(placeSlugOf(text) ?? '') ?? null;
      return { text, place, system: systemOf(text, place) };
    }),
    timeline,
    expectation: '',
    ...(bodyTimeline && bodyTimeline.compoundSlug === product.slug ? { bodyTimeline } : {}),
  };
}
