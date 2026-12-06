/**
 * Sample data for the layout proof of concept only.
 * Values are illustrative and written for the POC;
 * the real catalog comes from the x-synth import (spec 006).
 */

export type Grade = 'A' | 'B' | 'C' | 'D';
export type ProductType = 'peptide' | 'supplement';

export interface Category { slug: string; name: string; count: number }

export interface Product {
  slug: string;
  name: string;
  type: ProductType;
  category: string;
  synonyms: string[];
  peptideClass: string;
  evidenceGrade: Grade;
  safetyGrade: Grade;
  regulatoryStatus: string;
  halfLife: string;
  vialSize: string;
  commonDose: string;
  frequency: string;
  route: string;
  storage: string;
  reconstitutedShelfLife: string;
  formula: string;
  molarMass: string;
  summary: string;
  mechanism: string;
  status: 'published' | 'draft' | 'archived';
  updatedAt: string;
}

export const categories: Category[] = [
  { slug: 'recuperacao', name: 'Recuperação e tecidos', count: 18 },
  { slug: 'metabolico', name: 'Metabólico e GLP-1', count: 14 },
  { slug: 'gh', name: 'Eixo do GH', count: 21 },
  { slug: 'pele', name: 'Pele e cabelo', count: 9 },
  { slug: 'cognicao', name: 'Cognição', count: 12 },
  { slug: 'sono', name: 'Sono', count: 6 },
  { slug: 'performance', name: 'Performance', count: 15 },
  { slug: 'saude-geral', name: 'Saúde geral', count: 22 },
];

const base = { status: 'published' as const, updatedAt: '2026-12-04' };

export const products: Product[] = [
  {
    ...base,
    slug: 'bpc-157',
    name: 'BPC-157',
    type: 'peptide',
    category: 'recuperacao',
    synonyms: ['Body Protection Compound 157', 'PL 14736'],
    peptideClass: 'Peptídeo sintético',
    evidenceGrade: 'C',
    safetyGrade: 'B',
    regulatoryStatus: 'Não aprovado pela FDA',
    halfLife: '≈ 15 min (ratos, IV)',
    vialSize: '10 mg',
    commonDose: '250–500 mcg',
    frequency: 'Diária',
    route: 'Subcutânea',
    storage: 'Refrigerar 2–8 °C',
    reconstitutedShelfLife: '28 dias',
    formula: 'C62H98N16O22',
    molarMass: '1419,5 g/mol',
    summary: 'Pentadecapeptídeo estudado principalmente em modelos animais de reparo de tendão, músculo e mucosa gástrica.',
    mechanism: 'Os estudos descrevem efeito sobre angiogênese e sinalização de fatores de crescimento; os dados em humanos ainda são limitados.',
  },
  {
    ...base,
    slug: 'tb-500',
    name: 'TB-500',
    type: 'peptide',
    category: 'recuperacao',
    synonyms: ['Fragmento de timosina β4'],
    peptideClass: 'Fragmento peptídico',
    evidenceGrade: 'C',
    safetyGrade: 'B',
    regulatoryStatus: 'Não aprovado pela FDA',
    halfLife: 'Não estabelecida em humanos',
    vialSize: '5 mg',
    commonDose: '2–2,5 mg',
    frequency: '2× por semana',
    route: 'Subcutânea',
    storage: 'Refrigerar 2–8 °C',
    reconstitutedShelfLife: '28 dias',
    formula: 'C38H68N10O14',
    molarMass: '889,0 g/mol',
    summary: 'Fragmento sintético associado à migração celular e ao reparo tecidual em estudos pré-clínicos.',
    mechanism: 'Liga-se à actina e influencia a motilidade celular, segundo estudos in vitro e em animais.',
  },
  {
    ...base,
    slug: 'semaglutida',
    name: 'Semaglutida',
    type: 'peptide',
    category: 'metabolico',
    synonyms: ['Semaglutide'],
    peptideClass: 'Agonista do receptor de GLP-1',
    evidenceGrade: 'A',
    safetyGrade: 'B',
    regulatoryStatus: 'Aprovado (indicações específicas)',
    halfLife: '≈ 7 dias',
    vialSize: '5 mg',
    commonDose: '0,25–2,4 mg',
    frequency: 'Semanal',
    route: 'Subcutânea',
    storage: 'Refrigerar 2–8 °C',
    reconstitutedShelfLife: '28 dias',
    formula: 'C187H291N45O59',
    molarMass: '4113,6 g/mol',
    summary: 'Análogo de GLP-1 com grandes ensaios clínicos em diabetes tipo 2 e obesidade.',
    mechanism: 'Ativa o receptor de GLP-1, aumenta a secreção de insulina dependente de glicose e reduz o esvaziamento gástrico.',
  },
  {
    ...base,
    slug: 'tirzepatida',
    name: 'Tirzepatida',
    type: 'peptide',
    category: 'metabolico',
    synonyms: ['Tirzepatide'],
    peptideClass: 'Agonista duplo GIP/GLP-1',
    evidenceGrade: 'A',
    safetyGrade: 'B',
    regulatoryStatus: 'Aprovado (indicações específicas)',
    halfLife: '≈ 5 dias',
    vialSize: '10 mg',
    commonDose: '2,5–15 mg',
    frequency: 'Semanal',
    route: 'Subcutânea',
    storage: 'Refrigerar 2–8 °C',
    reconstitutedShelfLife: '28 dias',
    formula: 'C225H348N48O68',
    molarMass: '4813,5 g/mol',
    summary: 'Agonista de dois receptores de incretinas, estudado em diabetes tipo 2 e obesidade.',
    mechanism: 'Ativa os receptores de GIP e GLP-1, com efeito sobre insulina, glucagon e saciedade.',
  },
  {
    ...base,
    slug: 'ipamorelina',
    name: 'Ipamorelina',
    type: 'peptide',
    category: 'gh',
    synonyms: ['Ipamorelin', 'NNC 26-0161'],
    peptideClass: 'Secretagogo do GH',
    evidenceGrade: 'C',
    safetyGrade: 'B',
    regulatoryStatus: 'Não aprovado pela FDA',
    halfLife: '≈ 2 h',
    vialSize: '5 mg',
    commonDose: '100–300 mcg',
    frequency: '1–3× ao dia',
    route: 'Subcutânea',
    storage: 'Refrigerar 2–8 °C',
    reconstitutedShelfLife: '30 dias',
    formula: 'C38H49N9O5',
    molarMass: '711,9 g/mol',
    summary: 'Pentapeptídeo seletivo para o receptor de grelina, com estímulo de pulso de GH.',
    mechanism: 'Agonista do receptor GHS-R1a; estimula a liberação de GH pela hipófise.',
  },
  {
    ...base,
    slug: 'ghk-cu',
    name: 'GHK-Cu',
    type: 'peptide',
    category: 'pele',
    synonyms: ['Peptídeo de cobre'],
    peptideClass: 'Tripeptídeo com cobre',
    evidenceGrade: 'B',
    safetyGrade: 'A',
    regulatoryStatus: 'Uso cosmético',
    halfLife: 'Curta (minutos)',
    vialSize: '50 mg',
    commonDose: '1–2 mg',
    frequency: 'Diária',
    route: 'Subcutânea ou tópica',
    storage: 'Refrigerar 2–8 °C',
    reconstitutedShelfLife: '30 dias',
    formula: 'C14H22CuN6O4',
    molarMass: '401,9 g/mol',
    summary: 'Complexo de cobre presente no plasma humano, usado em cosméticos e estudado em cicatrização.',
    mechanism: 'Modula a síntese de colágeno e a remodelação da matriz extracelular.',
  },
  {
    ...base,
    slug: 'retatrutida',
    name: 'Retatrutida',
    type: 'peptide',
    category: 'metabolico',
    synonyms: ['Retatrutide', 'LY3437943'],
    peptideClass: 'Agonista triplo',
    evidenceGrade: 'B',
    safetyGrade: 'C',
    regulatoryStatus: 'Em estudo clínico',
    halfLife: '≈ 6 dias',
    vialSize: '10 mg',
    commonDose: '1–12 mg',
    frequency: 'Semanal',
    route: 'Subcutânea',
    storage: 'Refrigerar 2–8 °C',
    reconstitutedShelfLife: '28 dias',
    formula: '—',
    molarMass: '≈ 4731 g/mol',
    summary: 'Agonista de GIP, GLP-1 e glucagon em fase clínica para obesidade.',
    mechanism: 'Ativa três receptores ligados a apetite, gasto energético e metabolismo de glicose.',
    status: 'draft',
  },
  {
    ...base,
    slug: 'creatina',
    name: 'Creatina monoidratada',
    type: 'supplement',
    category: 'performance',
    synonyms: ['Creatine monohydrate'],
    peptideClass: 'Composto nitrogenado',
    evidenceGrade: 'A',
    safetyGrade: 'A',
    regulatoryStatus: 'Suplemento alimentar',
    halfLife: '≈ 3 h (plasma)',
    vialSize: '300 g',
    commonDose: '3–5 g',
    frequency: 'Diária',
    route: 'Oral',
    storage: 'Local seco, temperatura ambiente',
    reconstitutedShelfLife: '—',
    formula: 'C4H9N3O2·H2O',
    molarMass: '149,1 g/mol',
    summary: 'Um dos suplementos mais estudados para força e potência.',
    mechanism: 'Aumenta a reserva de fosfocreatina muscular e a ressíntese de ATP.',
  },
  {
    ...base,
    slug: 'magnesio',
    name: 'Magnésio (glicinato)',
    type: 'supplement',
    category: 'sono',
    synonyms: ['Magnesium glycinate'],
    peptideClass: 'Mineral quelado',
    evidenceGrade: 'B',
    safetyGrade: 'A',
    regulatoryStatus: 'Suplemento alimentar',
    halfLife: '—',
    vialSize: '120 cápsulas',
    commonDose: '200–400 mg',
    frequency: 'Diária',
    route: 'Oral',
    storage: 'Local seco, temperatura ambiente',
    reconstitutedShelfLife: '—',
    formula: 'C4H8MgN2O4',
    molarMass: '172,4 g/mol',
    summary: 'Forma quelada de magnésio com boa tolerância gastrointestinal.',
    mechanism: 'Cofator em mais de 300 reações enzimáticas, incluindo função neuromuscular.',
  },
  {
    ...base,
    slug: 'vitamina-d3',
    name: 'Vitamina D3',
    type: 'supplement',
    category: 'saude-geral',
    synonyms: ['Colecalciferol'],
    peptideClass: 'Vitamina lipossolúvel',
    evidenceGrade: 'A',
    safetyGrade: 'A',
    regulatoryStatus: 'Suplemento alimentar',
    halfLife: '≈ 15 dias (25-OH-D)',
    vialSize: '60 cápsulas',
    commonDose: '1000–4000 UI',
    frequency: 'Diária',
    route: 'Oral',
    storage: 'Local seco, ao abrigo da luz',
    reconstitutedShelfLife: '—',
    formula: 'C27H44O',
    molarMass: '384,6 g/mol',
    summary: 'Vitamina ligada ao metabolismo do cálcio e à saúde óssea.',
    mechanism: 'Convertida em calcitriol, regula a absorção intestinal de cálcio e fósforo.',
  },
];

export const findProduct = (slug: string): Product | undefined => (
  products.find((p) => p.slug === slug)
);
export const categoryName = (slug: string): string => (
  categories.find((c) => c.slug === slug)?.name ?? slug
);

/** Reconstitution rows: concentration and syringe units (U-100) for a given dose. */
export const reconstitutionRows = [
  { vialMg: 5, waterMl: 1, doseMcg: 250 },
  { vialMg: 5, waterMl: 2, doseMcg: 250 },
  { vialMg: 10, waterMl: 2, doseMcg: 500 },
  { vialMg: 10, waterMl: 3, doseMcg: 500 },
].map((r) => {
  const mgPerMl = r.vialMg / r.waterMl;
  return { ...r, mgPerMl, units: Math.round((r.doseMcg / 1000 / mgPerMl) * 100) };
});

export interface DoseItem { id: string; time: string; product: string; dose: string; route: string; site: string; member: string; status: 'pending' | 'done' | 'skipped' | 'late' }

export const todayDoses: DoseItem[] = [
  {
    id: 'd1', time: '07:30', product: 'BPC-157', dose: '250 mcg · 5 UI', route: 'Subcutânea', site: 'Abdômen E', member: 'Ana', status: 'done',
  },
  {
    id: 'd2', time: '08:00', product: 'Creatina monoidratada', dose: '5 g', route: 'Oral', site: '—', member: 'Ana', status: 'done',
  },
  {
    id: 'd3', time: '12:00', product: 'Ipamorelina', dose: '200 mcg · 4 UI', route: 'Subcutânea', site: 'Abdômen D', member: 'Ana', status: 'late',
  },
  {
    id: 'd4', time: '21:30', product: 'Ipamorelina', dose: '200 mcg · 4 UI', route: 'Subcutânea', site: 'Coxa E', member: 'Ana', status: 'pending',
  },
  {
    id: 'd5', time: '22:00', product: 'Magnésio (glicinato)', dose: '300 mg', route: 'Oral', site: '—', member: 'Bruno', status: 'pending',
  },
];

export interface WeekDay { day: string; date: string; doses: { time: string; product: string; dose: string; status: DoseItem['status'] }[] }

export const week: WeekDay[] = [
  {
    day: 'Seg',
    date: '07/12',
    doses: [{
      time: '07:30', product: 'BPC-157', dose: '250 mcg', status: 'pending',
    }, {
      time: '21:30', product: 'Ipamorelina', dose: '200 mcg', status: 'pending',
    }],
  },
  {
    day: 'Ter',
    date: '08/12',
    doses: [{
      time: '07:30', product: 'BPC-157', dose: '250 mcg', status: 'pending',
    }, {
      time: '09:00', product: 'Semaglutida', dose: '0,5 mg', status: 'pending',
    }],
  },
  {
    day: 'Qua',
    date: '09/12',
    doses: [{
      time: '07:30', product: 'BPC-157', dose: '250 mcg', status: 'pending',
    }],
  },
  {
    day: 'Qui',
    date: '10/12',
    doses: [{
      time: '07:30', product: 'BPC-157', dose: '250 mcg', status: 'pending',
    }, {
      time: '21:30', product: 'Ipamorelina', dose: '200 mcg', status: 'pending',
    }],
  },
  {
    day: 'Sex',
    date: '11/12',
    doses: [{
      time: '07:30', product: 'BPC-157', dose: '250 mcg', status: 'pending',
    }],
  },
  { day: 'Sáb', date: '12/12', doses: [] },
  {
    day: 'Dom',
    date: '13/12',
    doses: [{
      time: '07:30', product: 'BPC-157', dose: '250 mcg', status: 'pending',
    }],
  },
];

export interface InventoryItem { id: string; product: string; slug: string; lot: string; state: 'sealed' | 'reconstituted' | 'empty'; remainingPct: number; remaining: string; concentration: string; expires: string; daysLeft: number; location: string }

export const inventory: InventoryItem[] = [
  {
    id: 'i1', product: 'BPC-157', slug: 'bpc-157', lot: 'L-2311', state: 'reconstituted', remainingPct: 62, remaining: '6,2 mg', concentration: '5 mg/ml', expires: '21/12/2026', daysLeft: 15, location: 'Geladeira',
  },
  {
    id: 'i2', product: 'Ipamorelina', slug: 'ipamorelina', lot: 'IP-88', state: 'reconstituted', remainingPct: 18, remaining: '0,9 mg', concentration: '2,5 mg/ml', expires: '10/12/2026', daysLeft: 4, location: 'Geladeira',
  },
  {
    id: 'i3', product: 'Semaglutida', slug: 'semaglutida', lot: 'SG-104', state: 'sealed', remainingPct: 100, remaining: '5 mg', concentration: '—', expires: '30/06/2027', daysLeft: 206, location: 'Geladeira',
  },
  {
    id: 'i4', product: 'BPC-157', slug: 'bpc-157', lot: 'L-2312', state: 'sealed', remainingPct: 100, remaining: '10 mg', concentration: '—', expires: '15/03/2027', daysLeft: 99, location: 'Geladeira',
  },
  {
    id: 'i5', product: 'Creatina monoidratada', slug: 'creatina', lot: 'CR-01', state: 'sealed', remainingPct: 41, remaining: '123 g', concentration: '—', expires: '01/08/2027', daysLeft: 238, location: 'Armário',
  },
];

export interface Account { id: string; name: string; email: string; group: string; members: number; status: 'active' | 'pending' | 'deletion' | 'locked'; created: string; lastSeen: string; affiliate: boolean }

export const accounts: Account[] = [
  {
    id: 'a1', name: 'Ana Ribeiro', email: 'ana.r••••@gmail.com', group: 'Casa Ribeiro', members: 2, status: 'active', created: '12/09/2026', lastSeen: 'há 5 min', affiliate: true,
  },
  {
    id: 'a2', name: 'Bruno Costa', email: 'bruno.c••••@outlook.com', group: 'Casa Ribeiro', members: 2, status: 'active', created: '14/09/2026', lastSeen: 'há 2 h', affiliate: false,
  },
  {
    id: 'a3', name: 'Carla Mendes', email: 'carla••••@proton.me', group: 'Carla', members: 1, status: 'pending', created: '04/12/2026', lastSeen: '—', affiliate: false,
  },
  {
    id: 'a4', name: 'Diego Alves', email: 'diego.a••••@gmail.com', group: 'Time Alves', members: 4, status: 'deletion', created: '02/07/2026', lastSeen: 'há 9 dias', affiliate: false,
  },
  {
    id: 'a5', name: 'Elisa Prado', email: 'elisa••••@icloud.com', group: 'Elisa', members: 1, status: 'locked', created: '22/10/2026', lastSeen: 'há 1 dia', affiliate: true,
  },
  {
    id: 'a6', name: 'Fábio Lima', email: 'fabio.l••••@gmail.com', group: 'Família Lima', members: 3, status: 'active', created: '30/11/2026', lastSeen: 'há 12 min', affiliate: false,
  },
];

export interface AuditEntry {
  id: string; at: string; operator: string; role: string;
  action: string; target: string; reason?: string;
}

export const audit: AuditEntry[] = [
  {
    id: 'e1', at: '06/12 14:02', operator: 'Marta S.', role: 'Suporte', action: 'Revelou campo de saúde', target: 'Ana Ribeiro · peso', reason: 'Chamado #1182',
  },
  {
    id: 'e2', at: '06/12 13:40', operator: 'João P.', role: 'Editor de catálogo', action: 'Publicou produto', target: 'GHK-Cu',
  },
  {
    id: 'e3', at: '06/12 11:15', operator: 'Marta S.', role: 'Suporte', action: 'Reenviou e-mail de verificação', target: 'Carla Mendes',
  },
  {
    id: 'e4', at: '05/12 18:22', operator: 'Super admin', role: 'Super admin', action: 'Agendou exclusão de conta', target: 'Diego Alves', reason: 'Pedido do titular',
  },
  {
    id: 'e5', at: '05/12 09:03', operator: 'Rita F.', role: 'Financeiro de afiliados', action: 'Aprovou pagamento', target: 'Elisa Prado · US$ 84,00',
  },
];
