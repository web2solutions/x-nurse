import {
  deleteProgressRecord,
  liquidTotal,
  nextInjectionSite,
  openReadyItem,
  reconstituteVial,
  remainingFromEntries,
  saveCompounded,
} from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';
import { saveClientProfile } from './profile';
import { createClientGroup, undoWindow } from './group';
import { acceptMemberInvite, readOwnInventory } from './members';
import { householdCatalog } from './catalog-screen';
import {
  archiveFinished,
  discardFromGrid,
  editRemaining,
  linkableGrid,
  reconstituteSealed,
  recordReadyItem,
  saveDuplicate,
} from './inventory-screen';
import { parseDose } from './quantity';
import {
  closeProtocol,
  dropTime,
  openAnotherCycle,
  reopenProtocol,
  saveItemCycle,
  scheduleWeekly,
} from './protocol-screen';
import {
  confirmDose,
  recordAdHoc,
  recordBatch,
  rejectDose,
  restoreRejected,
  undoDose,
} from './schedule-screen';
import { adjustDose, copyMemberUse, phaseDose } from './uses';
import { attachDayPhoto, photoAngles } from './progress-screen';
import { calibrate, openCurve, showSimulator } from './simulator-screen';
import { deliverAlert, openDay } from './alerts-screen';
import { closeProposal, confirmProposal } from './proposal-screen';
import {
  componentShares,
  cycleDose,
  readCalculation,
  saveCalculation,
  syringeMark,
} from './calculator-screen';
import { compareProducts } from './compare-screen';
import {
  keepRate,
  receiveOrder,
  showCost,
  spending,
} from './order-screen';
import { readNews, saveNews } from './news-screen';
import {
  commissionForSignup,
  openAffiliateLink,
  refuseCoupon,
} from './affiliate-screen';
import { closeLabReading, confirmLabAnalyte } from './lab-screen';
import { checkout, createManyItems } from './free-screen';
import { removeAccount } from './delete-screen';
import { openCalendar, openProtocol } from './public-screen';
import { adherence, confirmSite, initialSites } from './sites';
import { confirmCombinedShot, confirmWindow } from './windows';
import type { AppRoute } from './routes';

export const routeRun = 'run';

const phases = [
  { dose: '0.25 mg', endAfterDoses: 4, endOn: null },
  { dose: '0.5 mg', endAfterDoses: null, endOn: '2026-12-31' },
];

async function runHome(locale: Locale): Promise<string> {
  const many = await createManyItems(21, locale);
  const pay = checkout(locale);
  return `${many.created} ${pay.code} ${showSimulator(locale).notice}`;
}

async function runProfile(locale: Locale): Promise<string> {
  const saved = await saveClientProfile({
    displayName: 'Ana',
    email: 'person@example.com',
    phone: '555',
    weight: 80,
    height: '170',
    biologicalSex: 'female',
    dateOfBirth: '1990-01-01',
    activityLevel: 'moderate',
    trainingType: 'strength',
    goals: 'fit',
    healthNotes: 'note',
  }, locale);
  const refused = await saveClientProfile({
    displayName: 'Ana',
    email: 'person@example.com',
    phone: '555',
    weight: 80,
    height: '170',
    biologicalSex: 'female',
    dateOfBirth: '1990-01-01',
    activityLevel: 'moderate',
    trainingType: 'strength',
    goals: 'x'.repeat(501),
    healthNotes: 'note',
  }, locale);
  return `${saved.saved?.weight ?? 0} ${refused.error?.code ?? ''}`;
}

function runGroup(): string {
  const dose = {
    id: 'dose-1',
    state: 'pending' as const,
    origin: null,
    windowEnded: true,
    quantity: 0.5,
  };
  const group = createClientGroup('UTC');
  group.setTimeZone('America/Sao_Paulo');
  const day = group.localDay(new Date('2026-11-29T02:30:00.000Z'));
  const manual = group.closeWindow([dose], 10);
  group.setMode('assume');
  const assumed = group.closeWindow([dose], 10);
  const taken = assumed.doses[0];
  const undone = taken ? undoWindow(taken, assumed.stock) : { status: 'rejected' as const };
  const restored = 'stock' in undone ? undone.stock : 'rejected';
  const blocked = undoWindow(dose, 10);
  const blockedLabel = 'stock' in blocked ? String(blocked.stock) : 'rejected';
  return `${day} ${manual.stock} ${assumed.stock} ${restored} ${blockedLabel}`;
}

async function runMembers(locale: Locale): Promise<string> {
  const linked = await acceptMemberInvite(
    { id: 'inv-1', status: 'open' },
    { memberId: 'member-2', accountId: 'account-2' },
    locale,
  );
  const hidden = await readOwnInventory('account-2', 'account-1', 'item-1', locale);
  return `${linked.linked?.memberId ?? ''} ${hidden.code ?? 'visible'}`;
}

function runCatalog(): string {
  const view = householdCatalog('group-a', [
    {
      id: 'sema', name: 'Sema', compounded: false, groupId: null,
    },
    {
      id: 'mine', name: 'Mine', compounded: true, groupId: 'group-a',
    },
    {
      id: 'theirs', name: 'Theirs', compounded: true, groupId: 'group-b',
    },
  ]);
  const compound = saveCompounded({
    groupId: 'group-a',
    name: 'Blend',
    components: [
      { name: 'a', quantity: 2, unit: 'mg' },
      { name: 'b', quantity: 1, unit: 'mg' },
    ],
  });
  return `${view.products.map((product) => product.id).join(' ')} ${compound.components.length}`;
}

async function runInventory(locale: Locale): Promise<string> {
  const mixed = await reconstituteSealed('vial-1', 2, locale);
  const refused = await reconstituteSealed('vial-1', 0, locale);
  const concentration = mixed.state === 'in use' ? 10 / 2 : 0;
  const links = linkableGrid([
    {
      id: 'sealed', state: 'sealed', expired: false, remaining: 10,
    },
    {
      id: 'open', state: 'in use', expired: false, remaining: 10,
    },
    {
      id: 'empty', state: 'in use', expired: false, remaining: 0,
    },
  ]).map((item) => item.id).join(' ');
  const archived = archiveFinished({ id: 'vial-1', history: ['used'] });
  const discarded = await discardFromGrid({
    itemId: 'vial-1',
    state: 'in use',
    history: ['used'],
  });
  const duplicate = saveDuplicate(true, { sourceId: 'vial-1', name: 'Morning' });
  const edit = editRemaining(locale);
  const ready = await recordReadyItem('Bacteriostatic', locale);
  const dose = parseDose('1,5', locale);
  const vial = reconstituteVial({
    totalMg: 10,
    volumeMl: 2,
    reconstitutedShelfDays: 60,
    localDay: '2026-11-29',
  });
  const readyItem = openReadyItem({
    reconstitutedShelfDays: 60,
    localDay: '2026-11-29',
    opened: false,
  });
  const liquid = liquidTotal(5, 2);
  const left = remainingFromEntries(10, [{ quantity: 0.4 }, { quantity: 0.6 }]);
  return [
    mixed.state,
    refused.code,
    concentration,
    links,
    archived.state,
    discarded.history.join(','),
    duplicate.code,
    edit.code,
    ready.name,
    dose.value,
    vial.concentration,
    vial.expiry,
    vial.history[0]?.quantity,
    readyItem.state,
    liquid.total,
    left,
  ].join(' ');
}

async function runProtocol(locale: Locale): Promise<string> {
  const missing = await scheduleWeekly([], locale);
  const scheduled = await scheduleWeekly(['monday'], locale);
  const completed = closeProtocol('2026-11-29');
  const resumed = reopenProtocol({ state: 'paused', endDate: null });
  const times = dropTime(['08:00', '20:00'], '20:00');
  const created = saveItemCycle(null, {
    substanceId: 'sema',
    memberId: 'member-1',
    linkedProtocolId: null,
    suggestedDose: '0.25 mg',
  });
  const linked = saveItemCycle(null, {
    substanceId: 'sema',
    memberId: 'member-1',
    linkedProtocolId: 'protocol-1',
    suggestedDose: '0.25 mg',
  });
  const second = await openAnotherCycle({
    substanceId: 'sema',
    memberId: 'member-1',
    state: 'active',
    path: 'protocol',
  }, { substanceId: 'sema', memberId: 'member-1' }, locale);
  return [
    missing.code,
    scheduled.scheduled,
    completed.state,
    completed.endDate,
    resumed.state,
    times.join(','),
    created.dose,
    linked.linked,
    second.code,
  ].join(' ');
}

async function runSchedule(locale: Locale): Promise<string> {
  const confirmed = await confirmDose(10, 0.5, locale);
  const undone = await undoDose({ doseId: 'dose-1' }, confirmed.remaining, 0.5, locale);
  const rejected = await rejectDose(10);
  const restored = restoreRejected();
  const extra = recordAdHoc(10, 0.5);
  const batch = recordBatch(10, [0.2, 0.3], 0.5);
  const phase = phaseDose(phases, 1, '2026-11-29');
  const current = { memberId: 'member-1', dose: '0.5 mg', frequency: 'weekly' };
  const adjusted = adjustDose(current, '0.25 mg', '2026-11-30');
  const copied = copyMemberUse(current, 'member-2', '0.25 mg');
  return [
    confirmed.remaining,
    undone.remaining,
    undone.state,
    rejected.deducted,
    restored.state,
    extra.pendingRequired,
    batch.today,
    phase,
    adjusted.reason,
    copied[1]?.dose,
  ].join(' ');
}

async function runProgress(): Promise<string> {
  const photo = await attachDayPhoto(80, 'front');
  const kept = deleteProgressRecord([
    { id: 'day-1', photos: ['front'] },
    { id: 'day-2', photos: ['side'] },
  ], 'day-1');
  return `${photo.weight} ${photoAngles.join(' ')} ${kept[0]?.id ?? ''}`;
}

function runSimulator(locale: Locale): string {
  const curve = openCurve([
    { substanceId: 'sema', active: true, halfLife: '7 d' },
    { substanceId: 'b12', active: true, halfLife: null },
  ]);
  const point = calibrate({
    value: 650,
    collectedOn: '2026-11-20',
    dosesBefore: 0,
    cycleAverage: 500,
  });
  const view = showSimulator(locale);
  return `${view.notice} ${curve.included.join(',')} ${curve.excluded[0]?.reason ?? ''} ${point.recommendation} ${point.model}`;
}

function runFeed(): string {
  const facts = openDay([
    { kind: 'reconstituted', localDay: '2026-11-29' },
    { kind: 'dose confirmed', localDay: '2026-11-29' },
    { kind: 'protocol activated', localDay: '2026-11-29' },
  ], '2026-11-29');
  const quiet = deliverAlert(
    { enabled: true, windowStart: '08:00', windowEnd: '21:00' },
    '22:30',
    [{ token: 'web-1', platform: 'web' }],
  );
  const sent = deliverAlert(
    { enabled: true, windowStart: '08:00', windowEnd: '21:00' },
    '09:00',
    [{ token: 'web-1', platform: 'web' }],
  );
  return `${facts.length} ${quiet.delivered.length} ${sent.delivered.join(',')}`;
}

async function runProposal(locale: Locale): Promise<string> {
  const closed = await closeProposal('text', locale);
  const saved = await confirmProposal('label', locale);
  return `${closed.protocols.length} ${closed.code} ${saved.saved}`;
}

function runCalculator(): string {
  const saved = saveCalculation('account-1', 'morning', syringeMark(5, 0.5));
  const shares = componentShares([
    { name: 'a', mass: 2 },
    { name: 'b', mass: 1 },
    { name: 'c', mass: 1 },
  ], 'a', 5);
  const again = readCalculation([saved], 'account-1', 'morning');
  return `${cycleDose('5 g')} ${saved.syringeUnits} ${shares.total} ${again?.name ?? ''}`;
}

function runCompare(): string {
  const view = compareProducts(
    { id: 'sema', name: 'Sema' },
    { id: 'b12', name: 'B12' },
    ['sema'],
  );
  return view.products.map((product) => `${product.name}:${product.inInventory}`).join(' ');
}

function runOrders(): string {
  const received = receiveOrder({ id: 'order-1', state: 'open', usd: 10 });
  const cancelled = receiveOrder({ id: 'order-2', state: 'cancelled', usd: 4 });
  const history = [{ hour: '2026-11-29T12', value: 5.1, source: 'ptax' as const }];
  const cost = showCost(10, history);
  const kept = keepRate(history, '2026-11-29T13');
  const totals = spending([
    { at: '2026-11-02', usd: 10 },
    { at: '2026-11-20', usd: 4 },
    { at: '2026-12-01', usd: 6 },
  ], '2026-11', '2026');
  return `${received.inventory?.state ?? ''} ${cancelled.inventory ?? 'none'} ${cost.usd} ${cost.brl} ${kept.length} ${totals.month} ${totals.year}`;
}

async function runNews(locale: Locale): Promise<string> {
  const saved = await saveNews({
    title: 'Study',
    date: '2026-11-29',
    source: 'Desk',
    summary: 'Summary',
    destination: 'public',
  }, locale);
  const feed = readNews([{
    title: saved.saved?.title ?? '',
    date: '2026-11-29',
    source: 'Desk',
    summary: 'Summary',
    destination: 'public',
  }]);
  const row = feed[0];
  const leaked = row && 'destination' in row ? 'leak' : 'public';
  return `${saved.saved?.title ?? ''} ${leaked}`;
}

function runAffiliate(locale: Locale): string {
  const clicks = openAffiliateLink([], 'code-1');
  return `${clicks.join(',')} ${commissionForSignup(true)} ${refuseCoupon(locale)}`;
}

async function runLab(locale: Locale): Promise<string> {
  const closed = await closeLabReading(locale);
  const saved = await confirmLabAnalyte('650', 'ng/dL', locale);
  return `${closed.saved} ${closed.code} ${saved.saved?.value ?? ''} ${saved.saved?.unit ?? ''} ${saved.recommendation}`;
}

function runAccount(): string {
  const passed = removeAccount('owner-1', [
    { memberId: 'member-1', accountId: 'owner-1', createdAt: new Date('2026-01-01T00:00:00.000Z') },
    { memberId: 'member-2', accountId: 'owner-2', createdAt: new Date('2026-02-01T00:00:00.000Z') },
  ], []);
  const gone = removeAccount('owner-1', [
    { memberId: 'member-1', accountId: 'owner-1', createdAt: new Date('2026-01-01T00:00:00.000Z') },
  ], []);
  return `${passed.ownerId} ${passed.deletedGroup} ${gone.deletedGroup}`;
}

function runPublic(): string {
  const open = openProtocol({ revoked: false, name: 'Sema', substances: ['sema'] });
  const shut = openProtocol({ revoked: true, name: 'Sema', substances: ['sema'] });
  const feed = openCalendar(false, [{
    time: '08:00',
    substance: 'Sema',
    dose: '0.5 mg',
    member: 'Ana',
  }]);
  const dead = openCalendar(true, []);
  const sites = confirmSite('thigh left', 'deltoid right', [...initialSites]);
  const suggested = nextInjectionSite([...initialSites], 'abdomen left');
  const score = adherence(3, 1, 1);
  const windowDoses = [
    {
      id: '1', product: 'Sema', quantity: 0.5, state: 'pending' as const,
    },
    {
      id: '2', product: 'B12', quantity: 1, state: 'pending' as const,
    },
    {
      id: '3', product: 'Supply', quantity: 1, state: 'pending' as const,
    },
  ];
  const taken = confirmWindow(windowDoses);
  const shot = confirmCombinedShot(windowDoses.slice(0, 2), 'thigh left', 'morning');
  return [
    open?.name ?? '',
    shut ?? 'revoked',
    feed?.includes('Ana') ? 'calendar' : '',
    dead ?? 'stopped',
    sites.length,
    suggested,
    score.percent,
    taken.every((dose) => dose.state === 'taken'),
    shot.entries.every((entry) => entry.site === 'thigh left'),
    shot.deducted,
  ].join(' ');
}

const runners: Record<AppRoute, (locale: Locale) => Promise<string>> = {
  '/sign-in': async () => 'gate sign-in',
  '/confirm-email': async () => 'gate confirm-email',
  '/home': runHome,
  '/profile': runProfile,
  '/group': async () => runGroup(),
  '/members': runMembers,
  '/catalog': async () => runCatalog(),
  '/inventory': runInventory,
  '/protocol': runProtocol,
  '/schedule': runSchedule,
  '/progress': async () => runProgress(),
  '/simulator': async (locale) => runSimulator(locale),
  '/feed': async () => runFeed(),
  '/proposal': runProposal,
  '/calculator': async () => runCalculator(),
  '/compare': async () => runCompare(),
  '/orders': async () => runOrders(),
  '/news': runNews,
  '/affiliate': async (locale) => runAffiliate(locale),
  '/lab': runLab,
  '/account': async () => runAccount(),
  '/public': async () => runPublic(),
};

export async function runRoute(route: AppRoute, locale: Locale): Promise<string> {
  return runners[route](locale);
}
