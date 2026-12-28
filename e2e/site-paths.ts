const SEGMENTS: Record<string, string> = {
  peptideos: 'peptides',
  insumos: 'harm-control',
  esteroides: 'steroids',
  suplementos: 'supplements',
  'controle-de-danos': 'harm-control',
  alimentos: 'foods',
  exercicios: 'exercises',
  programas: 'programs',
  calculadoras: 'calculators',
  guia: 'guide',
  glossario: 'glossary',
  noticias: 'news',
  busca: 'search',
  sobre: 'about',
  termos: 'terms',
  privacidade: 'privacy',
  stacks: 'stacks',
  'em-breve': 'coming-soon',
  reconstituicao: 'reconstitution',
  comparar: 'compare',
  protocolo: 'protocol',
  agenda: 'calendar',
  molecula: 'molecule',
  sarms: 'sarms',
};

function englishSegments(pathname: string): string {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length === 0) return '';
  return parts.map((part) => SEGMENTS[part] ?? part).join('/');
}

export function ptSite(siteBase: string, legacyPath: string): string {
  const clean = legacyPath.startsWith('/') ? legacyPath : `/${legacyPath}`;
  const question = clean.indexOf('?');
  const pathOnly = question === -1 ? clean : clean.slice(0, question);
  const query = question === -1 ? '' : clean.slice(question);
  const english = englishSegments(pathOnly);
  if (!english) return `${siteBase}/pt${query}`;
  return `${siteBase}/pt/${english}${query}`;
}

export function ptPublicPath(legacyPath: string): string {
  return ptSite('', legacyPath);
}
