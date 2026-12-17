import type { PeptideGuideScalar, PeptideGuideText } from '@x-nurse/domain';
import type { CompoundRow } from '@x-nurse/seed/src/compound-snapshot.ts';
import type { ChemistryHit } from './chemistry.ts';
import {
  agreedFood,
  readFood,
  type ContraindicationKind,
  type FoodTiming,
  type SourceTrial,
} from './source-read.ts';

export type SourceHit = {
  pdb: string | null;
  mesh: string[];
  ghs: string[];
  atc: string | null;
  target: string | null;
  maxPhase: number | null;
  setid: string | null;
  storageMinC: number | null;
  storageMaxC: number | null;
  protectFromLight: boolean;
  shelfCount: number | null;
  shelfUnit: 'days' | 'months' | null;
  reconstitutionMl: number | null;
  concentrationMgPerMl: number | null;
  food: FoodTiming | null;
  contraindications: ContraindicationKind[];
  pdbId: string | null;
  trials: SourceTrial[];
  interactions: string[];
};

export type SourceCache = Record<string, SourceHit | null>;

export type StackMember = {
  slug: string;
  name: string;
  weekFrom: number | null;
  weekTo: number | null;
  span: string | null;
  doseMin: number | null;
  doseMax: number | null;
  unit: string | null;
  note: string | null;
};

export type StackRecord = {
  slug: string;
  name: string;
  members: StackMember[];
};

export type GuideOverlay = {
  scalars: Record<string, PeptideGuideScalar>;
  texts: Record<string, PeptideGuideText>;
  reconstitution: Record<string, PeptideGuideScalar>[] | null;
  syringe: Record<string, PeptideGuideScalar> | null;
  insight: Record<string, unknown>;
  trials: SourceTrial[];
  dropGaps: string[];
};

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

function pair(pt: string, en: string): PeptideGuideText {
  return { pt, en };
}

function integer(value: number | null, max: number): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max) {
    return null;
  }
  return value;
}

function amount(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function numberOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readMember(value: unknown): StackMember | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const slug = textOf(record.slug);
  const name = textOf(record.name);
  if (slug === null || name === null || !slugPattern.test(slug)) {
    return null;
  }
  return {
    slug,
    name,
    weekFrom: numberOf(record.weekFrom),
    weekTo: numberOf(record.weekTo),
    span: textOf(record.span),
    doseMin: numberOf(record.doseMin),
    doseMax: numberOf(record.doseMax),
    unit: textOf(record.unit),
    note: textOf(record.note),
  };
}

/** Stack membership only. The summary and the member note are not copied as public text. */
export function readStacks(payload: unknown): StackRecord[] {
  if (!Array.isArray(payload)) {
    return [];
  }
  return payload.flatMap((item) => {
    if (typeof item !== 'object' || item === null) {
      return [];
    }
    const record = item as Record<string, unknown>;
    const slug = textOf(record.slug);
    const name = textOf(record.name);
    if (slug === null || name === null || !Array.isArray(record.members)) {
      return [];
    }
    return [{
      slug,
      name,
      members: record.members.flatMap((member) => {
        const read = readMember(member);
        return read === null ? [] : [read];
      }),
    }];
  });
}

function preparation(
  row: CompoundRow,
  source: SourceHit | null | undefined,
): PeptideGuideText | null {
  const injectable = row.primaryRoute === 'IM' || row.primaryRoute === 'SubQ';
  if (!injectable) return null;
  const volume = source?.reconstitutionMl ?? null;
  const setid = source?.setid ?? null;
  const volumeText = volume !== null && setid !== null
    ? pair(
      `O rótulo DailyMed ${setid} descreve reconstituição com ${amount(volume)} mL.`,
      `DailyMed label ${setid} describes reconstitution with ${amount(volume)} mL.`,
    )
    : pair(
      'A via descrita é injetável. A fonte não descreve um único volume de reconstituição.',
      'The described route is injectable. The source does not describe one reconstitution volume.',
    );
  return volumeText;
}

function syringeDraw(
  row: CompoundRow,
  source: SourceHit | null | undefined,
  stacks: readonly StackRecord[],
): { record: Record<string, PeptideGuideScalar>; sentence: PeptideGuideText } | null {
  if (row.primaryRoute !== 'SubQ' || source === null || source === undefined) {
    return null;
  }
  const concentration = source.concentrationMgPerMl;
  if (concentration === null || concentration <= 0) {
    return null;
  }
  const doses = stacks.flatMap((stack) => stack.members.flatMap((member) => {
    if (member.slug !== row.slug || member.doseMin === null || member.doseMin !== member.doseMax) {
      return [];
    }
    if (member.unit === 'mg') {
      return [member.doseMin];
    }
    if (member.unit === 'mcg') {
      return [member.doseMin / 1000];
    }
    return [];
  }));
  const unique = [...new Set(doses)];
  if (unique.length !== 1) {
    return null;
  }
  const milligrams = unique[0] ?? 0;
  const ml = milligrams / concentration;
  const units = ml * 100;
  if (!Number.isFinite(ml) || ml <= 0 || units <= 0 || units > 100) {
    return null;
  }
  return {
    record: {
      concentration: `${amount(concentration)} mg/mL`,
      ml: amount(ml),
      units: amount(units),
      targetMcg: amount(milligrams * 1000),
      targetUnit: 'mcg',
    },
    sentence: pair(
      'O traço da seringa é a quantidade única do stack dividida pela concentração do rótulo. Não é uma dose para a pessoa.',
      'The syringe mark is the stack\'s single amount divided by the label concentration. It is not a dose for the person.',
    ),
  };
}

function stackOptions(row: CompoundRow, stacks: readonly StackRecord[]): Record<string, unknown>[] {
  const options = stacks.flatMap((stack) => stack.members.flatMap((member) => {
    if (member.slug !== row.slug) {
      return [];
    }
    const label = stack.name.length <= 80 ? stack.name : stack.slug;
    if (label.length > 80 || label.trim() === '') {
      return [];
    }
    const weekFrom = member.span === 'week' ? integer(member.weekFrom, 520) : null;
    const weekTo = member.span === 'week' ? integer(member.weekTo, 520) : null;
    const weeksOk = weekFrom !== null && weekTo !== null && weekTo >= weekFrom;
    const dose = member.doseMin !== null && member.doseMax !== null && member.unit !== null
      ? `${amount(member.doseMin)}–${amount(member.doseMax)} ${member.unit}`
      : '';
    if (!weeksOk && (dose === '' || dose.length > 60)) {
      return [];
    }
    return [{
      label,
      ...(weeksOk ? { weeksMin: weekFrom, weeksMax: weekTo } : {}),
      ...(dose !== '' && dose.length <= 60 ? { dose } : {}),
    }];
  }));
  return options
    .sort((left, right) => String(left.label).localeCompare(String(right.label)))
    .slice(0, 12);
}

function synergyOf(
  row: CompoundRow,
  stacks: readonly StackRecord[],
  catalog: ReadonlySet<string>,
): Record<string, unknown>[] {
  const seen = new Set<string>();
  const items = stacks.flatMap((stack) => {
    const included = stack.members.some((member) => member.slug === row.slug);
    if (!included) {
      return [];
    }
    return stack.members.flatMap((member) => {
      const usable = member.slug !== row.slug
        && !seen.has(member.slug)
        && catalog.has(member.slug)
        && slugPattern.test(member.slug)
        && member.name.trim() !== ''
        && member.name.length <= 120;
      if (!usable) {
        return [];
      }
      seen.add(member.slug);
      return [{ partnerSlug: member.slug, partnerName: member.name, kind: 'caution' }];
    });
  });
  return items
    .sort((left, right) => String(left.partnerSlug).localeCompare(String(right.partnerSlug)))
    .slice(0, 30);
}

function agreedTiming(
  row: CompoundRow,
  source: SourceHit | null | undefined,
  stacks: readonly StackRecord[],
): FoodTiming | null {
  const stackFood = stacks.flatMap((stack) => stack.members.flatMap((member) => {
    if (member.slug !== row.slug || member.note === null) {
      return [];
    }
    const food = readFood(member.note);
    return food === null ? [] : [food];
  }));
  return agreedFood([source?.food ?? null, ...stackFood]);
}

function listText(items: string[], english: string[]): PeptideGuideText | null {
  if (items.length === 0) {
    return null;
  }
  return pair(JSON.stringify(items), JSON.stringify(english));
}

/**
 * Sentences and figures for one compound. A missing source leaves the network fields empty.
 * Passing no source cache (`undefined`) does not claim that a lookup happened.
 */
export function guideOverlay(
  row: CompoundRow,
  chemistry: ChemistryHit | null,
  source: SourceHit | null | undefined,
  stacks: readonly StackRecord[],
  catalog: ReadonlySet<string>,
): GuideOverlay {
  const texts: Record<string, PeptideGuideText> = {};
  const prep = preparation(row, source);
  const draw = syringeDraw(row, source, stacks);
  const joined = (left: string | null | undefined, right: string | null | undefined): string => (
    [left, right].filter((part): part is string => typeof part === 'string' && part !== '').join(' ')
  );
  if (prep !== null || draw !== null) {
    texts.reconstitutionSteps = pair(
      joined(prep?.pt, draw?.sentence.pt),
      joined(prep?.en, draw?.sentence.en),
    );
  }
  const food = agreedTiming(row, source, stacks);
  const membership = stacks.filter((stack) => (
    stack.members.some((member) => member.slug === row.slug)
  ));
  if (membership.length > 0) {
    const line = membership.map((stack) => `${stack.name} (${stack.slug})`).join('; ');
    texts.stacks = pair(line, line);
  }
  const scalars: Record<string, PeptideGuideScalar> = {};
  const refs = [
    ...(chemistry ? [`PubChem CID ${chemistry.cid}`] : []),
    ...(source?.atc ? [`ATC ${source.atc}`] : []),
    ...(source?.setid ? [`DailyMed ${source.setid}`] : []),
  ];
  if (refs.length > 0) {
    scalars.references = refs.join('. ');
  }
  if (source?.pdb) {
    scalars.moleculeStructure = source.pdb;
    scalars.moleculeFormat = 'PDB';
    scalars.moleculeStatus = 'calculated';
    scalars.moleculeSource = `PubChem CID ${chemistry?.cid ?? ''}`.trim();
  }
  if (source?.pdbId) {
    scalars.pdbId = source.pdbId;
  }
  if (source?.storageMinC !== null && source?.storageMaxC !== null && source) {
    scalars.storageTemperature = `${amount(source.storageMinC)}–${amount(source.storageMaxC)} °C`;
  }
  if (source?.shelfCount !== null && source?.shelfUnit && source) {
    const unit = source.shelfUnit === 'days' ? 'dias' : 'meses';
    scalars.shelfLife = `${source.shelfCount} ${unit}`;
  }
  if (source?.setid) {
    scalars.regulatoryStatus = 'Rótulo humano no DailyMed';
    const storageBits: string[] = [];
    const storageBitsEn: string[] = [];
    if (source.storageMinC !== null && source.storageMaxC !== null) {
      storageBits.push('A temperatura descrita é a do rótulo DailyMed.');
      storageBitsEn.push('The described temperature is the one on the DailyMed label.');
    }
    if (source.protectFromLight) {
      storageBits.push('O rótulo descreve proteção da luz.');
      storageBitsEn.push('The label describes protection from light.');
    }
    if (storageBits.length > 0) {
      texts.storageInstructions = pair(storageBits.join(' '), storageBitsEn.join(' '));
    }
  }
  const classification = {
    ...(source && source.mesh.length > 0 ? { mesh: source.mesh } : {}),
    ...(source && source.ghs.length > 0 ? { ghs: source.ghs } : {}),
    ...(source?.atc ? { atc: source.atc } : {}),
    ...(source && source.maxPhase !== null ? { maxPhase: source.maxPhase } : {}),
    ...(source?.target ? { target: source.target } : {}),
    ...(food ? { food } : {}),
    ...(source && source.contraindications.length > 0
      ? { contraindications: source.contraindications } : {}),
  };
  const interactions = listText(
    (source?.interactions ?? []).map((name) => `${name} (Wikidata)`),
    (source?.interactions ?? []).map((name) => `${name} (Wikidata)`),
  );
  if (interactions) {
    texts.drugInteractions = interactions;
  }
  const plateau = integer(row.maxEfficacyWeeks, 520);
  const cycles = stackOptions(row, stacks);
  const synergy = synergyOf(row, stacks, catalog);
  const volume = source?.reconstitutionMl ?? null;
  const injectable = row.primaryRoute === 'IM' || row.primaryRoute === 'SubQ';
  const table = source?.setid && volume !== null && volume > 0 && injectable
    ? [{ ml: amount(volume) }]
    : null;
  const dropGaps = [
    ...(draw ? ['syringe'] : []),
    ...(table ? ['reconstitution'] : []),
    ...(source && source.trials.length > 0 ? ['insights.trials'] : []),
  ];
  return {
    scalars,
    texts,
    reconstitution: table,
    syringe: draw?.record ?? null,
    insight: {
      ...(plateau !== null ? { cycle: { plateauWeek: plateau } } : {}),
      ...(cycles.length > 0 ? { cycles } : {}),
      ...(synergy.length > 0 ? { synergy } : {}),
      ...(Object.keys(classification).length > 0 ? { classification } : {}),
    },
    trials: source?.trials ?? [],
    dropGaps,
  };
}
