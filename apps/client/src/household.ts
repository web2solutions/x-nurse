import { errorMessage, flowText, type Locale } from '@x-nurse/i18n';
import {
  Blend,
  ConcentrationCurve,
  CycleGuard,
  acceptQuantity,
  applyCoupon,
  confirmWithStock,
  discardItem,
  exclusionReason,
  finishItem,
  interpretInProcess,
  liquidTotal,
  openSharedLink,
  recordInventoryItem,
  reconstituteDiluent,
  reconstituteVial,
  rejectPendingDose,
  remainingFromEntries,
  saveProfile,
  saveProposal,
  type OpenCycle,
  undoConfirmation,
  visibleCatalog,
} from '@x-nurse/domain';
import { createClientAccount } from './account';
import { screenFor, type AppRoute } from './routes';

export const householdPassword = 'correct horse battery';

export type FormFields = Record<string, string>;

export type Household = {
  html(): string;
  act(name: string, fields?: FormFields): Promise<string>;
};

type Member = { id: string; name: string; role: string };
type Entry = { quantity: number };
type Stock = {
  id: string;
  name: string;
  total: number;
  unit: string;
  state: 'sealed' | 'in use' | 'finished' | 'discarded';
  concentration: string;
  expiry: string;
  entries: Entry[];
  history: string[];
};
type Dose = {
  id: string;
  substance: string;
  quantity: number;
  unit: string;
  time: string;
  state: 'pending' | 'confirmed' | 'rejected';
  member: string;
};
type Protocol = {
  id: string;
  name: string;
  member: string;
  substance: string;
  dose: string;
  unit: string;
  time: string;
  state: 'active' | 'draft' | 'completed';
};
type CatalogRow = { id: string; name: string; compounded: boolean; groupId: string | null };

type Bag = {
  locale: Locale;
  route: AppRoute;
  authTab: 'sign-in' | 'register';
  more: boolean;
  reveal: boolean;
  flash: string;
  name: string;
  email: string;
  phone: string;
  weight: string;
  height: string;
  sex: string;
  birth: string;
  activity: string;
  training: string;
  goals: string;
  notes: string;
  groupName: string;
  timeZone: string;
  mode: string;
  members: Member[];
  items: Stock[];
  doses: Dose[];
  protocols: Protocol[];
  progress: { id: string; weight: string; note: string; angle: string }[];
  orders: { id: string; amount: string; state: string }[];
  labs: { id: string; analyte: string; value: string; unit: string }[];
  feed: string[];
  calc: string;
  curve: string;
  proposal: string;
  code: string;
  shared: boolean;
  revoked: boolean;
  deleted: boolean;
  catalog: CatalogRow[];
  sequence: number;
};

function say(locale: Locale, en: string, pt: string): string {
  return locale === 'pt' ? pt : en;
}

function escapeText(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
}

function field(name: string, label: string, value: string, type = 'text'): string {
  const safe = escapeText(value);
  return `<label>${escapeText(label)}<input name="${name}" type="${type}" value="${safe}"></label>`;
}

function press(act: string, label: string, kind = 'primary'): string {
  return `<button type="button" class="${kind}" data-act="${act}">${escapeText(label)}</button>`;
}

function panel(title: string, inner: string): string {
  return `<section class="panel"><h2>${escapeText(title)}</h2>${inner}</section>`;
}

function left(item: Stock): number {
  return remainingFromEntries(item.total, item.entries);
}

function createBag(route: AppRoute): Bag {
  return {
    locale: 'en',
    route,
    authTab: 'sign-in',
    more: false,
    reveal: false,
    flash: '',
    name: '',
    email: '',
    phone: '',
    weight: '',
    height: '',
    sex: '',
    birth: '',
    activity: '',
    training: '',
    goals: '',
    notes: '',
    groupName: 'Home',
    timeZone: 'America/Sao_Paulo',
    mode: 'manual',
    members: [],
    items: [],
    doses: [],
    protocols: [],
    progress: [],
    orders: [],
    labs: [],
    feed: [],
    calc: '',
    curve: '',
    proposal: '',
    code: 'house-1',
    shared: false,
    revoked: false,
    deleted: false,
    catalog: [
      {
        id: 'pep-1', name: 'Household peptide', compounded: false, groupId: null,
      },
      {
        id: 'sup-1', name: 'Household supplement', compounded: false, groupId: null,
      },
    ],
    sequence: 0,
  };
}

function home(bag: Bag): string {
  const active = bag.items.filter((item) => item.state === 'in use' || item.state === 'sealed');
  const alerts = bag.items.filter((item) => item.state === 'in use' && left(item) <= 1);
  const expiring = bag.items.filter((item) => item.expiry !== '' && item.state !== 'discarded');
  const kpis = [
    [say(bag.locale, 'Active items', 'Itens ativos'), String(active.length)],
    [say(bag.locale, 'Alerts', 'Alertas'), String(alerts.length)],
    [say(bag.locale, 'Expiring', 'A vencer'), String(expiring.length)],
    [say(bag.locale, 'Orders', 'Pedidos'), String(bag.orders.length)],
  ].map(([label, count]) => `<article class="kpi"><span>${label}</span><strong>${count}</strong></article>`).join('');
  const doses = bag.doses.filter((dose) => dose.state === 'pending').map((dose) => (
    `<div class="dose"><div><strong>${escapeText(dose.time)}</strong> ${escapeText(dose.substance)} `
    + `<span>${dose.quantity} ${escapeText(dose.unit)}</span></div><div>`
    + `${press(`confirm-dose:${dose.id}`, say(bag.locale, 'Confirm', 'Confirmar'), 'primary')}`
    + `${press(`reject-dose:${dose.id}`, say(bag.locale, 'Reject', 'Rejeitar'), 'ghost')}`
    + '</div></div>'
  )).join('');
  const empty = say(bag.locale, 'No doses today.', 'Nenhuma dose hoje.');
  const title = say(bag.locale, 'Today', 'Hoje');
  return `<div class="kpis">${kpis}</div>${panel(title, doses || `<p>${empty}</p>`)}`
    + `<p class="notice">${escapeText(flowText(bag.locale, 'organizationNotice'))}</p>`;
}

function stock(bag: Bag): string {
  const rows = bag.items.map((item) => (
    `<div class="row"><div><strong>${escapeText(item.name)}</strong> ${item.state} ${left(item)}/${item.total} `
    + `${escapeText(item.unit)} ${escapeText(item.concentration)} ${escapeText(item.expiry)}</div><div>`
    + `${press(`reconstitute:${item.id}`, say(bag.locale, 'Prepare', 'Preparar'), 'ghost')}`
    + `${press(`finish:${item.id}`, say(bag.locale, 'Finish', 'Encerrar'), 'ghost')}`
    + `${press(`discard:${item.id}`, say(bag.locale, 'Discard', 'Descartar'), 'ghost')}`
    + '</div></div>'
  )).join('');
  const form = [
    field('name', say(bag.locale, 'Name', 'Nome'), ''),
    field('total', say(bag.locale, 'Total', 'Total'), '10'),
    field('unit', say(bag.locale, 'Unit', 'Unidade'), 'mg'),
    field('volume', say(bag.locale, 'Diluent mL', 'Diluente mL'), '2'),
    press('add-item', say(bag.locale, 'Add to stock', 'Adicionar ao estoque')),
  ].join('');
  return `${panel(say(bag.locale, 'Stock', 'Estoque'), rows || '<p></p>')}<form class="panel">${form}</form>`;
}

function schedule(bag: Bag): string {
  const taken = bag.doses.filter((dose) => dose.state === 'confirmed').length;
  const skipped = bag.doses.filter((dose) => dose.state === 'rejected').length;
  const rows = bag.doses.map((dose) => (
    `<div class="row"><span>${escapeText(dose.time)} ${escapeText(dose.substance)} ${dose.state}</span>`
    + `${press(`undo-dose:${dose.id}`, say(bag.locale, 'Undo', 'Desfazer'), 'ghost')}</div>`
  )).join('');
  const summary = `${say(bag.locale, 'Taken', 'Tomadas')} ${taken} · ${say(bag.locale, 'Skipped', 'Puladas')} ${skipped}`;
  const note = say(bag.locale, 'Confirm a dose on Home.', 'Confirme a dose no Painel.');
  return panel(say(bag.locale, 'Schedule', 'Agenda'), `<p>${summary}</p><p>${note}</p>${rows}`);
}

function protocols(bag: Bag): string {
  const rows = bag.protocols.map((row) => (
    `<div class="row"><span>${escapeText(row.name)} ${escapeText(row.substance)} ${escapeText(row.dose)} ${escapeText(row.unit)} ${row.state}</span></div>`
  )).join('');
  const form = [
    field('name', say(bag.locale, 'Name', 'Nome'), ''),
    field('substance', say(bag.locale, 'Substance', 'Substância'), ''),
    field('dose', say(bag.locale, 'Dose', 'Dose'), '0.25'),
    field('unit', say(bag.locale, 'Unit', 'Unidade'), 'mg'),
    field('time', say(bag.locale, 'Time', 'Horário'), '08:00'),
    press('save-protocol', say(bag.locale, 'Save protocol', 'Salvar protocolo')),
  ].join('');
  return `${panel(say(bag.locale, 'Protocols', 'Protocolos'), rows)}<form class="panel">${form}</form>`;
}

function progress(bag: Bag): string {
  const rows = bag.progress.map((row) => (
    `<div class="row"><span>${escapeText(row.weight)} kg ${escapeText(row.angle)} ${escapeText(row.note)}</span>`
    + `${press(`delete-progress:${row.id}`, say(bag.locale, 'Delete', 'Apagar'), 'ghost')}</div>`
  )).join('');
  const form = [
    field('weight', say(bag.locale, 'Weight kg', 'Peso kg'), bag.weight),
    field('note', say(bag.locale, 'Note', 'Nota'), ''),
    field('angle', say(bag.locale, 'Angle', 'Ângulo'), 'front'),
    press('add-progress', say(bag.locale, 'Save progress', 'Salvar progresso')),
  ].join('');
  return `${panel(say(bag.locale, 'Progress', 'Progresso'), rows)}<form class="panel">${form}</form>`;
}

function catalog(bag: Bag): string {
  const rows = visibleCatalog('group-1', bag.catalog).map((row) => `<div class="row"><span>${escapeText(row.name)}</span></div>`).join('');
  const form = [
    field('name', say(bag.locale, 'Formula', 'Fórmula'), ''),
    field('component', say(bag.locale, 'Component', 'Componente'), ''),
    field('quantity', say(bag.locale, 'Quantity', 'Quantidade'), '1'),
    field('unit', say(bag.locale, 'Unit', 'Unidade'), 'mg'),
    press('save-compound', say(bag.locale, 'Save compound', 'Salvar manipulado')),
  ].join('');
  return `${panel(say(bag.locale, 'Catalog', 'Catálogo'), rows)}<form class="panel">${form}</form>`;
}

function compare(bag: Bag): string {
  const form = [
    field('first', say(bag.locale, 'First', 'Primeiro'), ''),
    field('second', say(bag.locale, 'Second', 'Segundo'), ''),
    press('compare', say(bag.locale, 'Compare', 'Comparar')),
  ].join('');
  return `<form class="panel">${form}</form><p class="notice">${escapeText(flowText(bag.locale, 'organizationNotice'))}</p>`;
}

function calculator(bag: Bag): string {
  const form = [
    field('total', say(bag.locale, 'Total mg', 'Total mg'), '10'),
    field('volume', say(bag.locale, 'Diluent mL', 'Diluente mL'), '2'),
    field('target', say(bag.locale, 'Target', 'Alvo'), '250'),
    field('unit', say(bag.locale, 'mcg or mg', 'mcg ou mg'), 'mcg'),
    press('calculate', say(bag.locale, 'Calculate', 'Calcular')),
  ].join('');
  const result = bag.calc ? `<p>${escapeText(bag.calc)}</p>` : '';
  return `<form class="panel">${form}</form>${result}<p class="notice">${escapeText(flowText(bag.locale, 'organizationNotice'))}</p>`;
}

function simulator(bag: Bag): string {
  const form = [
    field('value', say(bag.locale, 'Value', 'Valor'), ''),
    field('unit', say(bag.locale, 'Unit', 'Unidade'), 'ng/dL'),
    press('calibrate', say(bag.locale, 'Save lab point', 'Salvar exame')),
  ].join('');
  return `${panel(say(bag.locale, 'Simulator', 'Simulador'), `<p>${escapeText(bag.curve || exclusionReason)}</p>`)}<form class="panel">${form}</form>`;
}

function members(bag: Bag): string {
  const rows = bag.members.map((member) => `<div class="row"><span>${escapeText(member.name)} ${escapeText(member.role)}</span></div>`).join('');
  const form = [
    field('name', say(bag.locale, 'Name', 'Nome'), ''),
    field('role', say(bag.locale, 'Role', 'Papel'), 'dependent'),
    press('add-member', say(bag.locale, 'Add member', 'Adicionar membro')),
  ].join('');
  return `${panel(say(bag.locale, 'Members', 'Membros'), rows)}<form class="panel">${form}</form>`;
}

function group(bag: Bag): string {
  const form = [
    field('groupName', say(bag.locale, 'Group', 'Grupo'), bag.groupName),
    field('timeZone', say(bag.locale, 'Time zone', 'Fuso'), bag.timeZone),
    field('mode', say(bag.locale, 'manual or assume', 'manual ou assume'), bag.mode),
    press('save-group', say(bag.locale, 'Save group', 'Salvar grupo')),
  ].join('');
  return `<form class="panel">${form}</form>`;
}

function profile(bag: Bag): string {
  const form = [
    field('name', say(bag.locale, 'Display name', 'Nome'), bag.name),
    field('email', say(bag.locale, 'Email', 'E-mail'), bag.email),
    field('phone', say(bag.locale, 'Phone', 'Celular'), bag.phone),
    field('weight', say(bag.locale, 'Weight kg', 'Peso kg'), bag.weight),
    field('height', say(bag.locale, 'Height cm', 'Altura cm'), bag.height),
    field('sex', say(bag.locale, 'Sex', 'Sexo'), bag.sex),
    field('birth', say(bag.locale, 'Birth date', 'Nascimento'), bag.birth),
    field('activity', say(bag.locale, 'Activity', 'Atividade'), bag.activity),
    field('training', say(bag.locale, 'Training', 'Treino'), bag.training),
    field('goals', say(bag.locale, 'Goals', 'Objetivos'), bag.goals),
    field('notes', say(bag.locale, 'Health notes', 'Notas de saúde'), bag.notes),
    press('save-profile', say(bag.locale, 'Save profile', 'Salvar perfil')),
  ].join('');
  return `<form class="panel">${form}</form>`;
}

function simpleList(title: string, rows: string): string {
  return panel(title, rows || '<p></p>');
}

function rest(bag: Bag): string {
  if (bag.route === '/news') {
    return simpleList(say(bag.locale, 'News', 'Notícias'), '');
  }
  if (bag.route === '/feed') {
    const rows = bag.feed.map((line) => `<div class="row"><span>${escapeText(line)}</span></div>`).join('');
    return simpleList(say(bag.locale, 'Alerts', 'Avisos'), rows);
  }
  if (bag.route === '/orders') {
    const rows = bag.orders.map((row) => `<div class="row"><span>${escapeText(row.amount)} USD ${escapeText(row.state)}</span></div>`).join('');
    const form = [
      field('amount', say(bag.locale, 'Amount USD', 'Valor USD'), ''),
      field('state', say(bag.locale, 'State', 'Estado'), 'open'),
      press('add-order', say(bag.locale, 'Save order', 'Salvar pedido')),
    ].join('');
    return `${simpleList(say(bag.locale, 'Orders', 'Pedidos'), rows)}<form class="panel">${form}</form>`;
  }
  if (bag.route === '/lab') {
    const rows = bag.labs.map((row) => `<div class="row"><span>${escapeText(row.analyte)} ${escapeText(row.value)} ${escapeText(row.unit)}</span></div>`).join('');
    const form = [
      field('analyte', say(bag.locale, 'Analyte', 'Analito'), ''),
      field('value', say(bag.locale, 'Value', 'Valor'), ''),
      field('unit', say(bag.locale, 'Unit', 'Unidade'), 'ng/dL'),
      press('add-lab', say(bag.locale, 'Save lab', 'Salvar exame')),
    ].join('');
    return `${simpleList(say(bag.locale, 'Labs', 'Exames'), rows)}<form class="panel">${form}</form>`;
  }
  if (bag.route === '/affiliate') {
    const form = [
      `<p>${escapeText(bag.code)}</p>`,
      field('coupon', say(bag.locale, 'Coupon', 'Cupom'), ''),
      press('coupon', say(bag.locale, 'Apply', 'Aplicar')),
    ].join('');
    return `<form class="panel">${form}</form>`;
  }
  if (bag.route === '/account') {
    const form = [
      `<p>${escapeText(bag.email)}</p>`,
      field('email', say(bag.locale, 'Type email to delete', 'Digite o e-mail para apagar'), ''),
      press('delete-account', say(bag.locale, 'Delete account', 'Apagar conta'), 'ghost'),
      press('sign-out', say(bag.locale, 'Sign out', 'Sair'), 'ghost'),
    ].join('');
    return `<form class="panel">${form}</form>`;
  }
  if (bag.route === '/public') {
    const mark = bag.revoked ? 'revoked' : '';
    const form = [
      press('share', say(bag.locale, 'Create link', 'Criar link')),
      press('revoke', say(bag.locale, 'Revoke', 'Revogar'), 'ghost'),
      `<p>${mark}</p>`,
    ].join('');
    return `<form class="panel">${form}</form>`;
  }
  const form = [
    field('text', say(bag.locale, 'Describe the protocol', 'Descreva o protocolo'), ''),
    press('propose', say(bag.locale, 'Propose', 'Propor'), 'ghost'),
    press('confirm-proposal', say(bag.locale, 'Confirm proposal', 'Confirmar proposta')),
    `<p>${escapeText(bag.proposal)}</p>`,
  ].join('');
  return `<form class="panel">${form}</form>`;
}

function screenBody(bag: Bag): string {
  if (bag.route === '/inventory') return stock(bag);
  if (bag.route === '/schedule') return schedule(bag);
  if (bag.route === '/protocol') return protocols(bag);
  if (bag.route === '/progress') return progress(bag);
  if (bag.route === '/catalog') return catalog(bag);
  if (bag.route === '/compare') return compare(bag);
  if (bag.route === '/calculator') return calculator(bag);
  if (bag.route === '/simulator') return simulator(bag);
  if (bag.route === '/members') return members(bag);
  if (bag.route === '/group') return group(bag);
  if (bag.route === '/profile') return profile(bag);
  if (bag.route === '/home') return home(bag);
  return rest(bag);
}

function dock(bag: Bag): string {
  const items = [
    ['/home', say(bag.locale, 'Home', 'Painel')],
    ['/inventory', say(bag.locale, 'Stock', 'Estoque')],
    ['/schedule', say(bag.locale, 'Schedule', 'Agenda')],
  ];
  const main = items.map(([route, label]) => {
    const on = bag.route === route ? ' on' : '';
    return `<button type="button" class="ghost${on}" data-act="go:${route}">${label}</button>`;
  }).join('');
  const extra = bag.more ? [
    '/protocol', '/progress', '/catalog', '/compare', '/calculator', '/simulator',
    '/members', '/group', '/profile', '/news', '/feed', '/orders', '/lab',
    '/affiliate', '/account', '/public', '/proposal',
  ].map((route) => press(`go:${route}`, route, 'ghost')).join('') : '';
  return `<nav class="dock">${main}${press('more', say(bag.locale, 'More', 'Mais'), 'ghost')}</nav>${extra}`;
}

function auth(bag: Bag): string {
  const sign = bag.authTab === 'sign-in';
  const title = flowText(bag.locale, sign ? 'signIn' : 'signIn');
  const heading = sign ? title : say(bag.locale, 'Create account', 'Criar conta');
  const inputs = sign
    ? [
      field('email', 'Email', bag.email, 'email'),
      field('password', say(bag.locale, 'Password', 'Senha'), '', bag.reveal ? 'text' : 'password'),
      press('show-password', say(bag.locale, 'Show password', 'Mostrar senha'), 'ghost'),
      press('sign-in', flowText(bag.locale, 'signIn')),
      press('recover', say(bag.locale, 'Forgot password', 'Esqueci minha senha'), 'ghost'),
    ]
    : [
      field('display', say(bag.locale, 'Name', 'Nome'), bag.name),
      field('phone', say(bag.locale, 'Phone', 'Celular'), bag.phone),
      field('email', 'Email', bag.email, 'email'),
      field('password', say(bag.locale, 'Password', 'Senha'), '', 'password'),
      press('register', say(bag.locale, 'Create account', 'Criar conta')),
    ];
  const tabs = `${press('tab-sign', flowText(bag.locale, 'signIn'), sign ? 'primary' : 'ghost')}`
    + `${press('tab-register', say(bag.locale, 'Create account', 'Criar conta'), sign ? 'ghost' : 'primary')}`;
  return '<main class="auth" data-screen="/sign-in"><section class="card">'
    + '<h1 class="brand">x-nurse</h1>'
    + `<p class="muted">${escapeText(say(bag.locale, 'Stock, doses, and protocols.', 'Estoque, doses e protocolos.'))}</p>`
    + `<div class="tabs">${tabs}</div><h2>${escapeText(heading)}</h2>`
    + `<form>${inputs.join('')}${press('google', say(bag.locale, 'Continue with Google', 'Continuar com Google'), 'ghost')}</form>`
    + `<p class="flash">${escapeText(bag.flash)}</p>`
    + `<p class="muted">${escapeText(say(bag.locale, 'Personal use.', 'Uso pessoal.'))}</p>`
    + '</section></main>';
}

function confirm(bag: Bag): string {
  return '<main class="auth" data-screen="/confirm-email"><section class="card">'
    + `<h1>${escapeText(flowText(bag.locale, 'confirmEmail'))}</h1>`
    + `<p>${escapeText(say(bag.locale, 'Open the confirmation from this device.', 'Abra a confirmação neste aparelho.'))}</p>${
      press('confirm', flowText(bag.locale, 'confirmEmail'))
    }<p class="flash">${escapeText(bag.flash)}</p></section></main>`;
}

function appShell(bag: Bag): string {
  const heading = flowText(bag.locale, 'home');
  return `<div class="shell"><header class="top"><h1>${escapeText(heading)}</h1>`
    + `<div>${press('locale', say(bag.locale, 'Language', 'Idioma'), 'ghost')}</div></header>`
    + `<p>${escapeText(bag.name)}</p>`
    + `<main data-screen="${bag.route}">${screenBody(bag)}<p class="flash">${escapeText(bag.flash)}</p></main>`
    + `${dock(bag)}</div>`;
}

function render(bag: Bag, screen: string): string {
  if (bag.deleted) {
    return '<main data-screen="/sign-in"><h1>x-nurse</h1><p>deleted</p></main>';
  }
  if (screen === 'confirm-email' || bag.route === '/confirm-email') return confirm(bag);
  if (screen !== 'home') return auth(bag);
  return appShell(bag);
}

function bump(bag: Bag): Bag {
  return { ...bag, sequence: bag.sequence + 1 };
}

export function openHousehold(path: string): Household {
  const account = createClientAccount('America/Sao_Paulo');
  let bag = createBag(screenFor(path));
  let openCycle: OpenCycle | null = null;

  function html(): string {
    return render(bag, account.screen());
  }

  async function addItem(fields: FormFields): Promise<void> {
    const parsed = acceptQuantity(fields.total ?? '');
    if (parsed.status === 'rejected' || !fields.name) {
      bag = { ...bag, flash: parsed.status === 'rejected' ? errorMessage(bag.locale, parsed.error.code) : 'name' };
      return;
    }
    const saved = await recordInventoryItem(
      { name: fields.name },
      async () => undefined,
    );
    if (saved.status === 'rejected') {
      bag = { ...bag, flash: errorMessage(bag.locale, saved.error.code) };
      return;
    }
    const volume = Number((fields.volume ?? '0').replace(',', '.'));
    const grown = bump(bag);
    const id = `item-${grown.sequence}`;
    const opened = volume > 0;
    const vial = reconstituteVial({
      totalMg: parsed.value,
      volumeMl: volume,
      reconstitutedShelfDays: 60,
      localDay: '2026-11-29',
    });
    if (opened) {
      await reconstituteDiluent({ itemId: id, volume }, async () => undefined);
    }
    const item: Stock = {
      id,
      name: fields.name,
      total: parsed.value,
      unit: fields.unit || 'mg',
      state: opened ? vial.state : 'sealed',
      concentration: opened ? vial.concentration : '',
      expiry: opened ? vial.expiry : '',
      entries: opened ? vial.history : [],
      history: ['created'],
    };
    const dose: Dose = {
      id: `dose-${grown.sequence}`,
      substance: fields.name,
      quantity: 0.25,
      unit: fields.unit || 'mg',
      time: '08:00',
      state: 'pending',
      member: bag.members[0]?.name || bag.name,
    };
    bag = {
      ...grown,
      items: [...bag.items, item],
      doses: opened ? [...bag.doses, dose] : bag.doses,
      feed: opened ? [...bag.feed, 'item reconstituted'] : bag.feed,
      flash: '',
    };
  }

  async function onDose(kind: string, id: string): Promise<void> {
    const dose = bag.doses.find((row) => row.id === id);
    const item = bag.items.find((row) => row.name === dose?.substance);
    if (!dose || !item) {
      bag = { ...bag, flash: 'missing' };
      return;
    }
    if (kind === 'confirm-dose') {
      const saved = await confirmWithStock(
        { doseId: dose.id, remaining: left(item), quantity: dose.quantity },
        async () => undefined,
      );
      if (saved.status === 'rejected') {
        bag = { ...bag, flash: errorMessage(bag.locale, saved.error.code) };
        return;
      }
      bag = {
        ...bag,
        doses: bag.doses.map((row) => (row.id === id ? { ...row, state: 'confirmed' } : row)),
        items: bag.items.map((row) => (
          row.id === item.id
            ? { ...row, entries: [...row.entries, { quantity: dose.quantity }] }
            : row
        )),
        feed: [...bag.feed, 'dose confirmed'],
        flash: '',
      };
      return;
    }
    if (kind === 'reject-dose') {
      await rejectPendingDose({ doseId: id }, async () => undefined);
      bag = {
        ...bag,
        doses: bag.doses.map((row) => (row.id === id ? { ...row, state: 'rejected' } : row)),
        flash: '',
      };
      return;
    }
    const undone = await undoConfirmation(
      dose.state === 'confirmed' ? { doseId: id } : null,
      async () => undefined,
    );
    bag = {
      ...bag,
      flash: undone.status === 'rejected' ? errorMessage(bag.locale, undone.error.code) : '',
      doses: undone.status === 'accepted'
        ? bag.doses.map((row) => (row.id === id ? { ...row, state: 'pending' } : row))
        : bag.doses,
    };
  }

  async function act(name: string, fields: FormFields = {}): Promise<string> {
    if (name === 'locale') {
      bag = { ...bag, locale: bag.locale === 'en' ? 'pt' : 'en' };
    } else if (name === 'tab-sign') {
      bag = { ...bag, authTab: 'sign-in', route: '/sign-in' };
    } else if (name === 'tab-register') {
      bag = { ...bag, authTab: 'register', route: '/sign-in' };
    } else if (name === 'show-password') {
      bag = { ...bag, reveal: !bag.reveal };
    } else if (name === 'more') {
      bag = { ...bag, more: !bag.more };
    } else if (name.startsWith('go:')) {
      const picked = screenFor(name.slice(3));
      const signedIn = account.screen() === 'home';
      const authRoute = picked === '/sign-in' || picked === '/confirm-email';
      let route: AppRoute = picked;
      if (!signedIn) {
        route = '/sign-in';
      } else if (authRoute) {
        route = '/home';
      }
      bag = { ...bag, route, more: false };
    } else if (name === 'register') {
      await account.register(fields.email ?? '', fields.password ?? '');
      if (account.screen() === 'confirm-email') {
        const grown = bump(bag);
        bag = {
          ...grown,
          route: '/confirm-email',
          email: fields.email ?? '',
          name: fields.display ?? '',
          members: [{ id: `member-${grown.sequence}`, name: fields.display || fields.email || '', role: 'owner' }],
          flash: '',
        };
      } else {
        bag = { ...bag, flash: say(bag.locale, 'Check the highlighted fields.', 'Confira os campos destacados.') };
      }
    } else if (name === 'confirm') {
      await account.confirm();
      const ready = account.screen() === 'sign-in';
      bag = {
        ...bag,
        route: ready ? '/sign-in' : '/confirm-email',
        authTab: ready ? 'sign-in' : bag.authTab,
      };
    } else if (name === 'sign-in') {
      await account.signIn(fields.email ?? '', fields.password ?? '');
      bag = {
        ...bag,
        route: account.screen() === 'home' ? '/home' : bag.route,
        flash: account.screen() === 'home' ? '' : say(bag.locale, 'Check the highlighted fields.', 'Confira os campos destacados.'),
      };
    } else if (name === 'google') {
      await account.signInWithGoogle(fields.email ? 'google-1' : '', fields.email ?? '');
      bag = { ...bag, route: account.screen() === 'home' ? '/home' : '/sign-in', email: fields.email ?? bag.email };
    } else if (name === 'recover') {
      await account.recover(fields.email ?? bag.email);
      bag = { ...bag, flash: say(bag.locale, 'Recovery sent.', 'Recuperação enviada.') };
    } else if (name === 'sign-out') {
      await account.signOut();
      bag = { ...bag, route: '/sign-in', authTab: 'sign-in' };
    } else if (name === 'add-item') {
      await addItem(fields);
    } else if (name.startsWith('confirm-dose:') || name.startsWith('reject-dose:') || name.startsWith('undo-dose:')) {
      const split = name.split(':');
      await onDose(split[0] ?? '', split[1] ?? '');
    } else if (name.startsWith('reconstitute:')) {
      const id = name.slice('reconstitute:'.length);
      const item = bag.items.find((row) => row.id === id);
      if (item) {
        const vial = reconstituteVial({
          totalMg: item.total,
          volumeMl: 2,
          reconstitutedShelfDays: 60,
          localDay: '2026-11-29',
        });
        bag = {
          ...bag,
          items: bag.items.map((row) => (
            row.id === id ? {
              ...row, state: 'in use', concentration: vial.concentration, expiry: vial.expiry,
            } : row
          )),
        };
      }
    } else if (name.startsWith('finish:')) {
      const id = name.slice('finish:'.length);
      const item = bag.items.find((row) => row.id === id);
      if (item) {
        const finished = finishItem({ id, history: item.history });
        bag = {
          ...bag,
          items: bag.items.map((row) => (row.id === id ? { ...row, state: finished.state } : row)),
        };
      }
    } else if (name.startsWith('discard:')) {
      const id = name.slice('discard:'.length);
      const item = bag.items.find((row) => row.id === id);
      if (item) {
        await discardItem({ itemId: id, history: item.history }, async () => undefined);
        bag = {
          ...bag,
          items: bag.items.map((row) => (row.id === id ? { ...row, state: 'discarded' } : row)),
        };
      }
    } else if (name === 'save-protocol') {
      const member = bag.members[0];
      const cycle = await new CycleGuard(async (row) => {
        openCycle = row;
      }).start(openCycle, {
        substanceId: fields.substance || 'substance',
        memberId: member?.id || 'member',
        path: 'protocol',
      });
      if (cycle.status === 'rejected') {
        bag = { ...bag, flash: errorMessage(bag.locale, cycle.error.code) };
      } else {
        const grown = bump(bag);
        bag = {
          ...grown,
          protocols: [...bag.protocols, {
            id: `protocol-${grown.sequence}`,
            name: fields.name || 'Protocol',
            member: member?.name || '',
            substance: fields.substance || '',
            dose: fields.dose || '',
            unit: fields.unit || 'mg',
            time: fields.time || '08:00',
            state: 'active',
          }],
          feed: [...bag.feed, 'protocol started'],
          flash: '',
        };
      }
    } else if (name === 'save-profile') {
      const weight = Number(fields.weight || '0');
      const saved = await saveProfile({
        weight,
        goals: fields.goals ?? '',
        healthNotes: fields.notes ?? '',
      }, async () => undefined);
      bag = saved.status === 'rejected'
        ? { ...bag, flash: errorMessage(bag.locale, saved.error.code) }
        : {
          ...bag,
          name: fields.name || bag.name,
          email: fields.email || bag.email,
          phone: fields.phone ?? '',
          weight: fields.weight ?? '',
          height: fields.height ?? '',
          sex: fields.sex ?? '',
          birth: fields.birth ?? '',
          activity: fields.activity ?? '',
          training: fields.training ?? '',
          goals: fields.goals ?? '',
          notes: fields.notes ?? '',
          flash: '',
        };
    } else if (name === 'save-group') {
      bag = {
        ...bag,
        groupName: fields.groupName || bag.groupName,
        timeZone: fields.timeZone || bag.timeZone,
        mode: fields.mode || bag.mode,
      };
    } else if (name === 'add-member') {
      const grown = bump(bag);
      bag = {
        ...grown,
        members: [...bag.members, { id: `member-${grown.sequence}`, name: fields.name || '', role: fields.role || 'dependent' }],
      };
    } else if (name === 'add-progress') {
      const grown = bump(bag);
      bag = {
        ...grown,
        progress: [...bag.progress, {
          id: `progress-${grown.sequence}`,
          weight: fields.weight || '',
          note: fields.note || '',
          angle: fields.angle || 'front',
        }],
      };
    } else if (name.startsWith('delete-progress:')) {
      const id = name.slice('delete-progress:'.length);
      bag = { ...bag, progress: bag.progress.filter((row) => row.id !== id) };
    } else if (name === 'save-compound') {
      const grown = bump(bag);
      bag = {
        ...grown,
        catalog: [...bag.catalog, {
          id: `compound-${grown.sequence}`,
          name: fields.name || fields.component || 'compound',
          compounded: true,
          groupId: 'group-1',
        }],
      };
    } else if (name === 'compare') {
      const stocked = bag.items.some((item) => (
        item.name === fields.first || item.name === fields.second
      ));
      bag = { ...bag, flash: stocked ? 'in stock' : 'not in stock' };
    } else if (name === 'calculate') {
      const total = Number(fields.total || '0');
      const volume = Number(fields.volume || '0');
      const target = Number(fields.target || '0');
      const mg = fields.unit === 'mcg' ? target / 1000 : target;
      const mix = liquidTotal(total / (volume || 1), volume);
      const perMl = volume === 0 ? 0 : total / volume;
      const units = perMl === 0 ? 0 : (mg / perMl) * 100;
      const shares = new Blend([{ name: 'a', mass: total }, { name: 'b', mass: 1 }]).shares('a', mg);
      bag = { ...bag, calc: `${mix.total} ${perMl} mg/ml ${units} ${shares.total}` };
    } else if (name === 'calibrate') {
      const point = ConcentrationCurve.calibrate({
        value: Number(fields.value || '0'),
        collectedOn: '2026-11-29',
        dosesBefore: 0,
        cycleAverage: 1,
      });
      const curve = new ConcentrationCurve([{ substanceId: 'pep-1', active: true, halfLife: null }]).entries();
      bag = { ...bag, curve: `${curve.excluded[0]?.reason ?? ''} ${point.model}` };
    } else if (name === 'propose') {
      const proposal = interpretInProcess(fields.text ?? '', { complete: (prompt) => prompt });
      bag = { ...bag, proposal: `${proposal.dose ?? ''} ${proposal.unit ?? ''} ${proposal.ambiguities.join(',')}` };
    } else if (name === 'confirm-proposal') {
      const saved = await saveProposal({ kind: 'text', confirmed: true }, async () => undefined);
      bag = { ...bag, flash: saved.status === 'accepted' ? 'saved' : errorMessage(bag.locale, saved.error.code) };
    } else if (name === 'add-order') {
      const grown = bump(bag);
      bag = {
        ...grown,
        orders: [...bag.orders, { id: `order-${grown.sequence}`, amount: fields.amount || '0', state: fields.state || 'open' }],
      };
    } else if (name === 'add-lab') {
      const grown = bump(bag);
      bag = {
        ...grown,
        labs: [...bag.labs, {
          id: `lab-${grown.sequence}`,
          analyte: fields.analyte || '',
          value: fields.value || '',
          unit: fields.unit || '',
        }],
      };
    } else if (name === 'coupon') {
      const refused = applyCoupon();
      bag = { ...bag, flash: refused.status === 'rejected' ? errorMessage(bag.locale, refused.error.code) : '' };
    } else if (name === 'share') {
      const page = openSharedLink({
        name: bag.protocols[0]?.name || 'Protocol',
        substances: bag.protocols.map((row) => row.substance),
        doses: bag.protocols.map((row) => row.dose),
        times: bag.protocols.map((row) => row.time),
        revoked: false,
      });
      bag = { ...bag, shared: page.status === 'accepted', flash: page.status === 'accepted' ? page.value.name : '' };
    } else if (name === 'revoke') {
      bag = { ...bag, revoked: true, shared: false };
    } else if (name === 'delete-account') {
      bag = fields.email === bag.email && bag.email !== ''
        ? { ...bag, deleted: true, route: '/sign-in' }
        : { ...bag, flash: say(bag.locale, 'Type the account email.', 'Digite o e-mail da conta.') };
    } else {
      bag = { ...bag, flash: 'ignored' };
    }
    return html();
  }

  return { html, act };
}
