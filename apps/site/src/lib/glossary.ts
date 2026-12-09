/** P4: plain-language glossary of the words used in the public guide pages. Written in-house. */
export type GlossaryTerm = {
  id: string; term: string; group: GlossaryGroup; text: string; see?: string[];
};

export type GlossaryGroup = 'Química' | 'Preparo' | 'Aplicação' | 'Farmacologia' | 'Evidência';

export const glossaryGroups: GlossaryGroup[] = ['Química', 'Farmacologia', 'Preparo', 'Aplicação', 'Evidência'];

export const glossary: GlossaryTerm[] = [
  {
    id: 'aminoacido', term: 'Aminoácido', group: 'Química', text: 'Unidade que forma peptídeos e proteínas. Cada um tem um código de três letras (Gly, Ala) e de uma letra (G, A).', see: ['residuo', 'sequencia'],
  },
  {
    id: 'residuo', term: 'Resíduo', group: 'Química', text: 'Cada aminoácido depois de ligado na cadeia. Um peptídeo de 9 resíduos tem 9 aminoácidos em sequência.', see: ['aminoacido'],
  },
  {
    id: 'peptideo', term: 'Peptídeo', group: 'Química', text: 'Cadeia curta de aminoácidos, em geral até cerca de 50 resíduos. Cadeias maiores costumam ser chamadas de proteínas.', see: ['residuo', 'ligacao-peptidica'],
  },
  {
    id: 'ligacao-peptidica', term: 'Ligação peptídica', group: 'Química', text: 'Ligação química que une um aminoácido ao seguinte na cadeia.',
  },
  {
    id: 'sequencia', term: 'Sequência', group: 'Química', text: 'A ordem dos aminoácidos na cadeia, lida do início (N-terminal) ao fim (C-terminal).', see: ['terminal'],
  },
  {
    id: 'terminal', term: 'N-terminal e C-terminal', group: 'Química', text: 'As duas pontas da cadeia. Modificações como amidação (-NH2) ou acetilação (Ac-) costumam aparecer nelas.',
  },
  {
    id: 'massa-molar', term: 'Massa molar', group: 'Química', text: 'Massa de um mol da substância, em g/mol (ou daltons). Ajuda a diferenciar moléculas parecidas.',
  },
  {
    id: 'cas', term: 'Número CAS', group: 'Química', text: 'Identificador único de uma substância química no registro do Chemical Abstracts Service.',
  },
  {
    id: 'liofilizado', term: 'Liofilizado', group: 'Preparo', text: 'Pó obtido por secagem a frio. É a forma em que muitos peptídeos são armazenados antes de misturar.', see: ['reconstituicao'],
  },
  {
    id: 'reconstituicao', term: 'Reconstituição', group: 'Preparo', text: 'Adicionar um diluente ao pó liofilizado para obter uma solução com concentração conhecida.', see: ['diluente', 'concentracao'],
  },
  {
    id: 'diluente', term: 'Diluente', group: 'Preparo', text: 'Líquido usado na reconstituição, como água bacteriostática ou água estéril. A ficha indica qual foi citado.',
  },
  {
    id: 'agua-bacteriostatica', term: 'Água bacteriostática', group: 'Preparo', text: 'Água estéril com um conservante (em geral álcool benzílico 0,9%) que limita o crescimento de bactérias em frascos de uso múltiplo.',
  },
  {
    id: 'concentracao', term: 'Concentração', group: 'Preparo', text: 'Quanto da substância há em cada mL da solução. Frasco de 5 mg com 2 mL de água dá 2,5 mg/mL.', see: ['reconstituicao'],
  },
  {
    id: 'unidade-seringa', term: 'Unidade (U) da seringa', group: 'Preparo', text: 'Marcação da seringa de insulina. Na escala U-100, 100 unidades equivalem a 1 mL; 10 unidades, a 0,1 mL.', see: ['u-100'],
  },
  {
    id: 'u-100', term: 'U-100', group: 'Preparo', text: 'Escala de seringa em que 1 mL tem 100 unidades. Existem escalas U-40 e U-200; a conta muda com a escala.',
  },
  {
    id: 'blend', term: 'Blend', group: 'Preparo', text: 'Frasco com mais de um componente. A massa total do frasco não diz quanto há de cada um sem a composição.',
  },
  {
    id: 'subcutanea', term: 'Via subcutânea', group: 'Aplicação', text: 'Aplicação na camada de gordura logo abaixo da pele, com agulha curta.', see: ['rodizio'],
  },
  {
    id: 'intramuscular', term: 'Via intramuscular', group: 'Aplicação', text: 'Aplicação dentro do músculo, com agulha mais longa.',
  },
  {
    id: 'rodizio', term: 'Rodízio de locais', group: 'Aplicação', text: 'Alternar o ponto de aplicação para evitar irritação e alterações no tecido.',
  },
  {
    id: 'assepsia', term: 'Assepsia', group: 'Aplicação', text: 'Conjunto de cuidados para não contaminar material e pele: higiene das mãos, álcool 70% e material de uso único.',
  },
  {
    id: 'meia-vida', term: 'Meia-vida', group: 'Farmacologia', text: 'Tempo para a quantidade no corpo cair pela metade. Depois de cerca de cinco meias-vidas, sobra pouco.', see: ['acumulo'],
  },
  {
    id: 'acumulo', term: 'Acúmulo', group: 'Farmacologia', text: 'Quando a próxima dose chega antes de a anterior sair, os níveis somam. Depende da meia-vida e do intervalo.', see: ['meia-vida', 'estado-estavel'],
  },
  {
    id: 'estado-estavel', term: 'Estado estável', group: 'Farmacologia', text: 'Ponto em que o nível sobe e desce no mesmo padrão a cada dose, sem continuar subindo.',
  },
  {
    id: 'agonista', term: 'Agonista', group: 'Farmacologia', text: 'Substância que se liga a um receptor e o ativa.', see: ['receptor'],
  },
  {
    id: 'receptor', term: 'Receptor', group: 'Farmacologia', text: 'Proteína na célula que reconhece uma molécula e dispara uma resposta.',
  },
  {
    id: 'secretagogo', term: 'Secretagogo', group: 'Farmacologia', text: 'Substância que estimula a liberação de outra, como os secretagogos de hormônio do crescimento.',
  },
  {
    id: 'titulacao', term: 'Titulação', group: 'Farmacologia', text: 'Subir a dose em degraus ao longo das semanas, como descrito em alguns protocolos.',
  },
  {
    id: 'ciclo', term: 'Ciclo', group: 'Farmacologia', text: 'Período de uso seguido de pausa, como "5 dias sim, 2 não" ou "8 semanas sim, 4 não".',
  },
  {
    id: 'grau-evidencia', term: 'Grau de evidência', group: 'Evidência', text: 'Nota de A a D que resume a força dos estudos publicados: A tem estudos em humanos consistentes; D, quase nenhum.', see: ['estudo-humano'],
  },
  {
    id: 'estudo-humano', term: 'Estudo em humanos', group: 'Evidência', text: 'Pesquisa feita em pessoas. Pesa mais do que estudos em animais ou in vitro.', see: ['in-vitro'],
  },
  {
    id: 'in-vitro', term: 'In vitro', group: 'Evidência', text: 'Estudo em células ou tecidos no laboratório, fora de um organismo vivo.',
  },
  {
    id: 'revisao', term: 'Revisão', group: 'Evidência', text: 'Artigo que reúne e analisa outros estudos. Uma revisão sistemática segue um método definido para isso.',
  },
  {
    id: 'relato-comunidade', term: 'Relato da comunidade', group: 'Evidência', text: 'Informação de uso relatado fora de estudos. As fichas marcam essas citações à parte.',
  },
  {
    id: 'doi', term: 'DOI', group: 'Evidência', text: 'Identificador permanente de um artigo científico. Leva à página oficial da publicação.',
  },
  {
    id: 'pmid', term: 'PMID', group: 'Evidência', text: 'Número do artigo na base PubMed, da Biblioteca Nacional de Medicina dos EUA.',
  },
];

const fold = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[-‐–]/gu, ' ').toLowerCase();

/** Terms whose name or text contains the search, ignoring accents; all for an empty search. */
export function searchGlossary(terms: GlossaryTerm[], query: string): GlossaryTerm[] {
  const needle = fold(query.trim());
  if (!needle) return terms;
  return terms.filter((t) => fold(`${t.term} ${t.text}`).includes(needle));
}
