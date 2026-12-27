import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import {
  act, createElement, useEffect, type ReactElement, type ReactNode,
} from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiClient } from '@x-nurse/contracts';
import acceptWrite from '../../../tools/test-coverage/office-write';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { LanguageProvider } from './language';
import { OfficeSessionProvider, useOfficeSession } from './session';
import { AffiliatesPage } from './pages/affiliates';
import { AuditPage } from './pages/audit';
import { GroupProductReview } from './pages/catalog';
import { CatalogDomainPage } from './pages/catalog-domain';
import { EditorialPage } from './pages/editorial';
import { OperatorsPage } from './pages/operators';
import { LegalPage } from './pages/legal';
import { ProductEditorPage } from './pages/product-editor';
import { RecommendationForm } from './pages/recommendation-form';
import { TrainingExercisesPage } from './pages/training';
import { OfficeShell } from './shell';
import { officeToasts } from './toasts';

const product = '00000000-0000-4000-8000-000000000806';
const citation = '00000000-0000-4000-8000-0000000000f3';
const supply = '00000000-0000-4000-8000-000000000818';
const expired = { token: 'expired' };
const support = { role: 'support' as const, token: '', email: 'support@example.test' };
const recommendation = {
  textPt: 'Descrição da observação editorial.',
  textEn: 'Description of the editorial observation.',
  populationPt: 'Adultos do estudo',
  populationEn: 'Study adults',
  evidenceKindPt: 'Observacional',
  evidenceKindEn: 'Observational',
  citationId: null,
};
const api = new LiveCoverageApi();
const client = new ApiClient('', (input, init) => fetch(input, init));
const id = (name: string) => `[data-testid="${name}"]`;
type Profile = { role?: 'super admin' | 'support'; token?: string | null; email?: string };

function Operator({
  children, role = 'super admin', token = api.operatorToken, email = 'root@example.test',
}: Profile & { children?: ReactNode }) {
  const { session, start } = useOfficeSession();
  useEffect(() => {
    if (token === null) return;
    start({
      status: 'signed_in',
      token,
      email,
      roles: [role],
    });
  }, [email, role, start, token]);
  return token === null || session ? children : null;
}

async function enrollSupport(email: string) {
  const password = 'long operator password';
  const invitation = await client.adminInviteOperator(api.operatorToken, {
    email, roles: ['support'],
  });
  if (!invitation.mailSent) throw new Error('Missing support invitation.');
  await client.acceptOperatorInvite(api.inviteToken(), password);
  const challenge = await client.adminSignIn({ email, password });
  if (challenge.status !== 'enroll') throw new Error('Missing enrollment challenge.');
  const code = LiveCoverageApi.totp(challenge.secret);
  const session = await client.adminEnroll(challenge.ticket, code);
  return session.token;
}

async function visit(
  path: string,
  page: ReactElement,
  exercise: (host: HTMLElement) => Promise<void>,
  profile?: Profile,
) {
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const router = createMemoryRouter([
    { path: '/catalogo/:id', element: page },
    { path: '*', element: page },
  ], { initialEntries: [path] });
  try {
    await act(async () => {
      root.render(createElement(LanguageProvider, null, createElement(
        OfficeSessionProvider,
        null,
        createElement(Operator, profile, createElement(RouterProvider, { router })),
      )));
    });
    await exercise(host);
  } finally {
    await act(async () => root.unmount());
    router.dispose();
    host.remove();
  }
}

function control(host: HTMLElement, selector: string): HTMLElement {
  const element = host.querySelector(selector);
  if (!(element instanceof HTMLElement)) throw new Error(`Missing control ${selector}`);
  return element;
}

function field(host: HTMLElement, selector: string) {
  const element = control(host, selector);
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    throw new Error(`Not a text field: ${selector}`);
  }
  return element;
}

async function enter(host: HTMLElement, selector: string, value: string) {
  await act(async () => FrontEndCoverage.writeField(field(host, selector), value));
}

async function untilRemoved(
  host: HTMLElement,
  selector: string,
  start = Date.now(),
): Promise<void> {
  if (!host.querySelector(selector)) return;
  if (Date.now() - start >= 10000) throw new Error(`Still displayed: ${selector}`);
  await act(async () => FrontEndCoverage.pause(50));
  await untilRemoved(host, selector, start);
}

async function click(host: HTMLElement, selector: string) {
  const target = control(host, selector);
  expect(target.hasAttribute('disabled')).toBe(false);
  await act(async () => target.click());
}

async function press(host: HTMLElement, label: string) {
  const target = [...host.querySelectorAll('button')]
    .find((node) => node.textContent?.trim() === label);
  if (!target) throw new Error(`No button named ${label}`);
  expect(target.disabled).toBe(false);
  await act(async () => target.click());
}

const dialog = 'div[role="dialog"]';
const waitFor = (host: HTMLElement, selector: string) => (
  FrontEndCoverage.waitUntilSelector(host, act, selector, 10000)
);
const waitText = (host: HTMLElement, pattern: RegExp) => (
  FrontEndCoverage.waitUntilText(host, act, pattern, 10000)
);

// Send a stale bearer to the real server without ending the suite's operator session.
async function staleSession(exercise: () => Promise<void>, readsOnly = false) {
  const send = globalThis.fetch;
  const request = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (readsOnly && (init?.method ?? 'GET') !== 'GET') return send(input, init);
    const headers = new Headers(init?.headers);
    headers.set('authorization', 'Bearer expired');
    return send(input, { ...init, headers });
  };
  try {
    globalThis.fetch = Object.assign(request, { preconnect: send.preconnect });
    await exercise();
  } finally {
    globalThis.fetch = send;
  }
}

describe('024/AC-006.2 catalog and office recovery on the isolated API', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    await api.seedProductEvidence();
    api.connectBrowser();
    support.token = await enrollSupport(support.email);
  }, 300_000);

  afterAll(async () => api.stop());

  test('003/FR-006 FR-031 an expired session exposes neither the catalog nor the review queue', async () => {
    await visit('/farmacologia/blends', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Sua sessão terminou/u);
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(host.querySelector(id('review-row'))).toBeNull();
      expect(host.textContent).not.toContain('TB-500');
    }, expired);
    await visit(`/catalogo/${product}`, createElement(ProductEditorPage), async (host) => {
      await waitText(host, /Sua sessão terminou/u);
      expect(host.querySelector('form')).toBeNull();
      expect(host.querySelector(id('product-provenance'))).toBeNull();
    }, expired);
  });

  test('003/FR-006 losing the session during a review keeps the formula private and pending', async () => {
    const before = await client.adminGroupProducts(api.operatorToken);
    expect(before).toHaveLength(1);
    await visit('/farmacologia/blends', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, id('review-approve'));
      // The list still loading would show the same message before the review is refused.
      await FrontEndCoverage.waitUntilSettled(host, act);
      await staleSession(async () => {
        await click(host, id('review-approve'));
        await acceptWrite();
        await waitText(host, /Sua sessão terminou/u);
        // The refusal must finish before the button is free for the next decision.
        await FrontEndCoverage.waitUntilSettled(host, act);
      });
      expect(await client.adminGroupProducts(api.operatorToken)).toEqual(before);
      expect(control(host, id('review-approve')).hasAttribute('disabled')).toBe(false);
      await click(host, id('review-keep-private'));
      await acceptWrite();
      await untilRemoved(host, id('review-row'));
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(await client.adminGroupProducts(api.operatorToken)).toHaveLength(0);
    });
  });

  test('003/AC-031.2 a refused source decision cannot replace the selected product name', async () => {
    const token = api.operatorToken;
    const before = await client.adminProductProvenance(token, product);
    await visit(`/catalogo/${product}`, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, '[role="tab"]');
      await press(host, 'Proveniência');
      await waitText(host, /Dois valores gravados em Nome/u);
      const row = [...host.querySelectorAll<HTMLElement>(id('provenance-value'))]
        .find((one) => one.textContent?.includes('src-b'));
      if (!row) throw new Error('Missing competing imported value.');
      await press(row, 'Usar este valor');
      await staleSession(async () => {
        await press(control(host, dialog), 'Confirmar o valor');
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(row.textContent).toContain('outra fonte');
      expect(await client.adminProductProvenance(token, product)).toEqual(before);
      expect((await client.adminProduct(token, product)).name).toBe('TB-500');
      await press(host, 'Arquivar');
      const target = control(host, `${dialog} label span`).textContent;
      if (!target) throw new Error('Missing archive confirmation target.');
      await enter(host, `${dialog} input`, target);
      await staleSession(async () => {
        await press(control(host, dialog), 'Arquivar');
        await untilRemoved(host, dialog);
        await waitText(host, /Sua sessão terminou/u);
      });
      expect((await client.adminProduct(token, product)).lifecycle).toBe('published');
    });
  });

  test('005/FR-026 article recommendations survive failed saves and removals', async () => {
    const token = api.operatorToken;
    const [article] = await client.adminEditorial(token, 'article');
    if (!article) throw new Error('Missing article.');
    const owner = { kind: 'article' as const, id: article.id, name: article.slug };
    const read = async () => (
      (await client.adminArticleRecommendations(token, owner.id)).recommendations
    );
    await visit('/artigos', createElement(RecommendationForm, { owner }), async (host) => {
      await enter(host, '[name="textPt"]', recommendation.textPt);
      await enter(host, '[name="textEn"]', recommendation.textEn);
      await enter(host, '[name="populationPt"]', recommendation.populationPt);
      await enter(host, '[name="populationEn"]', recommendation.populationEn);
      await enter(host, '[name="evidenceKindPt"]', recommendation.evidenceKindPt);
      await enter(host, '[name="evidenceKindEn"]', recommendation.evidenceKindEn);
      await staleSession(async () => {
        await press(host, 'Salvar recomendação');
        await acceptWrite();
        await waitText(host, /A recomendação não foi salva/u);
      });
      expect(await read()).toHaveLength(0);
      expect(field(host, '[name="textPt"]').value).toBe(recommendation.textPt);
      await press(host, 'Salvar recomendação');
      await acceptWrite();
      await waitText(host, /Sem publicação ligada/u);
      const saved = await read();
      expect(saved).toHaveLength(1);
      expect(saved[0]?.textEn).toBe(recommendation.textEn);
      await staleSession(async () => {
        await press(host, 'Remover');
        await acceptWrite(true);
        await waitText(host, /A recomendação não foi removida/u);
      });
      expect(await read()).toEqual(saved);
      await press(host, 'Remover');
      await acceptWrite(true);
      await untilRemoved(host, '[aria-label="Remover recomendação"]');
      expect(host.querySelector('[role="alert"]')).toBeNull();
      expect(await read()).toHaveLength(0);
    });
  });

  test('005/FR-026 community evidence cannot substitute for a publication', async () => {
    const token = api.operatorToken;
    await expect(client.adminSaveProductRecommendation(token, product, {
      ...recommendation, citationId: citation,
    })).rejects.toMatchObject({ status: 400, code: 'missing-link' });
    const after = await client.adminProductRecommendations(token, product);
    expect(after.recommendations).toHaveLength(0);
    expect(after.citations.find((one) => one.id === citation)?.title)
      .toBe('Referência editorial de teste');
    const saved = await client.adminSaveProductRecommendation(token, supply, recommendation);
    try {
      await visit(`/catalogo/${supply}`, createElement(ProductEditorPage), async (host) => {
        await waitText(host, /Sem publicação ligada/u);
        await press(host, 'Publicar');
        await press(control(host, dialog), 'Publicar no site');
        await waitText(host, /publicação da recomendação/u);
        expect(host.querySelector(id('site-refresh-pending'))).toBeNull();
        expect(host.querySelector('[aria-label="Remover recomendação"]')).not.toBeNull();
        expect(host.textContent).toContain('Recomendações clínicas');
      });
    } finally {
      await client.adminDeleteProductRecommendation(token, supply, saved.id);
    }
  });

  test('003/FR-031 confirmation survives a failed read and is visible after reopening', async () => {
    const path = `/catalogo/${product}`;
    await visit(path, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, '[role="tab"]');
      await press(host, 'Proveniência');
      await waitText(host, /Dois valores gravados em Nome/u);
      const row = [...host.querySelectorAll<HTMLElement>(id('provenance-value'))]
        .find((one) => one.textContent?.includes('src-b'));
      if (!row) throw new Error('Missing competing imported value.');
      await press(row, 'Usar este valor');
      await staleSession(async () => {
        await press(control(host, dialog), 'Confirmar o valor');
        await waitText(host, /Sua sessão terminou/u);
      }, true);
      expect(row.textContent).toContain('em uso · confirmado');
      expect((await client.adminProduct(api.operatorToken, product)).name).toBe('TB-500 revisto');
    });
    await visit(path, createElement(ProductEditorPage), async (host) => {
      await waitText(host, /Seu papel lê o catálogo/u);
      expect(field(host, 'input[name="name"]').value).toBe('TB-500 revisto');
      expect(control(host, 'fieldset').hasAttribute('disabled')).toBe(true);
      expect(host.querySelector('[aria-label^="Publicar "]')).toBeNull();
    }, support);
  });

  test('003/FR-010 editorial support reads history but cannot change or restore a publication', async () => {
    const news = () => createElement(EditorialPage, { kind: 'news' });
    const row = id('editorial-row-noticia-cobertura');
    await visit('/noticias', news(), async (host) => {
      await waitText(host, /Sua sessão terminou/u);
      expect(host.querySelector(row)).toBeNull();
    }, expired);
    await visit('/noticias', news(), async (host) => {
      await waitFor(host, row);
      expect(host.textContent).not.toContain('Nova notícia');
      await click(host, row);
      await waitFor(host, id('editorial-history-list'));
      const detail = control(host, id('editorial-editor'));
      expect(detail.textContent).toContain('Notícia de cobertura');
      expect(detail.textContent).not.toContain('Salvar rascunho');
      expect(detail.querySelector('[aria-label^="Restaurar"]')).toBeNull();
    }, support);
    await visit('/noticias', news(), async (host) => {
      await waitFor(host, row);
      await staleSession(async () => {
        await click(host, row);
        await FrontEndCoverage.waitUntilSettled(host, act);
      });
      expect(host.querySelector(id('editorial-history-list'))).toBeNull();
      expect(field(host, 'input[lang="pt"]').value).toBe('Notícia de cobertura');
    });
  });

  test('003/FR-024 a refused publication preserves the legal draft and version history', async () => {
    const read = () => client.adminLegal(api.operatorToken);
    const before = await read();
    await visit('/termos', createElement(LegalPage), async (host) => {
      await waitText(host, /Sua sessão terminou/u);
      expect(host.querySelector(id('legal-history-list'))).toBeNull();
      expect(field(host, 'textarea[lang="pt"]').value).toBe('');
    }, expired);
    await visit('/termos', createElement(LegalPage), async (host) => {
      await waitFor(host, id('legal-current'));
      const textPt = 'O titular pode exportar o histórico.';
      await enter(host, 'textarea[lang="pt"]', textPt);
      await enter(host, 'textarea[lang="en"]', 'The account owner can export the history.');
      await press(host, 'Publicar nova versão');
      await staleSession(async () => {
        await press(control(host, dialog), 'Publicar');
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(field(host, 'textarea[lang="pt"]').value).toBe(textPt);
      expect(host.querySelector(id('site-refresh-pending'))).toBeNull();
      expect(await read()).toEqual(before);
    });
  });

  test('007/FR-013 a failed exercise retirement preserves the active exercise for retry', async () => {
    const page = () => createElement(TrainingExercisesPage);
    const token = api.operatorToken;
    const rows = () => client.adminTrainingExercises(token);
    const exercise = (await rows()).find((item) => item.name === 'Supino reto');
    if (!exercise) throw new Error('Missing training exercise.');
    const row = id(`admin-exercise-${exercise.id}`);
    await visit('/medicina-esportiva/exercicios', page(), async (host) => {
      await waitText(host, /Sua sessão terminou/u);
      expect(host.querySelector(row)).toBeNull();
    }, expired);
    await visit('/medicina-esportiva/exercicios', page(), async (host) => {
      await waitFor(host, row);
      expect(control(host, id('training-read-only')).textContent).toContain('não os altera');
      await click(host, `${row} button[aria-label="Abrir linha"]`);
      await press(host, 'Edição');
      expect(field(host, id(`muscle-${exercise.id}`)).readOnly).toBe(true);
      await press(host, 'Lançamento');
      await waitFor(host, id('launch-state'));
      expect(host.querySelector(id('launch-toggle'))).toBeNull();
      expect(host.querySelector(id(`retire-exercise-${exercise.id}`))).toBeNull();
    }, support);
    await visit('/medicina-esportiva/exercicios', page(), async (host) => {
      await waitFor(host, row);
      await click(host, `${row} button[aria-label="Abrir linha"]`);
      await press(host, 'Edição');
      const retire = id(`retire-exercise-${exercise.id}`);
      await staleSession(async () => {
        await click(host, retire);
        await acceptWrite(true);
        await waitText(host, /Sua sessão terminou/u);
      });
      expect((await rows()).find((one) => one.id === exercise.id)?.retiredAt).toBeNull();
      await click(host, retire);
      await acceptWrite(true);
      await untilRemoved(host, retire);
      expect(host.querySelector(row)).toBeNull();
      expect((await rows()).some((one) => one.id === exercise.id)).toBe(false);
    });
  });

  test('003/FR-018 audit refusals do not leak records or trigger a CSV export', async () => {
    const page = () => createElement(AuditPage);
    await visit('/auditoria', page(), async (host) => {
      await waitText(host, /Sua sessão terminou/u);
      expect(host.querySelector('tr.cursor-pointer')).toBeNull();
      expect(host.querySelector(id('audit-justification'))).toBeNull();
    }, expired);
    await visit('/auditoria', page(), async (host) => {
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(host.querySelector('[placeholder="e-mail do operador"]')).toBeNull();
      await staleSession(async () => {
        await press(host, 'Exportar');
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(host.querySelector('a[download]')).toBeNull();
      const button = [...host.querySelectorAll('button')]
        .find((entry) => entry.textContent?.trim() === 'Exportar');
      expect(button?.disabled).toBe(false);
    }, support);
  });

  test('003/FR-018 the audit detail ties a manual rate to its original justification', async () => {
    const reason = 'Revisão de fechamento após indisponibilidade do câmbio.';
    await client.adminSetManualRate(api.operatorToken, { rate: 5.1, reason });
    await visit('/auditoria', createElement(AuditPage), async (host) => {
      await waitText(host, /rate:.*:manual/u);
      const row = [...host.querySelectorAll('tr')].find((one) => one.textContent?.includes(':manual'));
      if (!row) throw new Error('Missing rate audit entry.');
      await press(row, 'Detalhes');
      await waitFor(host, id('audit-justification'));
      expect(control(host, id('audit-justification')).textContent).toBe(reason);
      expect(control(host, id('audit-correlation')).textContent).toMatch(/\S/u);
    });
  });

  test('003/FR-016 a rejected affiliate edit preserves the commission and the proposed amount', async () => {
    const page = () => createElement(AffiliatesPage);
    const row = id('affiliate-row-coverage-aff');
    await visit('/afiliados', page(), async (host) => {
      await waitText(host, /Sua sessão terminou/u);
      expect(host.querySelector(row)).toBeNull();
    }, expired);
    const before = await client.adminAffiliates(api.operatorToken);
    await visit('/afiliados', page(), async (host) => {
      await waitFor(host, row);
      const setting = control(host, id('commission-setting'));
      await enter(setting, 'input', '41,26');
      await staleSession(async () => {
        await click(setting, 'button[type="submit"]');
        await acceptWrite();
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(field(setting, 'input').value).toBe('41,26');
      expect(await client.adminAffiliates(api.operatorToken)).toEqual(before);
      await staleSession(async () => {
        await click(host, row);
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(host.querySelector(id('affiliate-detail'))).toBeNull();
    });
  });

  test('003/FR-017 payout refusal closes confirmation but does not discard a commission draft', async () => {
    const token = api.operatorToken;
    const [item] = (await client.adminAffiliates(token)).affiliates;
    if (!item) throw new Error('Missing affiliate.');
    const before = await client.adminAffiliate(token, item.id);
    await visit('/afiliados', createElement(AffiliatesPage), async (host) => {
      const row = id('affiliate-row-coverage-aff');
      const detail = id('affiliate-detail');
      await waitFor(host, row);
      const setting = control(host, id('commission-setting'));
      await enter(setting, 'input', '8,75');
      await click(host, row);
      await waitFor(host, detail);
      const drawer = control(host, detail);
      const reject = async () => {
        await press(drawer, 'Rejeitar');
        const confirm = control(host, dialog);
        await enter(confirm, 'textarea', 'Dados bancários divergentes.');
        await click(confirm, 'button[type="submit"]');
        await untilRemoved(host, dialog);
      };
      await staleSession(async () => {
        await reject();
        await waitText(drawer, /Sua sessão terminou/u);
      });
      expect(await client.adminAffiliate(token, item.id)).toEqual(before);
      await reject();
      await waitText(drawer, /Motivo: Dados bancários divergentes/u);
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(field(setting, 'input').value).toBe('8,75');
      expect((await client.adminAffiliate(token, item.id)).payouts).not.toEqual(before.payouts);
    });
  });

  test('003/FR-004 retry an invitation without sending another link on a failed resend', async () => {
    const token = api.operatorToken;
    const invitee = 'reviewer@example.test';
    const page = () => createElement(OperatorsPage);
    await visit('/operadores', page(), async (host) => {
      await waitText(host, /Sua sessão terminou/u);
      expect(host.querySelector(id('operator-row-root@example.test'))).toBeNull();
    }, expired);
    await visit('/operadores', page(), async (host) => {
      await waitFor(host, id('operator-row-root@example.test'));
      await press(host, 'Convidar operador');
      const panel = control(host, id('invite-drawer'));
      await enter(panel, 'input[name="email"]', invitee);
      const submit = 'button[type="submit"]';
      await staleSession(async () => {
        await click(panel, submit);
        await acceptWrite();
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(field(panel, 'input[name="email"]').value).toBe(invitee);
      const rows = () => client.adminOperators(token);
      expect((await rows()).some((one) => one.email === invitee)).toBe(false);
      await click(panel, submit);
      await acceptWrite();
      const row = id(`operator-row-${invitee}`);
      await waitFor(host, row);
      const original = api.inviteToken();
      await click(host, row);
      const detail = control(host, id('operator-detail'));
      await staleSession(async () => {
        await press(detail, 'Reenviar convite');
        await acceptWrite();
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(api.inviteToken()).toBe(original);
      expect((await rows()).find((one) => one.email === invitee)?.status).toBe('invited');
    });
  });

  test('003/AC-002.3 route checks clear a rejected session and show a fresh sign-in prompt', async () => {
    const shell = () => createElement(OfficeShell);
    const signedOut = { token: null };
    await visit('/termos', shell(), async (host) => {
      expect(host.querySelector(id('session-countdown'))).toBeNull();
      expect(host.querySelector(id('legal-current'))).toBeNull();
      expect(host.textContent).toContain('Ir para o painel');
    }, signedOut);
    await visit('/termos', shell(), async (host) => {
      await untilRemoved(host, '[aria-label="Sair"]');
      expect(host.querySelector(id('operator-roles'))).toBeNull();
      const notice = officeToasts.snapshot().at(-1);
      expect(notice).toMatchObject({
        tone: 'failure',
        title: 'Sessão encerrada após 30 minutos sem ação.',
        description: 'Entre novamente para continuar.',
      });
      if (notice) officeToasts.dismiss(notice.id);
    }, expired);
  });

  test('003/FR-002 explicit sign-out revokes only that session and leaves a distinct notice', async () => {
    const email = 'signout@example.test';
    const token = await enrollSupport(email);
    const profile = { ...support, email, token };
    await visit('/termos', createElement(OfficeShell), async (host) => {
      await waitText(host, /Ir para o painel/u);
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(host.textContent).toContain(email);
      expect(host.querySelector(id('legal-current'))).toBeNull();
      await click(host, '[aria-label="Sair"]');
      await untilRemoved(host, '[aria-label="Sair"]');
      await expect(client.adminMe(token)).rejects.toMatchObject({ status: 401 });
      expect((await client.adminMe(api.operatorToken)).email).toBe('root@example.test');
      const notice = officeToasts.snapshot().at(-1);
      expect(notice).toMatchObject({ tone: 'info', title: 'Sessão encerrada.', description: '' });
      if (notice) officeToasts.dismiss(notice.id);
    }, profile);
  });

  test('003/FR-002 protected editors never request data before the operator signs in', async () => {
    const pages = createElement(
      'main',
      null,
      createElement(AffiliatesPage),
      createElement(AuditPage),
      createElement(CatalogDomainPage),
      createElement(GroupProductReview, { onChanged: () => { throw new Error('Signed-out review'); } }),
      createElement(EditorialPage, { kind: 'news' }),
      createElement(LegalPage),
      createElement(OperatorsPage),
      createElement(ProductEditorPage),
      createElement(RecommendationForm, { owner: { kind: 'product', id: product, name: product } }),
      createElement(TrainingExercisesPage),
    );
    const send = globalThis.fetch;
    const paths: string[] = [];
    const monitor = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), api.origin);
      paths.push(url.pathname);
      return send(input, init);
    };
    try {
      globalThis.fetch = Object.assign(monitor, { preconnect: send.preconnect });
      await visit(`/catalogo/${product}`, pages, async (host) => {
        expect(host.textContent).toContain('Carregando');
        expect(host.textContent).not.toContain('TB-500');
        expect(host.querySelector(id('editorial-row-noticia-cobertura'))).toBeNull();
        expect(host.querySelector(id('legal-current'))).toBeNull();
        expect(host.querySelector(id('review-row'))).toBeNull();
        await press(host, 'Exportar');
        expect(paths.filter((path) => path !== '/v1/admin/auth/renew')).toEqual([]);
      }, { token: null });
    } finally {
      globalThis.fetch = send;
    }
  });

  test('003/FR-029 AC-010.1 unacknowledged publications stay pending across refresh checks', async () => {
    const token = api.operatorToken;
    const existing = (await client.adminEditorial(token, 'news'))
      .find((entry) => entry.slug === 'noticia-cobertura');
    if (!existing) throw new Error('Missing news template.');
    const draft = await client.adminSaveEditorial(token, 'news', null, {
      slug: 'primeira-publicacao', fields: { ...existing.fields, titlePt: 'Primeira publicação' },
    });
    // Sharing an operator session lets all three editors poll the same queue in one interval.
    const pending = id('site-refresh-pending');
    const mounted = createElement(
      'main',
      null,
      createElement('section', { id: 'sheet' }, createElement(ProductEditorPage)),
      createElement('section', { id: 'terms' }, createElement(LegalPage)),
      createElement('section', { id: 'news' }, createElement(EditorialPage, { kind: 'news' })),
    );
    const send = globalThis.fetch;
    let polls = 0;
    const observe = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await send(input, init);
      const path = new URL(input instanceof Request ? input.url : String(input), api.origin);
      if (path.pathname === '/v1/admin/site-refresh' && response.ok) polls += 1;
      return response;
    };
    try {
      globalThis.fetch = Object.assign(observe, { preconnect: send.preconnect });
      await visit(`/catalogo/${supply}`, mounted, async (host) => {
        const sheet = control(host, '#sheet');
        const terms = control(host, '#terms');
        const news = control(host, '#news');
        await waitFor(sheet, id('product-status'));
        await press(sheet, 'Publicar');
        await press(control(sheet, dialog), 'Publicar no site');
        await waitFor(sheet, pending);
        await waitFor(terms, id('legal-current'));
        await enter(terms, 'textarea[lang="pt"]', 'O titular controla suas informações.');
        await enter(terms, 'textarea[lang="en"]', 'The account owner controls their data.');
        await press(terms, 'Publicar nova versão');
        await press(control(terms, dialog), 'Publicar');
        await waitFor(terms, pending);
        const row = id(`editorial-row-${draft.slug}`);
        await waitFor(news, row);
        await click(news, row);
        const drawer = control(news, id('editorial-editor'));
        const future = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
        await enter(drawer, 'input[type="datetime-local"]', `${future}T14:30`);
        await press(drawer, 'Salvar rascunho');
        await acceptWrite();
        await waitText(drawer, /Rascunho salvo/u);
        await press(drawer, 'Publicar');
        await press(control(news, dialog), 'Publicar');
        await waitFor(drawer, pending);
        expect(control(news, row).textContent).toContain('Agendado');
        const start = polls;
        const waitForPolls = async (remaining: number): Promise<void> => {
          if (polls >= start + 3 || remaining === 0) return;
          await act(async () => FrontEndCoverage.pause(100));
          await waitForPolls(remaining - 1);
        };
        await waitForPolls(80);
        expect(polls - start).toBeGreaterThanOrEqual(3);
        expect(host.querySelectorAll(pending)).toHaveLength(3);
        expect(sheet.querySelector(id('site-refresh-ok'))).toBeNull();
        expect(terms.querySelector(id('legal-notice'))).toBeNull();
        expect(drawer.querySelector(id('editorial-notice'))).toBeNull();
        const status = await client.adminSiteRefresh(api.operatorToken);
        expect(status.scopes).toContain('catalog');
        expect(status.scopes).toContain('legal:terms');
        expect(status.scopes).toContain('editorial:news');
      });
    } finally {
      globalThis.fetch = send;
    }
    await visit(`/catalogo/${supply}`, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, id('product-history-list'));
      expect(control(host, id('product-history-list')).textContent).toContain('Versão');
      expect(host.querySelector('[aria-label^="Restaurar versão"]')).toBeNull();
    }, support);
  });
});
