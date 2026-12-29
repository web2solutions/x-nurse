type Translate = (pt: string, en: string) => string;

const routes: Record<string, [string, string]> = {
  subq: ['Subcutânea', 'Subcutaneous'],
  subcutaneous: ['Subcutânea', 'Subcutaneous'],
  subcutanea: ['Subcutânea', 'Subcutaneous'],
  oral: ['Oral', 'Oral'],
  intramuscular: ['Intramuscular', 'Intramuscular'],
  im: ['Intramuscular', 'Intramuscular'],
  intravenous: ['Intravenosa', 'Intravenous'],
  iv: ['Intravenosa', 'Intravenous'],
  topical: ['Tópica', 'Topical'],
  nasal: ['Nasal', 'Nasal'],
};

function folded(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLocaleLowerCase('pt-BR');
}

/** Portuguese label of a stored route. An unknown route stays as stored. */
export function routeLabel(value: string | null | undefined, t: Translate): string {
  if (!value || value.trim() === '') return t('Sem via', 'No route');
  const pair = routes[folded(value)];
  return pair ? t(pair[0], pair[1]) : value;
}

const listGaps: Record<string, [string, string]> = {
  primaryRoute: ['Sem via', 'No route'],
  halfLife: ['Sem meia-vida', 'No half-life'],
  vialSize: ['Sem frasco', 'No vial'],
  cycle: ['Sem ciclo', 'No cycle'],
  glycemicIndex: ['Sem índice', 'No index'],
  serving: ['Sem porção', 'No serving'],
  calories: ['Sem calorias', 'No calories'],
  protein: ['Sem proteína', 'No protein'],
  carbohydrate: ['Sem carboidrato', 'No carbohydrate'],
  fat: ['Sem gordura', 'No fat'],
  fiber: ['Sem fibra', 'No fiber'],
  frequency: ['Sem frequência', 'No frequency'],
  class: ['Sem classe', 'No class'],
};

const frequencies: Record<string, [string, string]> = {
  'twice-daily': ['2 vezes ao dia', 'Twice a day'],
  'once-daily': ['1 vez ao dia', 'Once a day'],
  'three-times-daily': ['3 vezes ao dia', 'Three times a day'],
  weekly: ['1 vez por semana', 'Once a week'],
  'twice-weekly': ['2 vezes por semana', 'Twice a week'],
  'three-times-weekly': ['3 vezes por semana', 'Three times a week'],
  'as-needed': ['se precisar', 'As needed'],
};

/** Short list mark of a missing fact. The open row keeps the full sentence. */
export function listGap(fact: string, t: Translate): string {
  const pair = listGaps[fact];
  return pair ? t(pair[0], pair[1]) : t('Sem este dado', 'This fact is missing');
}

/** Portuguese label of a stored frequency. An unknown frequency stays as stored. */
export function frequencyLabel(value: string | null | undefined, t: Translate): string {
  if (!value || value.trim() === '') return t('Sem frequência', 'No frequency');
  const pair = frequencies[folded(value)];
  return pair ? t(pair[0], pair[1]) : value;
}

/** A stored number with its unit. Zero stays zero. */
export function measure(value: number, unit: string): string {
  return `${value} ${unit}`;
}

/** Names the missing fact. The stored value is not invented. */
export function missingFact(fact: string, t: Translate): string {
  const names: Record<string, [string, string]> = {
    primaryRoute: ['Falta a via', 'The route is missing'],
    halfLife: ['Falta a meia-vida', 'The half-life is missing'],
    vialSize: ['Falta o frasco', 'The vial is missing'],
    sequence: ['Falta a sequência', 'The sequence is missing'],
    cycle: ['Falta o ciclo', 'The cycle is missing'],
    glycemicIndex: ['Falta o índice glicêmico', 'The glycemic index is missing'],
    serving: ['Falta a porção', 'The serving is missing'],
    servingSizeGrams: ['Falta a porção', 'The serving is missing'],
    reconstitution: ['Sem passos de reconstituição', 'No reconstitution steps'],
    formula: ['Falta a fórmula', 'The formula is missing'],
    calories: ['Faltam as calorias', 'Calories are missing'],
    protein: ['Falta a proteína', 'Protein is missing'],
    carbohydrate: ['Falta o carboidrato', 'Carbohydrate is missing'],
    fat: ['Falta a gordura', 'Fat is missing'],
    fiber: ['Falta a fibra', 'Fiber is missing'],
    class: ['Falta a classe', 'The class is missing'],
    frequency: ['Falta a frequência', 'The frequency is missing'],
    reconstitutedShelfDays: ['Falta a validade depois de misturado', 'The shelf life after mixing is missing'],
    name: ['Falta o nome', 'The name is missing'],
    'summary.pt': ['Falta o resumo em português', 'The Portuguese summary is missing'],
    'summary.en': ['Falta o resumo em inglês', 'The English summary is missing'],
    'description.pt': ['Falta a descrição em português', 'The Portuguese description is missing'],
    'description.en': ['Falta a descrição em inglês', 'The English description is missing'],
  };
  const pair = names[fact];
  return pair ? t(pair[0], pair[1]) : t('Falta este dado', 'This fact is missing');
}

export type FoodDatumState = 'confirmado' | 'importado' | 'em conflito' | 'sem dado' | 'não confirmado';

/** State of one stored food fact. A conflict is a working value that differs from the import. */
export function foodDatumState(
  field: string,
  working: number | null | undefined,
  snapshot: number | null | undefined,
  confirmed: readonly string[],
): FoodDatumState {
  if (working === null || working === undefined) return 'sem dado';
  if (snapshot !== null && snapshot !== undefined && snapshot !== working) return 'em conflito';
  if (confirmed.includes(field)) return 'confirmado';
  if (snapshot !== null && snapshot !== undefined) return 'importado';
  return 'não confirmado';
}

export function foodDatumLabel(state: FoodDatumState, t: Translate): string {
  if (state === 'confirmado') return t('confirmado', 'confirmed');
  if (state === 'importado') return t('importado', 'imported');
  if (state === 'em conflito') return t('em conflito', 'in conflict');
  if (state === 'sem dado') return t('sem dado', 'no data');
  return t('não confirmado', 'not confirmed');
}

export function foodDatumTone(state: FoodDatumState): 'success' | 'warning' | 'secondary' {
  if (state === 'confirmado') return 'success';
  if (state === 'importado') return 'secondary';
  return 'warning';
}

/** Provenance issue title. A route conflict names the two stored routes. */
export function issueTitle(
  kind: 'gap' | 'conflict',
  field: string,
  fieldLabel: string,
  name: string,
  t: Translate,
): string {
  if (kind === 'gap') {
    return `${missingFact(field, t)} · ${name}`;
  }
  if (field === 'primaryRoute') {
    return t(`Duas vias gravadas · ${name}`, `Two stored routes · ${name}`);
  }
  return t(`Dois valores gravados em ${fieldLabel} · ${name}`, `Two stored values for ${fieldLabel} · ${name}`);
}
