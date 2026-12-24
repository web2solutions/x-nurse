import { describe, expect, it } from 'bun:test';
import { DoseParser, GuideModel, type GuideInput } from './guide-model';

function guide(patch: Partial<GuideInput> & {
  text?: Record<string, string>; scalar?: Record<string, string | number | null>;
} = {}): GuideInput {
  return {
    scalars: { ...(patch.scalar ?? {}) },
    texts: Object.fromEntries(Object.entries(patch.text ?? {})
      .map(([key, pt]) => [key, { pt, en: null }])),
    reconstitution: patch.reconstitution ?? null,
    protocolTiers: patch.protocolTiers ?? null,
    syringe: patch.syringe ?? null,
    blendComponents: patch.blendComponents ?? null,
  };
}

describe('DoseParser (005/FR-003: numbers only from structured fields)', () => {
  it('reads single amounts in mcg and mg, with a decimal comma', () => {
    expect(DoseParser.dose('100 mcg')).toEqual({ mcg: 100, unit: 'mcg', raw: '100 mcg' });
    expect(DoseParser.dose('1,5 mg')?.mcg).toBe(1500);
    expect(DoseParser.dose('250 µg')?.unit).toBe('mcg');
  });

  it('refuses absent, zero and unitless values instead of inventing one', () => {
    expect(DoseParser.dose(null)).toBeNull();
    expect(DoseParser.dose(undefined)).toBeNull();
    expect(DoseParser.dose('0 mcg')).toBeNull();
    expect(DoseParser.dose('a little')).toBeNull();
  });

  it('reads ranges with a shared or a per-side unit', () => {
    expect(DoseParser.range('100 – 200 mcg')).toMatchObject({ min: { mcg: 100 }, max: { mcg: 200 } });
    expect(DoseParser.range('500 mcg - 1 mg')).toMatchObject({ min: { mcg: 500 }, max: { mcg: 1000 } });
    expect(DoseParser.range('300 mcg')).toMatchObject({ min: { mcg: 300 }, max: { mcg: 300 } });
    expect(DoseParser.range('2 - 1 mg')).toMatchObject({ min: { mcg: 1000 }, max: { mcg: 1000 } });
    expect(DoseParser.range('')).toBeNull();
  });

  it('formats micrograms for reading', () => {
    expect(DoseParser.format(250)).toBe('250 mcg');
    expect(DoseParser.format(1500)).toBe('1,5 mg');
  });

  it('reads a thousands separator without turning 1.000 mcg into 1 mcg', () => {
    expect(DoseParser.dose('1.000 mcg')?.mcg).toBe(1000);
    expect(DoseParser.dose('2.000 mcg')?.mcg).toBe(2000);
    expect(DoseParser.dose('1,5 mg')?.mcg).toBe(1500);
    expect(DoseParser.range('500 – 1.000 mcg')).toMatchObject({ min: { mcg: 500 }, max: { mcg: 1000 } });
    expect(DoseParser.range('1.500 – 2.000 mcg')).toMatchObject({ min: { mcg: 1500 }, max: { mcg: 2000 } });
  });
});

describe('GuideModel static readers', () => {
  it('keeps the Portuguese half of a bilingual scalar', () => {
    expect(GuideModel.pt('Refrigerar 2–8°C / Refrigerate 2–8°C')).toBe('Refrigerar 2–8°C');
    expect(GuideModel.pt('30 dias')).toBe('30 dias');
    expect(GuideModel.pt(null)).toBe('');
    expect(GuideModel.pt(undefined)).toBe('');
  });

  it('parses JSON only when the text is structured', () => {
    expect(GuideModel.json('[1]')).toEqual([1]);
    expect(GuideModel.json('{broken')).toBeNull();
    expect(GuideModel.json('plain')).toBeNull();
  });

  it('translates levels, routes, frequencies and short English terms', () => {
    expect(GuideModel.level('Beginner Protocol')).toBe('Iniciante');
    expect(GuideModel.level('Titration')).toBe('Titragem');
    expect(GuideModel.level('titragem')).toBe('Titragem');
    expect(GuideModel.level('Custom')).toBe('Custom');
    expect(GuideModel.route('subcutaneous')).toBe('Subcutânea');
    expect(GuideModel.route('Other')).toBe('Other');
    expect(GuideModel.frequency('Daily')).toBe('Diária');
    expect(GuideModel.frequency('1x/day · morning · fasting')).toBe('1x/dia · manhã · em jejum');
    expect(GuideModel.terms('6w on / 2w off')).toBe('6 sem on / 2 sem off');
    expect(GuideModel.terms('2 months or 1 month')).toBe('2 meses ou 1 mês');
  });

  it('converts stage labels into day spans', () => {
    expect(GuideModel.span('Dias 1–3')).toEqual([1, 3]);
    expect(GuideModel.span('Semana 4')).toEqual([22, 28]);
    expect(GuideModel.span('Sem 1-2')).toEqual([1, 14]);
    expect(GuideModel.span('Mês 2')).toEqual([31, 60]);
    expect(GuideModel.span('Pausa')).toBeNull();
  });

  it('classifies a sentence only by the study kind it states', () => {
    expect(GuideModel.study('Meta-análise de 12 ensaios')).toBe('review');
    expect(GuideModel.study('Ensaio clínico em pacientes')).toBe('human');
    expect(GuideModel.study('Em ratos, houve reparo')).toBe('animal');
    expect(GuideModel.study('Em células in vitro')).toBe('cell');
    expect(GuideModel.study('Melhora do sono')).toBe('unspecified');
  });

  it('models repeated-dose levels and refuses invalid inputs', () => {
    const points = GuideModel.levels(1, 24, 48, 4);
    expect(points).toHaveLength(5);
    expect(points[0]).toEqual({ t: 0, level: 1 });
    expect(points[2]?.level).toBeCloseTo(1, 5);
    expect(GuideModel.levels(0, 24, 48)).toEqual([]);
    expect(GuideModel.levels(1, 0, 48)).toEqual([]);
    expect(GuideModel.levels(1, 24, 0)).toEqual([]);
  });

  it('reads doses per day only from a stated frequency', () => {
    expect(GuideModel.perDay('Daily')).toBe(1);
    expect(GuideModel.perDay('Diária')).toBe(1);
    expect(GuideModel.perDay('Twice daily (split dose)')).toBe(2);
    expect(GuideModel.perDay('3x Daily')).toBe(3);
    expect(GuideModel.perDay('1x/dia · em jejum')).toBe(1);
    expect(GuideModel.perDay('2–3x/semana · dias de não-treino')).toBeCloseTo(2 / 7);
    expect(GuideModel.perDay('Once weekly')).toBeCloseTo(1 / 7);
    expect(GuideModel.perDay('Uma vez por semana')).toBeCloseTo(1 / 7);
    expect(GuideModel.perDay('1x por semana')).toBeCloseTo(1 / 7);
    expect(GuideModel.perDay('Once every 48 hours')).toBe(0.5);
    expect(GuideModel.perDay('Every 2 weeks')).toBeCloseTo(1 / 14);
    expect(GuideModel.perDay('Every 3 days')).toBeCloseTo(1 / 3);
    expect(GuideModel.perDay('alternate days · morning')).toBe(0.5);
    expect(GuideModel.perDay('Once weekly or biweekly')).toBeCloseTo(1 / 7);
    expect(GuideModel.perDay('biweekly')).toBeCloseTo(1 / 14);
    expect(GuideModel.perDay('Semanal')).toBeCloseTo(1 / 7);
    expect(GuideModel.perDay('As needed')).toBeNull();
    expect(GuideModel.perDay('')).toBeNull();
    expect(GuideModel.perDay('Series of injections')).toBeNull();
  });

  it('places grades on a five-step ladder', () => {
    expect(GuideModel.gradeStep('A')).toBe(5);
    expect(GuideModel.gradeStep('b+')).toBe(4);
    expect(GuideModel.gradeStep('F')).toBe(1);
    expect(GuideModel.gradeStep(null)).toBeNull();
    expect(GuideModel.gradeStep('?')).toBeNull();
  });

  it('formats numbers in Brazilian Portuguese', () => {
    expect(GuideModel.number(2.5)).toBe('2,5');
  });
});

describe('GuideModel field readers', () => {
  it('handles an absent guide', () => {
    const model = new GuideModel(undefined);
    expect(model.present).toBe(false);
    expect(model.text('faq')).toBe('');
    expect(model.scalar('halfLife')).toBe('');
    expect(model.list('benefits')).toEqual([]);
    expect(model.steps('reconstitutionSteps')).toEqual([]);
    expect(model.questions()).toEqual([]);
    expect(model.tiers()).toEqual([]);
    expect(model.references()).toEqual([]);
    expect(model.timeline('timeline')).toEqual([]);
    expect(model.combos()).toEqual([]);
    expect(model.halfLifeHours()).toBeNull();
    expect(model.vialMg()).toBeNull();
    expect(model.waterMl()).toBeNull();
  });

  it('prefers Portuguese text and falls back to English', () => {
    const value = guide();
    value.texts.summary = { pt: null, en: 'English only' };
    const model = new GuideModel(value);
    expect(model.present).toBe(true);
    expect(model.text('summary')).toBe('English only');
  });

  it('reads numeric scalars from numbers and decimal-comma strings', () => {
    const model = new GuideModel(guide({
      scalar: {
        a: 848.8, b: '2,5', c: 'x', d: '', e: Number.NaN,
      },
    }));
    expect(model.numeric('a')).toBe(848.8);
    expect(model.numeric('b')).toBe(2.5);
    expect(model.numeric('c')).toBeNull();
    expect(model.numeric('d')).toBeNull();
    expect(model.numeric('e')).toBeNull();
    expect(model.numeric('missing')).toBeNull();
  });

  it('reads lists from JSON arrays and from lines or bullets', () => {
    expect(new GuideModel(guide({ text: { benefits: '["a", {"text":"b"}, ""]' } })).list('benefits')).toEqual(['a', 'b']);
    expect(new GuideModel(guide({ text: { benefits: '- a\n- b' } })).list('benefits')).toEqual(['a', 'b']);
  });

  it('reads steps from objects, strings and numbered prose', () => {
    expect(new GuideModel(guide({ text: { s: '[{"step":1,"text":"Limpe"},{"description":"Misture"},{}]' } })).steps('s')).toEqual(['Limpe', 'Misture']);
    expect(new GuideModel(guide({ text: { s: '["Um","Dois"]' } })).steps('s')).toEqual(['Um', 'Dois']);
    expect(new GuideModel(guide({ text: { s: 'Lave. 2. Seque → Guarde' } })).steps('s')).toEqual(['Lave.', 'Seque', 'Guarde']);
  });

  it('groups published questions by topic and drops incomplete ones', () => {
    const faq = JSON.stringify([
      { q: 'Como armazenar?', a: 'Na geladeira.' }, { q: 'Qual dose?', a: '100 mcg.' },
      { q: 'Tem efeito colateral?', a: 'Sonhos.' }, { q: 'Há estudos?', a: 'Poucos.' },
      { q: 'O que é?', a: 'Um peptídeo.' }, { q: '', a: 'x' }, null,
    ]);
    expect(new GuideModel(guide({ text: { faq } })).questions().map((item) => item.topic)).toEqual([
      'Preparo e conservação', 'Dose e uso', 'Segurança', 'Resultados e pesquisa', 'Visão geral',
    ]);
    expect(new GuideModel(guide({ text: { faq: 'not json' } })).questions()).toEqual([]);
  });

  it('reads the usage overview cards and notes', () => {
    const usageOverview = JSON.stringify({ cards: [{ label: 'Dose', value: '100 mcg' }, { label: 'x' }, null], notes: ['n1', ' '] });
    expect(new GuideModel(guide({ text: { usageOverview } })).overview()).toEqual({ cards: [{ label: 'Dose', value: '100 mcg' }], notes: ['n1'] });
    expect(new GuideModel(guide({ text: { usageOverview: '[]' } })).overview()).toEqual({ cards: [], notes: [] });
    expect(new GuideModel(guide({ text: { usageOverview: '{}' } })).overview()).toEqual({ cards: [], notes: [] });
  });

  it('reads protocol tiers, falling back to the dosing protocol levels', () => {
    const tiers = new GuideModel(guide({
      protocolTiers: [
        {
          name: 'Beginner', dose: '100 mcg', frequency: 'Daily', duration: '5 days on / 2 days off', route: 'subcutaneous', sourceType: 'community',
        },
        { name: null, dose: null },
        { name: '', dose: '2 mg' },
      ],
    })).tiers();
    expect(tiers).toHaveLength(2);
    expect(tiers[0]).toMatchObject({
      label: 'Iniciante', frequency: 'Diária', route: 'Subcutânea', community: true, duration: '5 dias on / 2 dias off',
    });
    expect(tiers[1]).toMatchObject({ label: 'Faixa 3', dose: { min: { mcg: 2000 } }, community: false });
    const levels = new GuideModel(guide({ text: { dosingProtocol: '[{"level":"Avançado","dose":"300 mcg"}]' } })).tiers();
    expect(levels[0]).toMatchObject({ label: 'Avançada', dose: { max: { mcg: 300 } } });
  });

  it('reads objectives and removes a repeated frequency from the objective', () => {
    const dosingByObjective = JSON.stringify([
      { objective: 'Sono 1x/dia', dose: '100 – 200 mcg', frequency: '1x/dia' },
      { objective: '', dose: '1 mg' }, null,
    ]);
    expect(new GuideModel(guide({ text: { dosingByObjective } })).objectives()).toEqual([
      {
        objective: 'Sono', dose: expect.objectContaining({ min: expect.objectContaining({ mcg: 100 }) }), doseText: '100 – 200 mcg', frequency: '1x/dia',
      },
    ]);
    expect(new GuideModel(guide({ text: { dosingByObjective: 'x' } })).objectives()).toEqual([]);
  });

  it('reads routes with their phase lines', () => {
    const routesPt = JSON.stringify([
      { route: 'subcutaneous', primary: true, protocol: 'Iniciante: 0.5 mg\nsem valor\nUsual: 1 mg' },
      { route: 'oral' }, { route: '' },
    ]);
    const routes = new GuideModel(guide({ scalar: { routesPt } })).routes();
    expect(routes).toEqual([
      {
        route: 'subcutaneous', label: 'Subcutânea', primary: true, phases: [{ label: 'Iniciante', text: '0.5 mg' }, { label: 'Usual', text: '1 mg' }],
      },
      {
        route: 'oral', label: 'Oral', primary: false, phases: [],
      },
    ]);
    expect(new GuideModel(guide({ scalar: { routesEn: 'x' } })).routes()).toEqual([]);
  });

  it('splits timelines at arrows and reads spans from stage labels only', () => {
    const timeline = 'Dias 1–3 (100 mcg): Sonhos → Semana 4: Plateau → Texto livre sem rótulo.';
    const stages = new GuideModel(guide({ text: { timeline } })).timeline('timeline');
    expect(stages).toEqual([
      {
        label: 'Dias 1–3', detail: '100 mcg', text: 'Sonhos', from: 1, to: 3,
      },
      {
        label: 'Semana 4', detail: '', text: 'Plateau', from: 22, to: 28,
      },
      {
        label: 'Texto livre sem rótulo', detail: '', text: 'Texto livre sem rótulo.', from: null, to: null,
      },
    ]);
  });

  it('collects unique on/off rhythms from tiers and cycle text', () => {
    const model = new GuideModel(guide({
      protocolTiers: [{ name: 'A', dose: '1 mg', duration: '6w on / 2w off' }, { name: 'B', dose: '1 mg', duration: '6w on / 2w off' }],
      text: { cycleInfo: 'Ciclos de 5 dias ON · 2 dias OFF', usageProtocol: '0 dias on 1 dia off' },
    }));
    expect(model.rhythms()).toEqual([
      { on: 42, off: 14, raw: '6 sem on / 2 sem off' },
      { on: 5, off: 2, raw: '5 dias ON · 2 dias OFF' },
    ]);
  });

  it('reads combinations by group and adds short stack names once', () => {
    const combinations = 'Combinações populares Epithalon (sinergia circadiana) Selank (ansiolítico) Suplementos complementares L-Teanina (ondas alfa)';
    const combos = new GuideModel(guide({ text: { combinations, stacks: 'Selank, Ipamorelin, Combinações populares longas' } })).combos();
    expect(combos).toEqual([
      { name: 'Epithalon', reason: 'sinergia circadiana', group: 'peptide' },
      { name: 'Selank', reason: 'ansiolítico', group: 'peptide' },
      { name: 'L-Teanina', reason: 'ondas alfa', group: 'supplement' },
      { name: 'Ipamorelin', reason: '', group: 'peptide' },
    ]);
  });

  it('reads references with year, journal and the best available link', () => {
    const references = [
      '1 Pollard BJ, et al. Delta sleep-inducing peptide. Eur J Anaesthesiol . 2001 . DOI ↗',
      '2 Smith A. Title. J Test. 2010. doi 10.1000/xyz123.',
      'Jones B. Other. PMID: 1234567',
      'Short',
    ].join('\n');
    const refs = new GuideModel(guide({ scalar: { references } })).references();
    expect(refs[0]).toMatchObject({
      index: 1, year: 2001, journal: 'Eur J Anaesthesiol', text: 'Pollard BJ, et al. Delta sleep-inducing peptide. Eur J Anaesthesiol. 2001.',
    });
    expect(refs[0]?.link).toContain('pubmed.ncbi.nlm.nih.gov/?term=');
    expect(refs[1]?.link).toBe('https://doi.org/10.1000/xyz123');
    expect(refs[2]).toMatchObject({ index: 3, year: null, link: 'https://pubmed.ncbi.nlm.nih.gov/1234567/' });
    expect(refs[3]?.link).toBeNull();
    const inline = new GuideModel(guide({ scalar: { references: '1. Wilding JPH et al. N Engl J Med. 2021. 2. Davies M et al. Lancet. 2017.' } })).references();
    expect(inline.map((ref) => ref.year)).toEqual([2021, 2017]);
  });

  it('reads half-life, vial and water from published values', () => {
    const model = new GuideModel(guide({
      scalar: { halfLife: '15 minutes', vialSize: '5 mg' },
      reconstitution: [{ ml: '2', vial: '5 mg' }],
    }));
    expect(model.halfLifeHours()).toBe(0.25);
    expect(model.halfLifeHours('2-3 hours')).toBe(2.5);
    expect(model.halfLifeHours('7 dias')).toBe(168);
    expect(model.halfLifeHours('unknown')).toBeNull();
    expect(model.vialMg()).toBe(5);
    expect(model.waterMl()).toBe(2);
    expect(new GuideModel(guide({ scalar: { vialSize: '5 mg + 5 mg' }, reconstitution: [{ ml: 'x' }] })).waterMl()).toBeNull();
  });
});

describe('route delivery', () => {
  const tier = (route: string, label = route) => ({
    key: label,
    label,
    dose: null,
    doseText: '',
    frequency: 'Diária',
    duration: '',
    route,
    source: '',
    community: false,
  });

  it('draws a syringe only for an injectable route', () => {
    expect(GuideModel.injectable('oral')).toBe(false);
    expect(GuideModel.injectable('Oral')).toBe(false);
    expect(GuideModel.injectable('')).toBe(false);
    expect(GuideModel.injectable('mystery')).toBe(false);
    expect(GuideModel.injectable('topical')).toBe(false);
    expect(GuideModel.injectable('subcutaneous')).toBe(true);
    expect(GuideModel.injectable('Subcutânea')).toBe(true);
    expect(GuideModel.injectable('im')).toBe(true);
    expect(GuideModel.injectable('iv')).toBe(true);
    const oral = GuideModel.drawnVolume('Oral', 50000, 50, 2, 1);
    const skin = GuideModel.drawnVolume('Subcutânea', 50000, 50, 2, 1);
    expect(oral).toBeNull();
    expect(skin).toEqual({
      ml: 2, units: 200, perVial: 1, days: 1,
    });
  });

  it('picks the published subcutaneous tier for a peptide cycle', () => {
    const oral = tier('Oral', 'oral');
    const subq = tier('Subcutânea', 'subq');
    const second = tier('Subcutânea', 'second');
    const muscle = tier('Intramuscular', 'im');
    expect(GuideModel.peptideCycleTier([oral, subq], 0)).toBe(subq);
    expect(GuideModel.peptideCycleTier([oral, subq, second], 2)).toBe(second);
    expect(GuideModel.peptideCycleTier([oral, muscle], 1)).toBeNull();
    expect(GuideModel.peptideCycleTier([subq, muscle], 1)).toBe(subq);
  });
});

describe('suggested cycle doses', () => {
  it('keeps a community card that sits near the cited usual dose', () => {
    const model = new GuideModel(guide({
      protocolTiers: [
        {
          name: 'beginner', dose: '100 mcg', sourceType: 'community', route: 'subcutaneous',
        },
        {
          name: 'moderate', dose: '250 mcg', sourceType: 'community', route: 'subcutaneous',
        },
      ],
    }));
    const shown = GuideModel.suggestedTiers(model.tiers(), model.objectives());
    expect(shown.map((tier) => tier.dose?.max.mcg)).toEqual([100, 250]);
  });

  it('keeps the community card and adds the cycle ranges around the cited usual dose', () => {
    const model = new GuideModel(guide({
      protocolTiers: [
        {
          name: 'beginner', dose: '100 mcg', sourceType: 'community', route: 'subcutaneous',
        },
        {
          name: 'moderate', dose: '250 mcg', sourceType: 'community', route: 'subcutaneous',
        },
        {
          name: 'aggressive', dose: '500 mcg', sourceType: 'community', route: 'subcutaneous',
        },
      ],
      text: {
        dosingByObjective: JSON.stringify([
          {
            objective: 'Antioxidação local (uso tópico ou SC) 1x/dia via SC',
            dose: '500 – 1.000 mcg',
            frequency: '1x/dia via SC',
          },
          {
            objective: 'Fibroblastos 1x/dia via SC',
            dose: '1.000 – 1.500 mcg',
            frequency: '1x/dia via SC',
          },
          {
            objective: 'Reparo 1x/dia via SC',
            dose: '1.500 – 2.000 mcg',
            frequency: '1x/dia via SC',
          },
        ]),
      },
    }));
    const shown = GuideModel.suggestedTiers(model.tiers(), model.objectives());
    expect(shown.filter((tier) => tier.community).map((tier) => tier.dose?.max.mcg)).toEqual([
      100, 250, 500,
    ]);
    expect(shown.map((tier) => tier.dose?.max.mcg)).toEqual([100, 250, 500, 1000, 1500, 2000]);
    expect(shown[3]?.route).toBe('Subcutânea');
    expect(GuideModel.cycleDoses(shown, model.objectives(), '2 mg')).toEqual([
      100, 250, 500, 1000, 1500, 2000,
    ]);
    expect(GuideModel.citedPhase(shown, '2 mg')).toBe(5);
  });

  it('keeps the oral phases and adds the subcutaneous line without injecting the oral amounts', () => {
    const model = new GuideModel(guide({
      protocolTiers: [
        {
          name: 'Beginner', dose: '50 mg', route: 'oral', sourceType: 'community',
        },
        {
          name: 'Moderate', dose: '100 mg', route: 'oral', sourceType: 'community',
        },
        {
          name: 'Aggressive', dose: '150 mg', route: 'oral', sourceType: 'community',
        },
      ],
      text: {
        dosingProtocol: JSON.stringify([
          {
            level: 'Iniciante', dose: '50 mg', route: 'Oral', frequency: '1x/dia',
          },
          {
            level: 'Subcutâneo', dose: '2–5 mg', route: 'SC', frequency: '1x/dia',
          },
        ]),
        dosingByObjective: JSON.stringify([
          {
            objective: 'Suporte metabólico',
            dose: '50 – 100 mg',
            frequency: '1x/dia via SC ou oral',
          },
        ]),
      },
    }));
    const shown = GuideModel.suggestedTiers(model.tiers(), model.objectives());
    const mixed = shown.find((tier) => tier.route === 'Oral ou subcutânea');
    expect(mixed?.doseText).toBe('50 – 100 mg');
    expect(GuideModel.injectable('Oral ou subcutânea')).toBe(false);
    expect(GuideModel.drawnVolume('Oral ou subcutânea', 50_000, 50, 2, 1)).toBeNull();
    const skin = shown.find((tier) => tier.route === 'Subcutânea');
    expect(skin?.dose?.min.mcg).toBe(2000);
    expect(skin?.dose?.max.mcg).toBe(5000);
    expect(shown.filter((tier) => tier.route === 'Oral').map((tier) => tier.dose?.max.mcg)).toEqual([
      50_000, 100_000, 150_000,
    ]);
    expect(GuideModel.syringeDoses(shown, '5-10 mg')).toEqual([2000, 5000]);
    expect(GuideModel.oralAmounts(shown)).toEqual(['50 mg', '100 mg', '150 mg', '50 – 100 mg']);
  });

  it('picks the diluent that puts the most marks on a 1 mL syringe', () => {
    const hundred = GuideModel.draw(100, 2, 2000);
    expect(hundred?.marks).toBe(4);
    expect(hundred?.ml).toBeCloseTo(0.04);
    expect(hundred?.mgPerMl).toBe(50);
    expect(hundred?.perVial).toBe(50);
    expect(GuideModel.easiestWaterMl(100, 2000)).toBe(3);
    expect(GuideModel.draw(100, 3, 2000)?.marks).toBe(6);
    expect(GuideModel.hardToRead(GuideModel.draw(100, 0.5, 2000)?.marks ?? 0)).toBe(true);
    expect(GuideModel.easiestWaterMl(5, 2000)).toBe(2.5);
    expect(GuideModel.waterReads(5, 2000).some((row) => row.waterMl === 3)).toBe(false);
    expect(GuideModel.doseStep(2)).toBe(0.2);
    expect(GuideModel.doseStep(2000)).toBe(200);
  });
});

it('005/FR-003 parses routes and matches the nearest cited phase in consistent units', () => {
  const model = new GuideModel(guide({
    text: {
      dosingByObjective: JSON.stringify([
        { objective: 'Phase A', dose: '100 mcg', frequency: 'IM' },
        { objective: 'Phase B', dose: '250 mcg', frequency: 'IV' },
        { objective: 'Phase C', dose: '500 mcg', frequency: 'oral' },
        { objective: 'Phase D', dose: '1 mg', frequency: '' },
      ]),
    },
  }));
  const tiers = GuideModel.suggestedTiers([], model.objectives());
  expect(tiers.map(({ route }) => route)).toEqual(['Intramuscular', 'Intravenosa', 'Oral', '']);
  expect(GuideModel.citedPhase(tiers, '300 mcg')).toBe(1);
  expect(GuideModel.citedPhase(tiers, '375 mcg')).toBe(1);
  expect(GuideModel.citedPhase(tiers, '2 mg')).toBe(3);
  expect(GuideModel.citedPhase([{ ...tiers[0]!, dose: null }, ...tiers], '80 mcg')).toBe(1);
});
