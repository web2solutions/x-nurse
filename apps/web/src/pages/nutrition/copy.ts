import type { MealSlot } from '@x-nurse/contracts';
import { flowText } from '@x-nurse/i18n';
import { FormatLocale, formatDate } from '../../format';
import { say, spoken, spokenTree } from '../../say';

/**
 * Every fixed text of the nutrition follow-up (spec 014), in one place, so a change of
 * language touches one file. Source strings stay here; `spoken` and `say` pick the language
 * at read time (032/FR-003).
 */
export const mealNames: Record<MealSlot, string> = spoken({
  breakfast: 'Café da manhã',
  'morning-snack': 'Lanche da manhã',
  lunch: 'Almoço',
  'afternoon-snack': 'Lanche da tarde',
  dinner: 'Jantar',
  supper: 'Ceia',
});

/** What each screen says about its own values, once, and only what is true there (029/FR-006). */
export const notices = {
  get own() {
    return `${flowText(FormatLocale.current(), 'nutritionCalculationLabel')}. ${flowText(FormatLocale.current(), 'nutritionCalculationNotice')}`;
  },
  get record() { return say('As respostas são suas e não entram em nenhum cálculo. Não é orientação médica.'); },
  get foods() { return say('Valores do catálogo, ou do rótulo que você copiou. Não é orientação médica.'); },
  get diets() { return say('Textos informativos sobre cada dieta. Não é orientação médica.'); },
  get diet() { return say('Texto informativo. Os nutrientes das receitas são calculados dos alimentos do catálogo. Não é orientação médica.'); },
  get recipe() { return say('Os nutrientes da receita vêm dos alimentos do catálogo, e a meta do dia vem das suas medidas. Não é orientação médica.'); },
};

export const noMeal = 'Sem refeição';

export const macroNames = spoken({ protein: 'Proteína', carbohydrate: 'Carboidrato', fat: 'Gordura' });

export const unitNames: Record<string, string> = spoken({
  g: 'g', unit: 'porção', scoop: 'medida (scoop)', oz: 'onça (oz)', lb: 'libra (lb)',
});

export const weightSources = spoken({ training: 'Treinos', progress: 'Progresso' });

export const missingNames: Record<string, string> = spoken({
  biologicalSex: 'sexo biológico',
  dateOfBirth: 'data de nascimento',
  height: 'altura',
  weight: 'peso',
  age: 'idade de 9 anos ou mais',
});

/** What stopped a write, in words the member can act on. */
const refusalSources: Record<string, string> = {
  'day-invalid': 'Escolha um dia até hoje.',
  'invalid-quantity': 'Informe uma quantidade maior que zero.',
  'serving-missing': 'Este alimento só aceita gramas, onças ou libras.',
  'serving-default': 'Este alimento só aceita gramas, onças ou libras.',
  'food-retired': 'Este alimento saiu do catálogo.',
  'food-leftover': 'Este item não é um alimento do diário.',
  'nothing-to-copy': 'Não há nada para copiar nesse dia.',
  'portion-invalid': 'Informe a porção do rótulo em gramas.',
  'nutrient-missing': 'Preencha calorias, proteína, carboidrato e gordura.',
  'nutrient-invalid': 'Os valores do rótulo não podem ser negativos.',
  'macros-over-portion': 'Proteína, carboidrato e gordura somam mais que a porção. Confira o rótulo.',
  'barcode-invalid': 'Este código não confere. Veja os números embaixo das barras.',
  'barcode-taken': 'Este código já está em outro alimento seu.',
  'day-closed': 'O plano de um dia que passou não muda.',
  'meal-closed': 'Esta refeição já foi registrada. Desfaça o registro em Agora para mudar o plano.',
  'plan-changed': 'O plano mudou em outro lugar. Confira como ele está agora.',
  'nothing-planned': 'Não há plano para esta refeição.',
  'target-missing': 'Complete seus dados em Minha meta para ter uma meta.',
  factor: 'Use um fator maior que 0 e até 2,5.',
  adjustmentKcal: 'Use de −2.000 a 2.000 kcal, sem decimais.',
  proteinRatePerKg: 'Use uma proteína maior que 0 e até 10 g por kg.',
  fatShare: 'Use uma gordura de 0 a 100% da energia.',
  birthDay: 'Confira a data de nascimento.',
  heightCm: 'Use uma altura em centímetros, até 300.',
  weightKg: 'Use um peso em quilos, até 700.',
  manualBodyFatPercent: 'Use um percentual de 0 a 100.',
};
export const refusals: Record<string, string> = spoken(refusalSources);

/** The barcode of an own food (021). */
export const barcodeCopy = spoken({
  aim: 'Aponte para o código de barras. A imagem não sai do seu aparelho.',
  noCamera: 'A câmera não está disponível. Digite os números embaixo das barras.',
  digits: 'Os números embaixo das barras.',
});

/** The meal photo (021, delivery 2). */
export const photoCopy: {
  notice: readonly string[];
  failures: Record<string, string>;
  hint: string;
  nothing: string;
  limits: string;
  allergens: string;
} = spokenTree({
  notice: [
    'A foto vai para um serviço externo que reconhece os alimentos.',
    'Só a imagem é enviada, sem local, data, nome, conta nem dado de saúde.',
    'Não guardamos a foto. Você revisa cada alimento antes de salvar.',
    'Você pode desligar quando quiser.',
  ],
  failures: {
    meal_reader_unavailable: 'A leitura de foto não está disponível agora. Use a busca para registrar a refeição.',
    daily_limit: 'Você usou as 10 fotos de hoje. Use a busca para registrar a refeição.',
    notice_required: 'Aceite o aviso para enviar a foto.',
    unreadable: 'Não foi possível ler esta foto. Tente outra ou use a busca.',
  },
  hint: 'Fotografe o prato inteiro, de cima e com boa luz.',
  nothing: 'Nenhum alimento reconhecido nesta foto. Tente outra ou use a busca.',
  limits: 'A foto não mostra todos os ingredientes e não serve para conferir alergênicos.',
  allergens: 'O catálogo não informa alergênicos: confira sempre o rótulo.',
});

export const labelDay = (savedAt: string) => (
  `${say('Rótulo salvo em')} ${formatDate(new Date(savedAt))}`
);

export const genericFailure = 'Não foi possível salvar. Verifique a conexão e tente de novo.';

/** Evolução. */
export const evolutionCopy = spokenTree({
  unlogged: 'sem registro',
  status: {
    inside: 'dentro da faixa',
    outside: 'fora da faixa',
    open: 'em andamento',
    logged: 'registrado, sem meta',
    gap: 'sem registro',
  },
  rangeRule: 'Dentro da faixa: energia entre 90% e 110% da meta do dia.',
  gapRule: 'Dia sem registro não vira zero. Nem ele nem o dia de hoje, ainda aberto, entram nas médias.',
  expenditure: 'Cálculo: consumo médio menos 7.700 kcal por quilo ganho, dividido pelos dias entre os pesos.',
  labs: 'Valores como você registrou, sem faixa de referência e sem interpretação. Leve ao profissional que acompanha você.',
  reference: 'Referência: Dietary Reference Intakes por sexo e idade, tabelas publicadas pela Health Canada. Serve de comparação.',
});

/** Plano. */
export const planCopy = spokenTree({
  outcomes: { eaten: 'comido como planejado', replaced: 'trocado' },
  adjustment: 'Cálculo a partir da sua meta. Cada alimento escolhido fica entre metade e o dobro da porção atual, e nada muda até você salvar.',
  shopping: 'Gramas do alimento como está no catálogo, cru ou pronto. O nome diz qual: confira antes de comprar.',
  gone: 'Fora do catálogo: escolha outro alimento.',
  past: 'Dia que passou: o plano fica como estava, para comparar com o que você comeu.',
  logged: 'Refeição já registrada: o plano dela fica como estava.',
  noNext: 'Não há dia aberto na próxima semana para repetir.',
  passed: 'passou',
  noTarget: 'Sem meta para comparar com o plano.',
});

/** Como foi o dia, and the reminders. */
export const routineCopy = spokenTree({
  scales: {
    hunger: {
      name: 'Fome', levels: ['Sem fome', 'Pouca', 'Normal', 'Bastante', 'Muita'],
    },
    energy: {
      name: 'Disposição', levels: ['Esgotado', 'Baixa', 'Normal', 'Boa', 'Ótima'],
    },
    digestion: {
      name: 'Digestão', levels: ['Muito ruim', 'Ruim', 'Regular', 'Boa', 'Ótima'],
    },
  },
  privacy: 'Guardado cifrado. Só você vê, e o profissional que você autorizar.',
  reminders: 'O aviso nunca mostra alimento, quantidade nem nome. Ele usa os dispositivos registrados abaixo e o fuso do seu grupo.',
  mealRule: 'Refeição já registrada no dia não gera aviso.',
});

/** What a search or an open group answers when it has no food. */
export const noFood = (query: string, category: string | null): string => {
  const place = category === null ? '' : ` ${say('em')} ${category}`;
  return query === ''
    ? `${say('O catálogo ainda não tem alimentos')}${place}. ${say('Cadastre o seu pelo rótulo.')}`
    : `${say('Nenhum alimento encontrado para')} “${query}”${place}. ${say('Cadastre o seu pelo rótulo.')}`;
};

/** Access: what the member opens to a professional (021, delivery 3). */
export const grantCopy = spokenTree({
  sections: {
    diary: { name: 'Diário e meta', note: 'Alimentos comidos, com a hora, e a meta de cada dia.' },
    body: { name: 'Peso e medidas', note: 'Os últimos 180 dias.' },
    plan: { name: 'Plano', note: 'As refeições planejadas e quais foram seguidas.' },
    record: { name: 'Check-in diário', note: 'Fome, energia, digestão, sono e a nota.' },
    assessment: { name: 'Avaliação', note: 'Histórico, alergias, restrições e rotina.' },
    suggestion: { name: 'Sugestão de prescrição', note: 'Uma sugestão que o profissional escreveu. Não está aceita.' },
  },
  states: {
    invited: 'Convite aberto',
    accepted: 'Esperando a sua confirmação',
    active: 'Ativo',
    expired: 'Expirado',
    ended: 'Encerrado',
  },
  rule: 'O profissional lê as partes que você marca e pode sugerir uma prescrição. Só você aceita. Ele não escreve os seus registros.',
  invite: 'O link vale 7 dias e para um profissional. Nada fica visível antes de você conferir o registro e confirmar.',
  check: 'Confira o nome e o registro com o seu profissional. Se não for quem você convidou, recuse.',
  gone: 'Este acesso mudou. A lista já está atualizada.',
  failed: 'Não foi possível salvar. Confira a conexão e tente de novo.',
});

/** Alimentos. */
export const foodsCopy = {
  get allergens() { return say('O catálogo não informa alergênicos. A marca Evitar mostra só o que você marcou: confira sempre o rótulo.'); },
  get noData() { return say('sem dado'); },
  measureSource: 'https://biblioteca.ibge.gov.br/visualizacao/livros/liv50000.pdf',
  usdaSource: 'https://fdc.nal.usda.gov/',
};

/** Where the member reads a published measure: IBGE by page, USDA by its row (015/FR-006). */
export const measureCite = (source: { name: string; page: number | null }): string => (
  source.page === null ? say('USDA') : `${say('página')} ${source.page}`
);

export const measureSourceLink = (name: string): string => (
  name.startsWith(say('USDA')) ? foodsCopy.usdaSource : foodsCopy.measureSource
);

export const measureNames: Record<string, string> = spoken({
  waistCm: 'Cintura',
  hipCm: 'Quadril',
  neckCm: 'Pescoço',
  chestMm: 'Peitoral',
  midaxillaryMm: 'Axilar média',
  tricepsMm: 'Tríceps',
  subscapularMm: 'Subescapular',
  abdomenMm: 'Abdominal',
  suprailiacMm: 'Supra-ilíaca',
  thighMm: 'Coxa',
});

export const angleNames = spoken({ front: 'Frente', side: 'Lado', back: 'Costas' });

export const weekdayNames = spokenTree(['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']);

/** Avaliação. */
export const assessmentCopy = spokenTree({
  goals: {
    'lose-fat': { name: 'Perder gordura', note: 'Energia abaixo do gasto estimado.' },
    maintain: { name: 'Manter', note: 'Energia igual ao gasto estimado.' },
    'gain-muscle': { name: 'Ganhar músculo', note: 'Energia acima do gasto estimado.' },
  },
  sexes: { male: 'Masculino', female: 'Feminino', other: 'Outro' },
  levels: {
    sedentary: 'Sedentário', moderate: 'Moderado', active: 'Ativo', athlete: 'Atleta',
  },
  sexNeeded: 'A equação da meta existe para os sexos masculino e feminino. Sem um deles, não há meta calculada.',
  /** Why the goal needs each input (029/FR-062). */
  reasons: {
    biologicalSex: 'A equação do gasto em repouso é diferente para cada um.',
    dateOfBirth: 'A idade muda o gasto em repouso.',
    height: 'Entra no cálculo do gasto em repouso.',
    weight: 'Entra no gasto em repouso e na proteína por quilo.',
  },
  privacy: 'Guardada cifrada. Só você vê, e o profissional que você autorizar: não aparece para o dono do grupo nem no diário compartilhado.',
  allergens: 'O catálogo não informa alergênicos. Para ver um alerta ao registrar, marque o alimento em Evitar.',
  methods: {
    navy: { name: 'Fita métrica', note: 'Fórmula da Marinha dos EUA' },
    jp3: { name: 'Dobras, 3 pontos', note: 'Adipômetro, Jackson-Pollock' },
    jp7: { name: 'Dobras, 7 pontos', note: 'Adipômetro, Jackson-Pollock' },
    manual: { name: 'Percentual pronto', note: 'De uma balança ou de um exame' },
    tape: { name: 'Só circunferências', note: 'Para acompanhar, sem fórmula' },
  },
  methodNeedsSex: 'Esta fórmula usa pontos diferentes para cada sexo. Informe o sexo biológico em Minha meta.',
  folds: 'Meça do lado direito do corpo, duas vezes cada ponto, e anote a média.',
  tape: 'Fita justa, sem apertar a pele. Meça sempre no mesmo horário.',
  /** How to find each site, by the sex when the protocol differs. */
  sites: {
    waistCm: {
      male: 'Na altura do umbigo, depois de soltar o ar.',
      female: 'Na parte mais estreita do tronco, depois de soltar o ar.',
    },
    neckCm: 'Logo abaixo da laringe, olhando para a frente.',
    hipCm: 'Na maior largura dos glúteos, com os pés juntos.',
    chestMm: {
      male: 'Dobra diagonal, no meio do caminho entre a axila e o mamilo.',
      female: 'Dobra diagonal, a um terço do caminho da axila para o mamilo.',
    },
    midaxillaryMm: 'Dobra vertical, na linha do meio da axila, na altura da ponta do esterno.',
    tricepsMm: 'Dobra vertical, atrás do braço, entre o ombro e o cotovelo.',
    subscapularMm: 'Dobra diagonal, logo abaixo da ponta da escápula.',
    abdomenMm: 'Dobra vertical, 2 cm ao lado do umbigo.',
    suprailiacMm: 'Dobra diagonal, logo acima do osso do quadril.',
    thighMm: 'Dobra vertical, na frente da coxa, entre a virilha e o joelho.',
  },
  record: {
    reason: {
      label: 'Objetivo e motivo',
      hint: 'O que você quer mudar e por que agora.',
      suggestions: [],
    },
    history: {
      label: 'Histórico de saúde',
      hint: 'Diagnósticos, cirurgias, remédios em uso, histórico na família.',
      suggestions: [],
    },
    allergies: {
      label: 'Alergias e intolerâncias',
      hint: 'O que aconteceu e com qual alimento.',
      suggestions: ['Leite', 'Ovo', 'Amendoim', 'Castanhas', 'Trigo', 'Soja', 'Peixe', 'Frutos do mar'],
    },
    restrictions: {
      label: 'Restrições e preferências',
      hint: 'O que você não come, por escolha ou por orientação.',
      suggestions: ['Vegetariana', 'Vegana', 'Sem lactose', 'Sem glúten', 'Sem carne de porco'],
    },
    routine: {
      label: 'Rotina',
      hint: 'Sono, trabalho, treinos, quem cozinha, onde você come.',
      suggestions: [],
    },
  },
});
