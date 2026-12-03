import { createCatalog } from './catalog';
import { createOperators } from './operators';
import { callCatalog, showsReveal } from './guards';
import { searchAccounts } from './accounts';
import { confirmTyped } from './confirm';
import { createFeedback } from './feedback';
import { rejectPayout, stepCommission } from './affiliates';
import { queryAudit } from './audit';
import { failedPtax, recordManual, rerun } from './jobs';
import { dashboard } from './dashboard';
import { createTerms } from './terms';
import { resend } from './resend';
import { deleteByTypedEmail } from './deletion';
import { readReveal } from './reveal';
import { renderDesk } from './copy';
import { createNews } from './news';
import { createOperatorDesk } from './session';

export const officePassword = 'demo';

export type Office = {
  html(): string;
  act(name: string): Promise<string>;
};

async function deskReport(): Promise<string> {
  const catalog = createCatalog();
  const guides = [
    { locale: 'en' as const, body: 'English' },
    { locale: 'pt' as const, body: 'Português' },
  ];
  const draft = catalog.saveDraft(guides, 'peptide', { productId: 'sema', halfLife: '2 h' });
  const published = catalog.publish(draft.id);
  const operators = createOperators([{
    id: 'super-1',
    email: 'super@example.com',
    roles: ['super admin'],
    active: true,
  }]);
  operators.invite('editor@example.com');
  const last = operators.removeRole('super-1', 'super admin');
  const finance = await callCatalog('affiliate finance', 'en');
  const accounts = searchAccounts([{ email: 'person@example.com', health: 'private note' }]);
  const feedback = createFeedback([{ id: 'fb-1', state: 'new', note: '' }]);
  feedback.resolve('fb-1', 'answered');
  const news = createNews();
  const item = news.draft();
  const payout = rejectPayout('requested', '');
  const commission = stepCommission('pending', 'approved');
  const audited = queryAudit([
    {
      operatorId: 'super-1', action: 'publish', target: 'sema', at: '2026-11-29T12:00:00.000Z',
    },
    {
      operatorId: 'editor-1', action: 'read', target: 'sema', at: '2026-11-29T12:00:00.000Z',
    },
  ], 'super-1');
  const history = [{ hour: '2026-11-29T12', value: 5.1, source: 'ptax' as const }];
  const kept = failedPtax(history);
  const manual = recordManual([], 5.2, 'source down');
  const counts = dashboard({
    accounts: 2,
    groups: 1,
    active30: 1,
    items: 4,
    protocols: 1,
    confirmedDoses: 3,
    jobFailures: 0,
  });
  const terms = createTerms();
  terms.publish();
  const typed = deleteByTypedEmail({
    typed: 'person@example.com',
    email: 'person@example.com',
    accountId: 'owner-1',
    members: [
      { memberId: 'member-1', accountId: 'owner-1', createdAt: new Date('2026-01-01T00:00:00.000Z') },
    ],
  });
  const masked = readReveal({
    value: 'private note',
    until: new Date('2026-11-29T12:05:00.000Z'),
    now: new Date('2026-11-29T12:06:00.000Z'),
    audit: 'support read',
  });
  let ran = 0;
  const effect = () => {
    ran += 1;
  };
  rerun(false, effect);
  rerun(true, effect);
  return [
    published.published?.state ?? '',
    last,
    finance.code,
    showsReveal('support'),
    accounts[0]?.health ?? '',
    confirmTyped('person@example.com', 'person@example.com'),
    feedback.list()[0]?.state ?? '',
    item.state,
    payout.code,
    commission,
    audited.length,
    kept.length,
    manual.code,
    counts.accounts,
    terms.customerScreen(),
    resend('resend-recovery').sent,
    typed.deletedGroup,
    masked.shown,
    ran,
    renderDesk('pt', 'home', 'Ana'),
  ].join(' ');
}

export function openOffice(): Office {
  const desk = createOperatorDesk({ now: () => new Date('2026-11-29T12:00:00.000Z') });
  let screen: 'sign-in' | 'home' = 'sign-in';
  let log = '';
  let seeded = false;

  function html(): string {
    const label = screen === 'home' ? 'Home' : 'Sign in';
    return [
      '<main data-screen="',
      screen,
      '"><h1>x-nurse backoffice</h1>',
      `<button type="button" data-act="sign-in">${label}</button>`,
      '<button type="button" data-act="run">Run desk</button>',
      `<p data-log="true">${log}</p>`,
      '</main>',
    ].join('');
  }

  return {
    html,
    async act(name: string): Promise<string> {
      if (!seeded) {
        await desk.add({
          id: 'op-1',
          email: 'operator@example.com',
          passwordHash: `hash:${officePassword}`,
          totpSecret: null,
        });
        seeded = true;
      }
      if (name === 'sign-in' && screen === 'sign-in') {
        await desk.signIn('operator@example.com', officePassword);
        screen = desk.screen() === 'home' ? 'home' : 'sign-in';
      } else if (name === 'run') {
        log = await deskReport();
      } else if (name !== 'sign-in') {
        log = 'ignored';
      }
      return html();
    },
  };
}
