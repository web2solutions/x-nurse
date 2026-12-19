import type { MealSlot } from '@x-nurse/contracts';

/**
 * Every Portuguese text of the nutrition follow-up (spec 014), in one place, so a change of
 * language touches one file.
 */
export const mealNames: Record<MealSlot, string> = {
  breakfast: 'Café da manhã',
  'morning-snack': 'Lanche da manhã',
  lunch: 'Almoço',
  'afternoon-snack': 'Lanche da tarde',
  dinner: 'Jantar',
  supper: 'Ceia',
};

export const noMeal = 'Sem refeição';

export const macroNames = { protein: 'Proteína', carbohydrate: 'Carboidrato', fat: 'Gordura' } as const;

export const unitNames: Record<string, string> = {
  g: 'g', unit: 'porção', scoop: 'medida (scoop)', oz: 'onça (oz)', lb: 'libra (lb)',
};

export const weightSources = { training: 'Treinos', progress: 'Progresso' } as const;

export const missingNames: Record<string, string> = {
  biologicalSex: 'sexo biológico',
  dateOfBirth: 'data de nascimento',
  height: 'altura',
  weight: 'peso',
  age: 'idade de 9 anos ou mais',
};

/** What stopped a write, in words the member can act on. */
export const refusals: Record<string, string> = {
  'day-invalid': 'Escolha um dia até hoje.',
  'invalid-quantity': 'Informe uma quantidade maior que zero.',
  'serving-missing': 'Este alimento só aceita gramas, onças ou libras.',
  'serving-default': 'Este alimento só aceita gramas, onças ou libras.',
  'food-retired': 'Este alimento saiu do catálogo.',
  'nothing-to-copy': 'Não há nada para copiar nesse dia.',
  'portion-invalid': 'Informe a porção do rótulo em gramas.',
  'nutrient-missing': 'Preencha calorias, proteína, carboidrato e gordura.',
  'nutrient-invalid': 'Os valores do rótulo não podem ser negativos.',
  'macros-over-portion': 'Proteína, carboidrato e gordura somam mais que a porção. Confira o rótulo.',
  'barcode-invalid': 'Este código não confere. Confira os números embaixo das barras.',
  'barcode-taken': 'Este código já está em outro alimento seu.',
  'day-closed': 'O plano de um dia que passou não muda.',
  'meal-closed': 'Esta refeição já foi registrada. Desfaça o registro em Hoje para mudar o plano.',
  'nothing-planned': 'Não há plano para esta refeição.',
  'target-missing': 'Complete seus dados em Avaliação para ter uma meta.',
  factor: 'Use um fator maior que 0 e até 2,5.',
  adjustmentKcal: 'Use de −2.000 a 2.000 kcal, sem decimais.',
  proteinRatePerKg: 'Use uma proteína maior que 0 e até 10 g por kg.',
  fatShare: 'Use uma gordura de 0 a 100% da energia.',
  birthDay: 'Confira a data de nascimento.',
  heightCm: 'Use uma altura em centímetros, até 300.',
  weightKg: 'Use um peso em quilos, até 700.',
  manualBodyFatPercent: 'Use um percentual de 0 a 100.',
};

/** The barcode of an own food (021). */
export const barcodeCopy = {
  aim: 'Aponte para o código de barras. A imagem não sai do seu aparelho.',
  noCamera: 'A câmera não está disponível. Digite o código que está embaixo das barras.',
  digits: 'Os números embaixo das barras.',
};

/** The meal photo (021, delivery 2). */
export const photoCopy: {
  notice: readonly string[];
  failures: Record<string, string>;
  hint: string;
  nothing: string;
  limits: string;
} = {
  notice: [
    'A foto vai para um serviço externo que reconhece os alimentos.',
    'Só a imagem é enviada, sem local, data, nome, conta ou dado de saúde.',
    'A foto não fica guardada. Você revisa cada alimento antes de salvar.',
    'Você pode desligar quando quiser.',
  ],
  failures: {
    meal_reader_unavailable: 'A leitura de foto está indisponível agora. Use a busca para registrar.',
    daily_limit: 'Você já usou as 10 fotos de hoje. Use a busca para registrar.',
    notice_required: 'Aceite o aviso para enviar a foto.',
    unreadable: 'Não foi possível ler esta foto. Tente outra ou use a busca.',
  },
  hint: 'Fotografe o prato inteiro, de cima e com luz.',
  nothing: 'Não reconheci alimentos nesta foto. Tente outra ou use a busca.',
  limits: 'A foto não mostra todos os ingredientes e não serve para conferir alergênicos.',
};

export const labelDay = (savedAt: string) => (
  `Rótulo salvo em ${new Date(savedAt).toLocaleDateString('pt-BR')}`
);

export const genericFailure = 'Não foi possível salvar. Verifique a conexão e tente de novo.';

/** Evolução. */
export const evolutionCopy = {
  unlogged: 'sem registro',
  status: {
    inside: 'dentro da faixa',
    outside: 'fora da faixa',
    open: 'em andamento',
    logged: 'registrado, sem meta',
    gap: 'sem registro',
  },
  rangeRule: 'Dentro da faixa: energia entre 90% e 110% da meta do dia.',
  gapRule: 'Dia sem registro não vira zero e não entra nas médias.',
  expenditure: 'Cálculo: consumo médio menos 7.700 kcal por quilo ganho, dividido pelos dias entre os pesos. Não é uma prescrição.',
  labs: 'Valores como você registrou, sem faixa de referência e sem interpretação. Leve ao profissional que acompanha você.',
  reference: 'Referência: Dietary Reference Intakes por sexo e idade, tabelas publicadas pela Health Canada. Serve de comparação, não de prescrição.',
} as const;

/** Plano. */
export const planCopy = {
  outcomes: { eaten: 'comido como planejado', replaced: 'trocado' },
  adjustment: 'Cálculo a partir da sua meta, não é prescrição. Cada alimento escolhido fica entre metade e o dobro da porção atual.',
  shopping: 'Gramas do alimento como está no catálogo, cru ou pronto. O nome diz qual: confira antes de comprar.',
  gone: 'Fora do catálogo: escolha outro alimento.',
  past: 'Dia que passou: o plano fica como estava, para comparar com o que você comeu.',
  logged: 'Refeição já registrada: o plano dela fica como estava.',
  noNext: 'Não há dia aberto na próxima semana para repetir.',
  passed: 'passou',
  noTarget: 'Sem meta para comparar com o plano.',
} as const;

/** Como foi o dia, and the reminders. */
export const routineCopy = {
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
} as const;

/** What a search or an open group answers when it has no food. */
export const noFood = (query: string, category: string | null): string => {
  const place = category === null ? '' : ` em ${category}`;
  return query === ''
    ? `O catálogo ainda não tem alimentos${place}. Cadastre o seu pelo rótulo.`
    : `Nenhum alimento encontrado para “${query}”${place}. Cadastre o seu pelo rótulo.`;
};

/** Acessos: what the member opens to a professional (021, delivery 3). */
export const grantCopy = {
  sections: {
    diary: { name: 'Diário e meta', note: 'O que você comeu, com horário, e a meta de cada dia.' },
    body: { name: 'Peso e medidas', note: 'Os últimos 180 dias.' },
    plan: { name: 'Plano', note: 'As refeições planejadas e o que você seguiu.' },
    record: { name: 'Como foi o dia', note: 'Fome, disposição, digestão, sono e observação.' },
    assessment: { name: 'Ficha de avaliação', note: 'Histórico, alergias, restrições e rotina.' },
  },
  states: {
    invited: 'Convite aberto',
    accepted: 'Esperando você confirmar',
    active: 'Em vigor',
    expired: 'Prazo encerrado',
    ended: 'Encerrado',
  },
  rule: 'O profissional só lê. Ele não muda nada e só vê as partes que você marcar.',
  invite: 'O link vale por 7 dias e serve para um profissional. Nada fica visível antes de você conferir o registro e confirmar.',
  check: 'Confira o nome e o registro com o seu profissional. Se não for quem você convidou, recuse.',
  gone: 'Este acesso mudou. A lista foi atualizada.',
} as const;

/** Alimentos. */
export const foodsCopy = {
  allergens: 'O catálogo não informa alergênicos. A marca Evitar mostra só o que você marcou: confira sempre o rótulo.',
  noData: 'sem dado',
  measureSource: 'https://biblioteca.ibge.gov.br/visualizacao/livros/liv50000.pdf',
  usdaSource: 'https://fdc.nal.usda.gov/',
} as const;

/** Where the member reads a published measure: IBGE by page, USDA by its row (015/FR-006). */
export const measureCite = (source: { name: string; page: number | null }): string => (
  source.page === null ? 'USDA' : `página ${source.page}`
);

export const measureSourceLink = (name: string): string => (
  name.startsWith('USDA') ? foodsCopy.usdaSource : foodsCopy.measureSource
);

export const measureNames: Record<string, string> = {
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
};

export const angleNames = { front: 'Frente', side: 'Lado', back: 'Costas' } as const;

export const weekdayNames = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'] as const;

/** Avaliação. */
export const assessmentCopy = {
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
  privacy: 'Guardada cifrada. Só você vê, e o profissional que você autorizar: não aparece para o dono do grupo nem no diário compartilhado.',
  allergens: 'O catálogo não informa alergênicos. Para ver um alerta ao registrar, marque o alimento em Evitar.',
  methods: {
    navy: { name: 'Fita métrica', note: 'Fórmula da Marinha dos EUA' },
    jp3: { name: 'Dobras, 3 pontos', note: 'Adipômetro, Jackson-Pollock' },
    jp7: { name: 'Dobras, 7 pontos', note: 'Adipômetro, Jackson-Pollock' },
    manual: { name: 'Percentual pronto', note: 'De uma balança ou de um exame' },
    tape: { name: 'Só circunferências', note: 'Para acompanhar, sem fórmula' },
  },
  methodNeedsSex: 'Esta fórmula usa pontos diferentes para cada sexo. Informe o sexo biológico em Meta.',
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
} as const;
