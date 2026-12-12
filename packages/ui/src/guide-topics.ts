/** FAQ topics (G20) and body-map sites (G11), read only from the published text. */

export type FaqTopic = { id: string; label: string };

const topicRules: { topic: FaqTopic; pattern: RegExp }[] = [
  { topic: { id: 'preparo', label: 'Preparo' }, pattern: /reconstitu|dilu|água bacteriost|misturar|frasco|pó liofil/iu },
  { topic: { id: 'dose', label: 'Dose' }, pattern: /\bdose|\bmcg\b|\bmg\b|quantidade|unidades?\b|seringa/iu },
  { topic: { id: 'aplicacao', label: 'Aplicação' }, pattern: /aplica|injet|agulha|subcut|intramus|nasal|oral/iu },
  { topic: { id: 'armazenamento', label: 'Armazenamento' }, pattern: /geladeira|refriger|armazen|temperatura|validade|conserv|congel/iu },
  { topic: { id: 'seguranca', label: 'Segurança' }, pattern: /efeito|colateral|risco|segur|contraind|interaç|gestant|alerg/iu },
  { topic: { id: 'resultados', label: 'Resultados' }, pattern: /resultado|quanto tempo|semanas|quando .*efeito|benef/iu },
];

const general: FaqTopic = { id: 'geral', label: 'Geral' };

/** First matching topic for a question; the question wins over the answer. */
export function faqTopic(question: string, answer = ''): FaqTopic {
  const byQuestion = topicRules.find((rule) => rule.pattern.test(question));
  if (byQuestion) return byQuestion.topic;
  return topicRules.find((rule) => rule.pattern.test(answer))?.topic ?? general;
}

/** Topics present in a list of questions, in rule order, with counts. */
export function faqTopics(questions: { q: string; a: string }[]): (FaqTopic & { count: number })[] {
  const counts = new Map<string, number>();
  questions.forEach(({ q, a }) => {
    const { id } = faqTopic(q, a);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  });
  return [...topicRules.map((rule) => rule.topic), general]
    .filter((topic) => counts.has(topic.id))
    .map((topic) => ({ ...topic, count: counts.get(topic.id) ?? 0 }));
}

export type BodySide = 'frente' | 'costas';
export type BodySite = {
  label: string; side: BodySide; cx: number; cy: number; rx: number; ry: number;
};

const sites: (BodySite & { pattern: RegExp })[] = [
  {
    label: 'Abdômen', side: 'frente', pattern: /abd[oô]men|barriga|umbigo/iu, cx: 100, cy: 104, rx: 17, ry: 14,
  },
  {
    label: 'Coxa', side: 'frente', pattern: /coxa/iu, cx: 87, cy: 157, rx: 9, ry: 22,
  },
  {
    label: 'Flanco', side: 'frente', pattern: /flanco|lateral do abd|cintura|love handle/iu, cx: 120, cy: 112, rx: 6, ry: 12,
  },
  {
    label: 'Braço', side: 'costas', pattern: /braço|bra[cç]os|deltoide|tr[ií]ceps/iu, cx: 138, cy: 82, rx: 6, ry: 15,
  },
  {
    label: 'Glúteo', side: 'costas', pattern: /gl[uú]te|nádega/iu, cx: 100, cy: 134, rx: 17, ry: 10,
  },
];

/** Sites the text names, in the order the text first names them (the described rotation). */
export function bodySites(text: string): BodySite[] {
  return sites
    .map((site) => ({ site, at: text.search(site.pattern) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at)
    .map(({ site: { pattern, ...site } }) => site);
}

export type ApplicationArea = BodySite & { cited: boolean };

const documented = sites.map(({ pattern, ...site }) => site);

/**
 * Subcutaneous technique shows every documented area. The ones the record names are cited.
 * Any other technique keeps only the areas its own text names.
 */
export function applicationAreas(text: string): ApplicationArea[] {
  const cited = new Set(bodySites(text).map((site) => site.label));
  if (!/subcut/iu.test(text)) {
    return bodySites(text).map((site) => ({ ...site, cited: true }));
  }
  return documented.map((site) => ({ ...site, cited: cited.has(site.label) }));
}

export type FigureMark = ApplicationArea & { caption: boolean };

/** The same documented area on both sides of the body. A midline area stays one mark. */
export function figureMarks(areas: ApplicationArea[]): FigureMark[] {
  return areas.flatMap((area) => {
    if (area.label === 'Glúteo') {
      return [
        { ...area, cx: 86, caption: true },
        { ...area, cx: 114, caption: false },
      ];
    }
    const twin = 200 - area.cx;
    if (Math.abs(twin - area.cx) < 12) return [{ ...area, caption: true }];
    return [
      { ...area, caption: true },
      { ...area, cx: twin, caption: false },
    ];
  });
}

/** Needle angles the text states in degrees (45°, 90 graus), deduplicated and sorted. */
export function needleAngles(text: string): number[] {
  // A range ("45–90°") names both ends.
  const found = [...text.matchAll(/\b(\d{2})(?:\s*(?:[–-]|a|e|ou)\s*(\d{2}))?\s*(?:°|º|graus)/giu)]
    .flatMap((match) => [match[1], match[2]].filter(Boolean).map(Number))
    .filter((angle) => angle >= 15 && angle <= 90);
  return [...new Set(found)].sort((a, b) => a - b);
}

/** Whether the text describes rotating sites. */
export function mentionsRotation(text: string): boolean {
  return /rod[ií]zio|rotacion|rota[cç][aã]o|alternar|alterne|variar o local/iu.test(text);
}
