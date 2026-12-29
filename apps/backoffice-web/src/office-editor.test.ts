import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import {
  act, createElement, useEffect, type ReactElement, type ReactNode,
} from 'react';
import {
  createMemoryRouter, Link, RouterProvider, type RouteObject,
} from 'react-router';
import acceptWrite from '../../../tools/test-coverage/office-write';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { api as client } from './api';
import { LanguageProvider, LanguageSwitch } from './language';
import { CatalogDomainPage } from './pages/catalog-domain';
import { CategoriesPage } from './pages/categories';
import { OfficeSessionProvider, useOfficeSession } from './session';
import { AffiliatesPage } from './pages/affiliates';
import { EditorialPage } from './pages/editorial';
import { ProductEditorPage } from './pages/product-editor';
import { OfficeTrailProvider } from './office-trail';
import { OfficeShell } from './shell';

const api = new LiveCoverageApi();
const categoryId = '00000000-0000-4000-8000-000000000801';
const firstProduct = '00000000-0000-4000-8000-000000000802';
const secondProduct = '00000000-0000-4000-8000-000000000806';
type Profile = { role?: 'super admin' | 'support'; token?: string };

function Operator({
  children, role = 'super admin', token = api.operatorToken,
}: Profile & { children?: ReactNode }) {
  const { session, start } = useOfficeSession();
  useEffect(() => {
    start({
      status: 'signed_in',
      token,
      email: 'root@example.test',
      roles: [role],
    });
  }, [role, start, token]);
  return session ? children : null;
}

async function visit(
  path: string,
  page: ReactElement,
  exercise: (host: HTMLElement, router: ReturnType<typeof createMemoryRouter>) => Promise<void>,
  profile?: Profile,
  destinations: RouteObject[] = [],
) {
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const router = createMemoryRouter([
    { path: '/catalogo/:id', element: page },
    ...destinations,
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
    await exercise(host, router);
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

async function choose(item: Element | undefined, value: string) {
  if (!(item instanceof HTMLSelectElement)) throw new Error('Missing choice control');
  await act(async () => {
    const chosenControl = item;
    chosenControl.value = value;
    item.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  expect(item.value).toBe(value);
}

async function select(host: HTMLElement, name: string, value: string) {
  await choose(control(host, `select[name="${name}"]`), value);
}

async function untilRemoved(
  host: HTMLElement,
  selector: string,
  start = Date.now(),
): Promise<void> {
  if (!host.querySelector(selector)) return;
  if (Date.now() - start >= 20000) throw new Error(`Still displayed: ${selector}`);
  await act(async () => FrontEndCoverage.pause(50));
  await untilRemoved(host, selector, start);
}

const waitFor = (host: HTMLElement, selector: string) => (
  FrontEndCoverage.waitUntilSelector(host, act, selector)
);
const waitText = (host: HTMLElement, pattern: RegExp) => (
  FrontEndCoverage.waitUntilText(host, act, pattern)
);

async function waitEnabled(
  read: () => HTMLElement,
  start = Date.now(),
): Promise<HTMLElement> {
  const target = read();
  const disabled = target.hasAttribute('disabled')
    || (target instanceof HTMLButtonElement && target.disabled);
  if (!disabled) return target;
  if (Date.now() - start >= 20000) throw new Error('Still disabled');
  await act(async () => FrontEndCoverage.pause(50));
  return waitEnabled(read, start);
}

async function click(host: HTMLElement, selector: string) {
  await waitFor(host, selector);
  const target = await waitEnabled(() => control(host, selector));
  await act(async () => target.click());
}

async function press(host: HTMLElement, label: string) {
  const named = () => {
    const target = [...host.querySelectorAll('button')]
      .find((node) => node.textContent?.trim() === label);
    if (!target) throw new Error(`No button named ${label}`);
    return target;
  };
  const target = await waitEnabled(named);
  await act(async () => target.click());
}

const dialog = 'div[role="dialog"]';

describe('024/AC-006.2 office edits on the local API', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => api.stop());

  test('003/AC-027.1 protects categories in use and confirms removal by name', async () => {
    await visit('/categorias', createElement(CategoriesPage), async (host) => {
      const used = '[aria-label="Excluir Peptídeos"]';
      await waitFor(host, used);
      expect(control(host, used).hasAttribute('disabled')).toBe(true);
      await press(host, 'Nova categoria');
      const draft = control(host, dialog);
      await enter(draft, 'input:not([lang])', 'Peptídeos');
      await enter(draft, 'input[lang="en"]', 'Peptides');
      await press(draft, 'Salvar categoria');
      await acceptWrite();
      await waitText(draft, /Já existe uma categoria com este identificador/u);
      await enter(draft, 'input:not([lang])', 'Tópicos novos');
      await enter(draft, 'input[lang="en"]', 'New topics');
      expect(field(draft, 'input[pattern]').value).toBe('topicos-novos');
      await press(draft, 'Salvar categoria');
      await acceptWrite();
      const row = '[data-testid="category-row-topicos-novos"]';
      await waitFor(host, row);
      expect(control(host, row).textContent).toContain('New topics');
      await press(control(host, row), 'Editar');
      const edit = control(host, dialog);
      await enter(edit, 'input[lang="en"]', 'Edited topics');
      await enter(edit, 'input[type="color"]', '#0088ff');
      await press(edit, 'Salvar categoria');
      const prompt = control(document.body, '[data-testid="write-target"]');
      await press(prompt.closest<HTMLElement>(dialog)!, 'Cancelar');
      expect(control(host, row).textContent).toContain('New topics');
      expect(field(edit, 'input[lang="en"]').value).toBe('Edited topics');
      await press(edit, 'Salvar categoria');
      await acceptWrite();
      await waitText(host, /Edited topics/u);
      await press(control(host, row), 'Excluir');
      const deletion = control(host, dialog);
      await enter(deletion, 'input', 'Tópicos');
      const confirm = [...deletion.querySelectorAll('button')]
        .find((item) => item.textContent === 'Excluir categoria');
      expect(confirm?.disabled).toBe(true);
      await enter(deletion, 'input', 'Tópicos novos');
      await press(deletion, 'Excluir categoria');
      await waitText(host, /Categoria “Tópicos novos” excluída/u);
      await waitFor(host, used);
      expect(host.querySelector(row)).toBeNull();
      const stored = await client.adminContentCategories(api.operatorToken, 'product');
      expect(stored.some((entry) => entry.slug === 'topicos-novos')).toBe(false);
      await press(host, 'Guia');
      await waitText(host, /Categorias do guia/u);
    });
  });

  test('003/AC-028.1 rejects repeats, removes a pair and reports a stale removal', async () => {
    await visit('/categorias', createElement(CategoriesPage), async (host) => {
      const button = '[aria-label="Pares de Peptídeos"]';
      await waitFor(host, button);
      await click(host, button);
      const drawer = control(host, '[data-testid="pairs-drawer"]');
      await waitFor(drawer, `option[value="${secondProduct}"]`);
      const add = async (first: string, second: string) => {
        const selects = drawer.querySelectorAll('select');
        await choose(selects[0], first);
        await choose(selects[1], second);
        await press(drawer, 'Adicionar par');
        await acceptWrite();
      };
      await add(firstProduct, firstProduct);
      await waitText(drawer, /Escolha dois produtos diferentes/u);
      await add(firstProduct, secondProduct);
      await waitText(drawer, /Par adicionado/u);
      const pair = '[data-testid="pairs-list"] li';
      expect(control(drawer, pair).textContent).toContain('BPC-157');
      await add(secondProduct, firstProduct);
      await waitText(drawer, /Este par já está na lista/u);
      expect(drawer.querySelectorAll(pair)).toHaveLength(1);
      await press(drawer, 'Remover');
      await acceptWrite(true);
      await waitText(drawer, /Par removido/u);
      expect(drawer.querySelector(pair)).toBeNull();
      await add(firstProduct, secondProduct);
      await waitText(drawer, /Par adicionado/u);
      const [saved] = await client.adminPairs(api.operatorToken, categoryId);
      if (!saved) throw new Error('Missing stored pair.');
      await client.adminRemovePair(api.operatorToken, categoryId, saved.id);
      await press(drawer, 'Remover');
      await acceptWrite(true);
      await waitText(drawer, /Categoria ou par não encontrado/u);
      expect(await client.adminPairs(api.operatorToken, categoryId)).toEqual([]);
    });
  });

  test('003/FR-028 support sees pairs without a form or edit actions', async () => {
    await visit('/categorias', createElement(CategoriesPage), async (host) => {
      await waitText(host, /Somente leitura/u);
      expect(host.querySelector('[aria-label^="Excluir"]')).toBeNull();
      await click(host, '[aria-label="Pares de Peptídeos"]');
      const drawer = control(host, '[data-testid="pairs-drawer"]');
      expect(drawer.querySelector('form')).toBeNull();
      expect(drawer.textContent).toContain('Pares de Peptídeos');
    }, { role: 'support' });
  });

  test('003/FR-006 accepts a unique catalog category and reviews a private formula', async () => {
    const categories = () => client.adminContentCategories(api.operatorToken, 'product');
    const count = (await categories()).length;
    await visit('/categorias', createElement(CategoriesPage), async (host) => {
      await press(host, 'Nova categoria');
      const form = control(host, '[role="dialog"]');
      const inputs = form.querySelectorAll('input');
      const namePt = inputs[0];
      const nameEn = inputs[1];
      const slug = inputs[2];
      if (
        !(namePt instanceof HTMLInputElement)
        || !(nameEn instanceof HTMLInputElement)
        || !(slug instanceof HTMLInputElement)
      ) {
        throw new Error('Missing the category fields.');
      }
      await act(async () => { FrontEndCoverage.writeField(namePt, 'Catálogo de revisão'); });
      await act(async () => { FrontEndCoverage.writeField(nameEn, 'Review catalog'); });
      await act(async () => { FrontEndCoverage.writeField(slug, 'peptideos'); });
      await press(host, 'Salvar categoria');
      await acceptWrite();
      await waitText(host, /Já existe uma categoria com este identificador/u);
      await act(async () => { FrontEndCoverage.writeField(slug, 'catalogo-de-revisao'); });
      await press(host, 'Salvar categoria');
      await acceptWrite();
      await waitText(host, /Catálogo de revisão/u);
      expect((await categories()).some((row) => row.slug === 'catalogo-de-revisao')).toBe(true);
      expect((await categories()).length).toBe(count + 1);
    });
    await visit('/farmacologia/blends', createElement(CatalogDomainPage), async (host) => {
      const queue = '[data-testid="group-product-review"]';
      await waitFor(host, queue);
      expect(control(host, queue).textContent).toContain('Fórmula de cobertura');
      await press(control(host, queue), 'Manter privado');
      await acceptWrite();
      await untilRemoved(host, queue);
      expect(await client.adminGroupProducts(api.operatorToken)).toEqual([]);
    });
  });

  test('003/FR-010 publishes a news revision, restores the draft and withdraws it', async () => {
    await visit('/noticias', createElement(EditorialPage, { kind: 'news' }), async (host) => {
      const row = '[data-testid="editorial-row-noticia-cobertura"]';
      await waitFor(host, row);
      await click(host, row);
      const drawer = control(host, '[data-testid="editorial-editor"]');
      const title = 'input[lang="pt"]';
      expect(field(drawer, title).value).toBe('Notícia de cobertura');
      await enter(drawer, title, 'Atualização editorial');
      await enter(drawer, 'input[type="url"]', 'https://example.test/editorial');
      await enter(drawer, 'input[type="date"]', '2026-12-21');
      await enter(drawer, 'input[type="datetime-local"]', '2099-12-21T14:30');
      await enter(drawer, 'input[type="datetime-local"]', '');
      await press(drawer, 'Português');
      const preview = '[data-testid="editorial-preview-panel"]';
      expect(control(drawer, preview).textContent).toContain('Atualização editorial');
      await press(drawer, 'English');
      expect(control(drawer, preview).textContent).toContain('Coverage news');
      await press(drawer, 'Salvar rascunho');
      await acceptWrite();
      await waitText(drawer, /Rascunho salvo/u);
      expect(control(host, row).textContent).toContain('Alterações não publicadas');
      await press(drawer, 'Publicar');
      await press(control(host, dialog), 'Publicar');
      // The API fixture does not serve Next's 204 acknowledgment. The revision persists
      // while the public refresh stays pending (003/FR-029).
      await waitFor(drawer, '[data-testid="site-refresh-pending"]');
      expect(control(host, row).textContent).toContain('v2');
      expect(control(host, row).textContent).toContain('Publicado');
      const history = '[data-testid="editorial-history-list"] li';
      expect(drawer.querySelectorAll(history)).toHaveLength(2);
      await click(drawer, '[aria-label="Restaurar v1"]');
      await press(control(host, dialog), 'Restaurar');
      await waitText(drawer, /Versão 1 copiada para o rascunho/u);
      expect(field(drawer, title).value).toBe('Notícia de cobertura');
      await press(drawer, 'Retirar do ar');
      await press(control(host, dialog), 'Retirar do ar');
      await waitFor(drawer, '[data-testid="site-refresh-pending"]');
      expect(control(host, row).textContent).toContain('Retirado do ar');
      expect(drawer.querySelectorAll(history)).toHaveLength(2);
      expect(drawer.querySelector('[aria-label^="Retirar do ar"]')).toBeNull();
    });
  });

  test('003/FR-010 prevents duplicate news identifiers and incomplete publication', async () => {
    await visit('/noticias', createElement(EditorialPage, { kind: 'news' }), async (host) => {
      await waitFor(host, '[data-testid="editorial-row-noticia-cobertura"]');
      await press(host, 'Nova notícia');
      const drawer = control(host, '[data-testid="editorial-editor"]');
      const slug = 'input[pattern]';
      await enter(drawer, 'input[lang="pt"]', 'Nova regra editorial');
      expect(field(drawer, slug).value).toBe('nova-regra-editorial');
      await enter(drawer, slug, 'noticia-cobertura');
      await press(drawer, 'Salvar rascunho');
      await acceptWrite();
      await waitText(drawer, /Já existe outro item com este identificador/u);
      expect(drawer.querySelector('[aria-label^="Publicar"]')).toBeNull();
      await enter(drawer, slug, 'outra-noticia');
      await press(drawer, 'Salvar rascunho');
      await acceptWrite();
      await waitText(drawer, /Rascunho salvo/u);
      await press(drawer, 'Publicar');
      await press(control(host, dialog), 'Publicar');
      await waitText(drawer, /Não publicado\. Falta preencher/u);
      const missing = control(drawer, '[data-testid="editorial-problem"]').textContent;
      expect(missing).toContain('Título (EN)');
      expect(missing).not.toContain('Título (PT)');
      expect(control(host, '[data-testid="editorial-row-outra-noticia"]').textContent)
        .toContain('Rascunho');
    });
  });

  test('009/AC-019.9 opens a published peptide by the stock the member uses', async () => {
    await visit(`/catalogo/${firstProduct}`, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, '[role="tab"]');
      await press(host, 'Frasco, reconstituição e dose');
      await waitFor(host, '[data-testid="catalog-use"]');
      expect(host.querySelector('select[name="type"]')).toBeNull();
      expect(control(host, '[data-testid="catalog-use"]').textContent)
        .toContain('pode entrar no estoque');
      expect(host.textContent).toContain('reconstitui o frasco');
      expect(host.querySelector('[data-testid="peptide-prep-fields"]')).not.toBeNull();
      expect(host.querySelector('input[name="reconstitution-0-vial"]')).not.toBeNull();
    });
  });

  test('009/AC-019.13 edits the steroid cycle and hides peptide categories', async () => {
    await visit('/catalogo/00000000-0000-4000-8000-000000000812', createElement(ProductEditorPage), async (host) => {
      await FrontEndCoverage.pause(1500);
      expect(host.querySelector('input[name="cycleMinWeeks"]')).not.toBeNull();
      expect(host.querySelector('input[name="doseFrequency"]')).not.toBeNull();
      expect(host.querySelector('select[name="categoryId"] option[value$="801"]')).toBeNull();
      expect(host.querySelector('input[name="reconstitutedShelfDays"]')).toBeNull();
    });
  });

  test('009/AC-019.20 lists the peptide vial use and keeps the sequence off the list', async () => {
    await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /BPC-157/u);
      const headers = [...host.querySelectorAll('th')].map((node) => node.textContent?.trim());
      expect(headers).toContain('Apresentação');
      expect(headers).toContain('Via');
      expect(headers).toContain('Meia-vida');
      expect(headers).toContain('Reconstituição');
      expect(headers).not.toContain('Sequência');
      expect(headers).not.toContain('Classe');
      expect(host.textContent).not.toContain('Gly-Glu-Pro-Pro-Pro-Gly-Lys-Pro-Ala-Asp-Asp-Ala-Gly-Leu-Val');
    });
  });

  test('009/AC-019.14 edits peptide reconstitution on the row', async () => {
    await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, 'button[aria-label="Abrir linha"]');
      await click(host, 'button[aria-label="Abrir linha"]');
      const edit = [...host.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === 'Edição');
      if (!(edit instanceof HTMLElement)) throw new Error('Missing the edit tab.');
      await act(async () => { edit.click(); });
      await waitFor(host, 'input[name="reconstitution-0-vial"]');
      expect(host.querySelector('[data-testid="peptide-prep-fields"]')).not.toBeNull();
    });
  });

  test('009/AC-019.12 names the product domain in the trail', async () => {
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const router = createMemoryRouter([
      {
        path: '/',
        element: createElement(OfficeShell),
        children: [{ path: 'catalogo/:id', element: createElement(ProductEditorPage) }],
      },
    ], { initialEntries: [`/catalogo/${firstProduct}`] });
    try {
      await act(async () => {
        root.render(createElement(LanguageProvider, null, createElement(
          OfficeSessionProvider,
          null,
          createElement(OfficeTrailProvider, null, createElement(
            Operator,
            null,
            createElement(RouterProvider, { router }),
          )),
        )));
      });
      await waitText(host, /BPC-157/u);
      expect(host.textContent).toContain('Farmacologia');
      expect(host.textContent).toContain('Peptídeos');
      expect(host.textContent).toContain('BPC-157');
    } finally {
      await act(async () => root.unmount());
      router.dispose();
      host.remove();
    }
  });

  test('009/AC-019.6 shows a published supply as harm-control stock', async () => {
    await visit('/catalogo/00000000-0000-4000-8000-000000000818', createElement(ProductEditorPage), async (host) => {
      await waitFor(host, '[role="tab"]');
      await press(host, 'Controle de danos');
      await waitFor(host, '[data-testid="catalog-use"]');
      expect(control(host, '[data-testid="catalog-use"]').textContent)
        .toContain('Controle de danos');
      expect(host.querySelector('input[name="halfLife"]')).not.toBeNull();
    });
  });

  test('009/T-038 reveals and focuses the first native-invalid field without losing other tabs', async () => {
    await visit('/catalogo/novo', createElement(ProductEditorPage), async (host) => {
      await waitFor(host, 'select[name="type"]');
      await press(host, 'Textos');
      await enter(host, 'textarea[name="summary.pt"]', 'Rascunho preservado.');
      const name = field(host, 'input[name="name"]');
      const slug = field(host, 'input[name="slug"]');
      const typeSelect = control(host, 'select[name="type"]');
      const first = new Event('invalid', { cancelable: true });
      await act(async () => {
        name.dispatchEvent(first);
        slug.dispatchEvent(new Event('invalid', { cancelable: true }));
        typeSelect.dispatchEvent(new Event('invalid', { cancelable: true }));
      });
      expect(first.defaultPrevented).toBe(true);
      expect(name.closest('[hidden]')).toBeNull();
      expect(document.activeElement).toBe(name);
      expect(name.getAttribute('aria-invalid')).toBe('true');
      expect(slug.getAttribute('aria-invalid')).toBeNull();
      expect(typeSelect.getAttribute('aria-invalid')).toBeNull();
      // React may focus between the native invalid events of one validation round.
      await act(async () => { typeSelect.dispatchEvent(new Event('invalid', { cancelable: true })); });
      expect(document.activeElement).toBe(name);
      expect(name.getAttribute('aria-invalid')).toBe('true');
      expect(typeSelect.getAttribute('aria-invalid')).toBeNull();
      await enter(host, 'input[name="name"]', 'Nome preenchido');
      await press(host, 'Textos');
      expect(field(host, 'textarea[name="summary.pt"]').value).toBe('Rascunho preservado.');
      await act(async () => { slug.dispatchEvent(new Event('invalid', { cancelable: true })); });
      expect(slug.closest('[hidden]')).toBeNull();
      expect(document.activeElement).toBe(slug);
      expect(host.querySelector('[role="dialog"]')).toBeNull();
    });
  });

  test('009/FR-029 T-043 retries an initial product refusal without leaving the sheet', async () => {
    const send = globalThis.fetch;
    let refused = true;
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const deliver = async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).endsWith(`/v1/admin/catalog/products/${firstProduct}`)
        || (init?.method ?? 'GET') !== 'GET') return send(input, init);
      if (refused) {
        const headers = new Headers(init?.headers);
        headers.set('authorization', 'Bearer expired');
        return send(input, { ...init, headers });
      }
      await gate;
      return send(input, init);
    };
    try {
      globalThis.fetch = Object.assign(deliver, { preconnect: send.preconnect });
      await visit(`/catalogo/${firstProduct}`, createElement(ProductEditorPage), async (host) => {
        await waitText(host, /Sua sessão terminou/u);
        expect(host.querySelector('input[name="name"]')).toBeNull();
        refused = false;
        await press(host, 'Tentar de novo');
        await waitFor(host, '[data-testid="panel-skeleton"]');
        expect(host.querySelector('[role="alert"]')).toBeNull();
        await act(async () => { release(); });
        await waitFor(host, 'input[name="name"]');
        expect(field(host, 'input[name="name"]').value).toBe('BPC-157');
        expect(host.querySelector('[role="alert"]')).toBeNull();
      });
    } finally {
      release();
      globalThis.fetch = send;
    }
  });

  test('009/FR-029 T-045 retries sheet metadata without replacing the draft', async () => {
    const send = globalThis.fetch;
    let refused = true;
    const deliver = (input: RequestInfo | URL, init?: RequestInit) => {
      if (!refused || !String(input).endsWith('/v1/admin/catalog/products')) return send(input, init);
      const headers = new Headers(init?.headers);
      headers.set('authorization', 'Bearer expired');
      return send(input, { ...init, headers });
    };
    try {
      globalThis.fetch = Object.assign(deliver, { preconnect: send.preconnect });
      await visit(`/catalogo/${firstProduct}`, createElement(ProductEditorPage), async (host) => {
        await waitFor(host, '[data-testid="sheet-category-error"]');
        await enter(host, 'input[name="name"]', 'Metadata draft retained');
        refused = false;
        await press(host, 'Recarregar categorias');
        await untilRemoved(host, '[data-testid="sheet-category-error"]');
        expect(field(host, 'input[name="name"]').value).toBe('Metadata draft retained');
        expect((await client.adminProduct(api.operatorToken, firstProduct)).name).toBe('BPC-157');
      });
    } finally {
      globalThis.fetch = send;
    }
  });

  test('003/FR-009 T-044 the support layout keeps citations and history in the guide', async () => {
    await visit(`/catalogo/${firstProduct}`, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, 'input[name="name"]');
      await press(host, 'Guia');
      const titles = [...host.querySelectorAll('h3')];
      const citations = titles.find((node) => node.textContent === 'Citações');
      const history = titles.find((node) => node.textContent === 'Histórico de publicações');
      if (!citations || !history) throw new Error('Missing stored read cards');
      expect(citations.closest('[hidden]')).toBeNull();
      expect(history.closest('[hidden]')).toBeNull();
      expect([...host.querySelectorAll('[role="tab"]')].some((node) => node.textContent === 'Proveniência')).toBe(false);
      expect(host.querySelector('[data-testid="product-provenance"]')).toBeNull();
      expect(host.querySelector('[aria-label^="Restaurar versão"]')).toBeNull();
    }, { role: 'support' });
  });

  test('003/FR-023 T-040 a language switch keeps a pending row save refresh alive', async () => {
    const source = await client.adminProduct(api.operatorToken, firstProduct);
    const name = 'Locale pending row';
    const savedName = `${name} saved`;
    const owned = await client.adminCreateProduct(api.operatorToken, {
      name,
      slug: 'locale-pending-row',
      type: 'peptide',
      categoryId,
      facts: source.facts,
      texts: {},
    });
    const send = globalThis.fetch;
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let started = () => {};
    const pending = new Promise<void>((resolve) => { started = resolve; });
    let write: Promise<Response> | null = null;
    const deliver = (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'PUT' || !String(input).endsWith(`/v1/admin/catalog/products/${owned.id}`)) {
        return send(input, init);
      }
      started();
      write = gate.then(() => send(input, init));
      return write;
    };
    const previous = localStorage.getItem('x-nurse.backoffice.language');
    try {
      globalThis.fetch = Object.assign(deliver, { preconnect: send.preconnect });
      const page = createElement(
        'section',
        null,
        createElement(LanguageSwitch),
        createElement(CatalogDomainPage),
      );
      await visit('/farmacologia/peptideos', page, async (host) => {
        await waitFor(host, '[data-testid="catalog-table"]');
        await enter(host, 'input[type="search"]', name);
        await click(host, 'button[aria-label="Abrir linha"]');
        await press(host, 'Edição');
        await enter(host, 'input[name="name"]', savedName);
        await press(host, 'Salvar');
        await acceptWrite();
        await act(async () => pending);
        await click(host, '[data-testid="language-switch"]');
        await untilRemoved(host, '[role="progressbar"]');
        expect((await client.adminProduct(api.operatorToken, owned.id)).name).toBe(name);
        await act(async () => { release(); await write; });
        await waitText(control(host, '[data-testid="catalog-table"]'), new RegExp(savedName, 'u'));
        expect((await client.adminProduct(api.operatorToken, owned.id)).name).toBe(savedName);
      });
    } finally {
      release();
      globalThis.fetch = send;
      if (previous === null) localStorage.removeItem('x-nurse.backoffice.language');
      else localStorage.setItem('x-nurse.backoffice.language', previous);
      document.documentElement.lang = 'pt-BR';
    }
  });

  test.each(['cancel', 'discard'])('003/FR-006 T-041 a %s decision owns a delayed create before destination commit', async (decision) => {
    const send = globalThis.fetch;
    let releaseWrite = () => {};
    const writeGate = new Promise<void>((resolve) => { releaseWrite = resolve; });
    let written = () => {};
    const serverWrite = new Promise<void>((resolve) => { written = resolve; });
    let releaseDestination = () => {};
    const destinationGate = new Promise<void>((resolve) => { releaseDestination = resolve; });
    let productId: string | null = null;
    let writeResponse: Promise<Response> | null = null;
    const deliver = (input: RequestInfo | URL, init?: RequestInit) => {
      const response = send(input, init);
      if (init?.method !== 'POST' || !String(input).endsWith('/v1/admin/catalog/products')) return response;
      writeResponse = response.then(async (answer) => {
        expect(answer.status).toBe(201);
        const saved: unknown = await answer.clone().json();
        const savedId: unknown = typeof saved === 'object' && saved !== null ? Reflect.get(saved, 'id') : null;
        if (typeof savedId !== 'string') throw new Error('Missing stored create id');
        productId = savedId;
        written();
        await writeGate;
        return answer;
      });
      return writeResponse;
    };
    try {
      globalThis.fetch = Object.assign(deliver, { preconnect: send.preconnect });
      const destination = '/farmacologia/peptideos';
      const editor = createElement(
        'section',
        null,
        createElement(Link, { to: destination }, 'Abrir destino'),
        createElement(ProductEditorPage),
      );
      await visit('/catalogo/novo', editor, async (host, router) => {
        await waitFor(host, 'select[name="type"]');
        await select(host, 'type', 'peptide');
        await waitFor(host, 'select[name="categoryId"] option[value$="801"]');
        const name = `Pending create ${decision}`;
        await enter(host, 'input[name="name"]', name);
        await enter(host, 'input[name="slug"]', `pending-create-${decision}`);
        await select(host, 'categoryId', categoryId);
        await press(host, 'Salvar rascunho');
        await acceptWrite();
        await act(async () => serverWrite);
        await click(host, `a[href="${destination}"]`);
        await press(control(host, dialog), decision === 'cancel' ? 'Continuar editando' : 'Sair sem salvar');
        if (decision === 'discard') {
          expect(router.state.location.pathname).toBe('/catalogo/novo');
          expect(router.state.navigation.location?.pathname).toBe(destination);
          expect(field(host, 'input[name="name"]').value).toBe(name);
        }
        await act(async () => { releaseWrite(); await writeResponse; });
        if (decision === 'discard') {
          // The pending destination keeps the old editor mounted: passive cleanup has not run.
          expect(router.state.navigation.location?.pathname).toBe(destination);
          await act(async () => { releaseDestination(); });
          await waitFor(host, '[data-testid="accepted-destination"]');
          expect(router.state.location.pathname).toBe(destination);
        } else {
          await waitText(host, /Rascunho salvo\./u);
          expect(router.state.location.pathname).toBe(`/catalogo/${productId}`);
        }
        if (!productId) throw new Error('Missing real persisted create');
        expect((await client.adminProduct(api.operatorToken, productId)).name).toBe(name);
      }, undefined, [{
        path: destination,
        loader: async () => { await destinationGate; return null; },
        element: createElement('h1', { 'data-testid': 'accepted-destination' }, 'Destino aceito'),
      }]);
    } finally {
      releaseWrite();
      releaseDestination();
      globalThis.fetch = send;
    }
  });

  test('003/FR-006 keeps a new product in draft until its translations exist', async () => {
    await visit('/catalogo/novo', createElement(ProductEditorPage), async (host) => {
      await waitFor(host, 'select[name="type"]');
      await select(host, 'type', 'peptide');
      await waitFor(host, 'select[name="categoryId"] option[value$="801"]');
      await enter(host, 'input[name="name"]', 'Produto em revisão');
      await enter(host, 'input[name="slug"]', 'bpc-157');
      await select(host, 'categoryId', '00000000-0000-4000-8000-000000000801');
      await press(host, 'Salvar rascunho');
      await acceptWrite();
      await waitText(host, /Este slug já está em uso/u);
      expect(host.querySelector('[data-testid="product-status"]')).toBeNull();
      await enter(host, 'input[name="slug"]', 'produto-em-revisao');
      await press(host, 'Salvar rascunho');
      await acceptWrite();
      await waitFor(host, '[aria-label="Publicar Produto em revisão"]');
      await press(host, 'Publicar');
      await press(control(host, dialog), 'Publicar no site');
      await waitText(host, /Não publicado\. Faltam/u);
      expect(host.textContent).toContain('Obrigatório para publicar.');
      expect(control(host, '[data-testid="product-status"]').textContent).toBe('Rascunho');
      expect(host.querySelector('[data-testid="product-history-list"]')).toBeNull();
    });
  });

  test('003/FR-006 hydrates saved guide text after an early edit', async () => {
    const peptide = `/catalogo/${firstProduct}`;
    await visit(peptide, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, 'select[name="categoryId"] option[value$="801"]');
      await waitText(host, /BPC-157/u);
      await press(host, 'Guia');
      await click(host, '[data-testid="guide-tab-mechanism"]');
      await enter(host, '[role="tabpanel"]:not([hidden]) textarea:not([lang])', 'Mecanismo guardado.');
      await press(host, 'Salvar rascunho');
      await acceptWrite();
      await waitText(host, /Rascunho salvo\./u);
    });
    await visit(peptide, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, '[role="tab"]');
      await press(host, 'Guia');
      await waitFor(host, '[data-testid="guide-tab-risks"]');
      await click(host, '[data-testid="guide-tab-risks"]');
      await enter(host, '[role="tabpanel"]:not([hidden]) textarea:not([lang])', 'Rascunho cedo.');
      await waitText(host, /BPC-157/u);
      expect(field(host, '[role="tabpanel"]:not([hidden]) textarea:not([lang])').value)
        .toBe('Rascunho cedo.');
      await click(host, '[data-testid="guide-tab-mechanism"]');
      expect(field(host, '[role="tabpanel"]:not([hidden]) textarea:not([lang])').value)
        .toBe('Mecanismo guardado.');
    });
  });

  test('003/FR-007 AC-009.1 validates translations and restores a published product', async () => {
    const supply = '/catalogo/00000000-0000-4000-8000-000000000818';
    await visit(supply, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, 'select[name="categoryId"] option[value$="817"]');
      const status = '[data-testid="product-status"]';
      const tab = '[role="tabpanel"]:not([hidden])';
      await press(host, 'Guia');
      await click(host, '[data-testid="guide-tab-risks"]');
      await enter(host, `${tab} textarea:not([lang])`, 'Texto em revisão.');
      expect(control(host, '[data-testid="editor-state"]').textContent)
        .toContain('Alterações não salvas.');
      const unload = new window.Event('beforeunload', { cancelable: true });
      window.dispatchEvent(unload);
      expect(unload.defaultPrevented).toBe(true);
      await click(host, 'a[href="/controle-de-danos/farmacos"]');
      await press(control(host, dialog), 'Continuar editando');
      await click(host, '[data-testid="guide-preview-pt"]');
      const preview = '[data-testid="guide-preview-panel"]';
      expect(control(host, preview).textContent).toBe('Texto em revisão.');
      await click(host, '[data-testid="guide-preview-en"]');
      expect(control(host, preview).textContent).toContain('Falta: Riscos (EN)');
      await press(host, 'Salvar rascunho');
      await acceptWrite();
      await waitText(host, /Rascunho salvo\./u);
      await press(host, 'Publicar');
      await press(control(host, dialog), 'Publicar no site');
      await waitText(host, /Não publicado\. Faltam/u);
      expect(host.textContent).toContain('Esta seção exige os dois idiomas.');
      await enter(host, `${tab} textarea[lang="en"]`, 'Text under review.');
      await press(host, 'Salvar rascunho');
      await acceptWrite();
      await waitText(host, /Rascunho salvo\./u);
      await press(host, 'Publicar');
      await press(control(host, dialog), 'Publicar no site');
      await waitFor(host, '[data-testid="site-refresh-pending"]');
      expect(host.textContent).toContain('Publicado, mas o site ainda não confirmou');
      expect(control(host, status).textContent).toBe('Publicado');
      const restore = '[data-testid="product-history-list"] button';
      await waitFor(host, restore);
      await click(host, restore);
      await press(control(host, dialog), 'Restaurar');
      await waitText(host, /Retirado, mas o site ainda não confirmou/u);
      expect(control(host, '[data-testid="product-history-list"]').textContent)
        .toContain('Versão 1');
      expect(control(host, status).textContent).toBe('Rascunho');
      await press(host, 'Arquivar');
      const target = control(host, `${dialog} label span`).textContent;
      if (!target) throw new Error('Missing archive confirmation target.');
      await enter(host, `${dialog} input`, target);
      await press(control(host, dialog), 'Arquivar');
      await waitText(host, /Arquivado/u);
      expect(control(host, status).textContent).toBe('Arquivado');
    });
  });

  test('003/FR-006 keeps unsaved guide edits when the interface language changes', async () => {
    const supply = '/catalogo/00000000-0000-4000-8000-000000000818';
    const page = createElement(
      'div',
      null,
      createElement(LanguageSwitch),
      createElement(ProductEditorPage),
    );
    await visit(supply, page, async (host) => {
      await waitFor(host, 'select[name="categoryId"] option[value$="817"]');
      const tab = '[role="tabpanel"]:not([hidden])';
      await press(host, 'Guia');
      await click(host, '[data-testid="guide-tab-risks"]');
      await enter(host, `${tab} textarea:not([lang])`, 'Rascunho de idioma.');
      await click(host, '[data-testid="language-switch"]');
      await waitText(host, /Unsaved changes/u);
      expect(field(host, `${tab} textarea:not([lang])`).value).toBe('Rascunho de idioma.');
      localStorage.setItem('x-nurse.backoffice.language', 'pt');
    });
  });

  test('003/FR-031 lists import runs, open gaps and conflicts, and publication citations', async () => {
    await api.seedCatalogCoverageLists();
    await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, '[role="tab"]');
      expect(host.querySelector('[data-testid="catalog-open-issues"]')).toBeNull();
      await press(host, 'Importações');
      await waitText(host, /1 criados · 2 atualizados · 3 pulados · 0 falhos/u);
      expect(control(host, '[data-testid="import-runs"]').textContent).toContain('Concluída');
      await press(host, 'Proveniência');
      await waitFor(host, '[data-testid="catalog-open-issues"]');
      await waitText(host, /Importado de cobertura/u);
      const coverage = [...host.querySelectorAll('button')]
        .find((item) => item.textContent?.includes('Importado de cobertura'));
      if (!(coverage instanceof HTMLElement)) throw new Error('Missing coverage provenance row.');
      await act(async () => coverage.click());
      await waitFor(host, '[data-testid="product-fact-panel"]');
      expect(host.textContent).toContain('Importado de cobertura');
    });
    await visit('/catalogo/00000000-0000-4000-8000-0000000008c1', createElement(ProductEditorPage), async (host) => {
      await waitFor(host, '[role="tab"]');
      await press(host, 'Proveniência');
      await waitFor(host, '[data-testid="provenance-fact-halfLife"]');
      await click(host, '[data-testid="provenance-fact-halfLife"]');
      await waitText(host, /publicação científica/u);
      expect(host.textContent).toContain('Estudo de cobertura · Revista de cobertura · 2026 · cov-031');
    });
  });

  test('003/FR-006 names a refused product field that is not a slug or a translation', async () => {
    await visit(`/catalogo/${firstProduct}`, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, 'input[name="name"]');
      field(host, 'input[name="name"]').removeAttribute('required');
      await enter(host, 'input[name="name"]', '');
      const form = host.querySelector('form');
      if (!(form instanceof HTMLFormElement)) throw new Error('Missing product form.');
      await act(async () => {
        form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      });
      await acceptWrite();
      await waitText(host, /Revise este campo\./u);
    });
  });

  test('024/AC-006.2 refuses an office session read outside the provider', async () => {
    FrontEndCoverage.ensureDom();
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    let refused = '';
    const Probe = () => {
      try {
        useOfficeSession();
      } catch (failure) {
        refused = failure instanceof Error ? failure.message : String(failure);
      }
      return null;
    };
    try {
      await act(async () => {
        root.render(createElement(Probe));
      });
      expect(refused).toBe('useOfficeSession needs OfficeSessionProvider');
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  test('003/FR-023 leaves the topbar without an area on an unknown path', async () => {
    await visit('/nao-existe', createElement(OfficeShell), async (host) => {
      expect(host.textContent).toContain('Backoffice');
      expect(host.querySelector('.truncate.font-medium')).toBeNull();
    });
  });

  test('003/AC-031.2 resolves competing product names and retains the source labels', async () => {
    await api.seedProductEvidence();
    await visit(`/catalogo/${secondProduct}`, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, '[role="tab"]');
      await press(host, 'Proveniência');
      await waitText(host, /Dois valores gravados em Nome/u);
      await waitText(host, /Referência editorial de teste/u);
      expect(host.textContent).toContain('Boletim de teste · 2026 · ref-024');
      expect(host.textContent).toContain('Relato da comunidade, não é artigo.');
      await click(host, '[data-testid="provenance-fact-halfLife"]');
      await waitText(host, /PubChem/u);
      expect(host.textContent).toContain('CID 9999');
      expect(host.textContent).toContain('página de catálogo');
      expect(host.textContent).not.toContain('https://example.test');
      expect(host.textContent).toContain('fatos distintos');
      await click(host, '[data-testid="provenance-fact-primaryRoute"]');
      await waitText(host, /relato da comunidade/u);
      await click(host, '[data-testid="provenance-fact-name"]');
      await waitText(host, /TB-500 revisto/u);
      expect(host.textContent).toContain('Par incerto: tb-500 e tb-500-alt');
      const choice = () => {
        const item = [...host.querySelectorAll('[data-testid="provenance-value"]')]
          .find((node) => node.textContent?.includes('src-b'));
        if (!(item instanceof HTMLElement)) throw new Error('Missing alternative product name.');
        return item;
      };
      const saveDraft = async () => {
        await press(host, 'Identidade');
        await waitFor(host, 'button[aria-label^="Salvar rascunho"]');
        await press(host, 'Salvar rascunho');
        await acceptWrite();
        await waitText(host, /Tudo salvo/u);
        await press(host, 'Proveniência');
        await click(host, '[data-testid="provenance-fact-name"]');
        await waitText(host, /TB-500/u);
      };
      expect(choice().textContent).toContain('outra fonte');
      await enter(host, 'input[name="name"]', 'Nome rascunho');
      expect(choice().querySelector('button')?.hasAttribute('disabled')).toBe(true);
      await enter(host, 'input[name="name"]', 'TB-500');
      await saveDraft();
      await press(choice(), 'Usar este valor');
      await enter(host, 'input[name="name"]', 'Nome rascunho');
      await press(control(host, dialog), 'Confirmar o valor');
      await waitText(host, /Salve as alterações do formulário antes de confirmar um valor/u);
      await enter(host, 'input[name="name"]', 'TB-500');
      await saveDraft();
      await press(choice(), 'Usar este valor');
      await api.bumpProvenanceRevision(secondProduct, 'src-b');
      await press(control(host, dialog), 'Confirmar o valor');
      await waitText(host, /O valor mudou/u);
      // A competing import can also coincide with a failed refresh. Keep the
      // choices locked until the editor has read the new revision.
      await press(choice(), 'Usar este valor');
      await api.bumpProvenanceRevision(secondProduct, 'src-b');
      const original = globalThis.fetch;
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.endsWith(`/catalog/products/${secondProduct}`) && (init?.method ?? 'GET') === 'GET') {
          throw new Error('Interrupted reload after conflict');
        }
        return original(input, init);
      }) as typeof fetch;
      try {
        await press(control(host, dialog), 'Confirmar o valor');
        await waitText(host, /Tentar de novo/u);
        expect(choice().querySelector('button')?.hasAttribute('disabled')).toBe(true);
      } finally {
        globalThis.fetch = original;
      }
      await press(host, 'Tentar de novo');
      await waitText(host, /A tela foi atualizada/u);
      await press(choice(), 'Usar este valor');
      await press(control(host, dialog), 'Confirmar o valor');
      await waitFor(host, '[aria-label="Publicar TB-500 revisto"]');
      expect(choice().textContent).toContain('em uso · confirmado');
      expect(choice().querySelector('button')).toBeNull();
      expect(host.textContent).not.toContain('O valor mudou');
    });
  });

  test('003/FR-009, 009/T-049 a failed saved-product reload cannot orphan a pending history read', async () => {
    const originalProduct = await client.adminProduct(api.operatorToken, firstProduct);
    const saved = await client.adminCreateProduct(api.operatorToken, {
      name: 'History lifetime coverage',
      slug: 'history-lifetime-coverage',
      type: 'peptide',
      categoryId: originalProduct.categoryId ?? categoryId,
      facts: originalProduct.facts,
      texts: {},
    });
    const original = globalThis.fetch;
    let release = () => {};
    const historyGate = new Promise<void>((resolve) => { release = resolve; });
    let historyReads = 0;
    let failProduct = false;
    const deliver = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await original(input, init);
      const address = input instanceof Request ? input.url : String(input);
      const url = new URL(address, window.location.href);
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
      if (url.pathname === `/v1/admin/catalog/products/${saved.id}/history`) {
        historyReads += 1;
        if (historyReads === 1) await historyGate;
      }
      if (failProduct && method === 'GET' && url.pathname === `/v1/admin/catalog/products/${saved.id}`) {
        throw new TypeError('Expected product reload transport failure');
      }
      return response;
    };
    globalThis.fetch = Object.assign(deliver, { preconnect: original.preconnect });
    try {
      await visit(`/catalogo/${saved.id}`, createElement(ProductEditorPage), async (host) => {
        await waitFor(host, 'input[name="name"]');
        await waitFor(host, '[data-testid="product-history-skeleton"]');
        await enter(host, 'input[name="name"]', 'History lifetime saved');
        failProduct = true;
        await press(host, 'Salvar rascunho');
        await acceptWrite();
        await waitText(host, /Tentar de novo/u);
        await act(async () => { release(); });
        await waitText(host, /Ainda não publicado\./u);
        expect(host.querySelector('[data-testid="product-history-skeleton"]')).toBeNull();
        expect(historyReads).toBeGreaterThanOrEqual(2);
        failProduct = false;
        await press(host, 'Tentar de novo');
        await waitText(host, /A tela foi atualizada\./u);
        expect((await client.adminProduct(api.operatorToken, saved.id)).name).toBe('History lifetime saved');
      });
    } finally {
      release();
      globalThis.fetch = original;
    }
  });

  test('003/AC-029.1 keeps a pending publication when the following reads fail', async () => {
    const supply = '/catalogo/00000000-0000-4000-8000-000000000818';
    await visit(supply, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, '[aria-label^="Publicar"]');
      const original = globalThis.fetch.bind(globalThis);
      let remaining = 1;
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        let url = '';
        if (typeof input === 'string') {
          url = input;
        } else if (input instanceof URL) {
          url = input.href;
        } else {
          url = input.url;
        }
        const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
        if (
          remaining > 0
          && method === 'GET'
          && /\/v1\/admin\/catalog\/products\/[^/?]+(?:\/provenance)?(?:\?|$)/u.test(url)
        ) {
          remaining -= 1;
          return new Response(JSON.stringify({ code: 'unavailable' }), {
            status: 503,
            headers: { 'content-type': 'application/json' },
          });
        }
        return original(input, init);
      }) as typeof fetch;
      try {
        await press(host, 'Publicar');
        await press(control(host, dialog), 'Publicar no site');
        await waitFor(host, '[data-testid="site-refresh-pending"]');
        expect(host.textContent).toContain('Publicado, mas o site ainda não confirmou');
        await waitText(host, /Tentar de novo/u);
        expect(control(host, '[aria-label^="Publicar"]').hasAttribute('disabled')).toBe(true);
        expect(control(host, '[aria-label^="Arquivar"]').hasAttribute('disabled')).toBe(true);
        await press(host, 'Tentar de novo');
        await waitFor(host, '[data-testid="site-refresh-pending"]');
        await waitText(host, /Publicado, mas o site ainda não confirmou/u);
        const retryGone = async (start = Date.now()): Promise<void> => {
          const still = [...host.querySelectorAll('button')]
            .some((node) => node.textContent === 'Tentar de novo');
          if (!still) {
            return;
          }
          if (Date.now() - start >= 20000) {
            throw new Error('Retry stayed on the screen.');
          }
          await act(async () => FrontEndCoverage.pause(50));
          await retryGone(start);
        };
        await retryGone();
        expect(host.textContent).toContain('Publicado, mas o site ainda não confirmou');
        expect(host.textContent).not.toContain('A tela foi atualizada.');
        await waitFor(host, '[data-testid="product-history-list"]');
        expect(control(host, '[data-testid="product-history-list"]').textContent)
          .toContain('Versão');
      } finally {
        globalThis.fetch = original;
      }
    });
  });

  test('003/AC-029.1 retry restores the pending notice and keeps history', async () => {
    const supply = '/catalogo/00000000-0000-4000-8000-000000000818';
    await visit(supply, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, '[aria-label^="Publicar"]');
      // A filtered run starts with the unpublished supply. Publish once to
      // establish its own history without relying on another test.
      await press(host, 'Publicar');
      await press(control(host, dialog), 'Publicar no site');
      await waitFor(host, '[data-testid="site-refresh-pending"]');
      await waitFor(host, '[data-testid="product-history-list"]');
      expect(control(host, '[data-testid="product-history-list"]').textContent)
        .toContain('Versão');
      await press(host, 'Publicar');
      await press(control(host, dialog), 'Publicar no site');
      await waitFor(host, '[data-testid="site-refresh-pending"]');
      await waitText(host, /Publicado, mas o site ainda não confirmou/u);
      const original = globalThis.fetch.bind(globalThis);
      let failProduct = true;
      let failHistory = false;
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        let url = '';
        if (typeof input === 'string') {
          url = input;
        } else if (input instanceof URL) {
          url = input.href;
        } else {
          url = input.url;
        }
        const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
        if (
          failProduct
          && method === 'GET'
          && /\/v1\/admin\/catalog\/products\/[^/?]+(?:\?|$)/u.test(url)
        ) {
          failProduct = false;
          return new Response(JSON.stringify({ code: 'unavailable' }), {
            status: 503,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (
          failHistory
          && method === 'GET'
          && /\/v1\/admin\/catalog\/products\/[^/?]+\/history(?:\?|$)/u.test(url)
        ) {
          failHistory = false;
          return new Response(JSON.stringify({ code: 'unavailable' }), {
            status: 503,
            headers: { 'content-type': 'application/json' },
          });
        }
        return original(input, init);
      }) as typeof fetch;
      try {
        await press(host, 'Salvar rascunho');
        await acceptWrite();
        await waitText(host, /O catálogo não respondeu/u);
        await waitText(host, /Tentar de novo/u);
        failHistory = true;
        await press(host, 'Tentar de novo');
        const retryGone = async (start = Date.now()): Promise<void> => {
          const still = [...host.querySelectorAll('button')]
            .some((node) => node.textContent === 'Tentar de novo');
          if (!still) {
            return;
          }
          if (Date.now() - start >= 20000) {
            throw new Error('Retry stayed on the screen.');
          }
          await act(async () => FrontEndCoverage.pause(50));
          await retryGone(start);
        };
        await retryGone();
        expect(host.textContent).toContain('Publicado, mas o site ainda não confirmou');
        const readErrors = [...host.querySelectorAll('[role=alert]')]
          .map((node) => node.textContent ?? '')
          .filter((text) => text.includes('O catálogo não respondeu'));
        expect(readErrors).toHaveLength(1);
        expect(readErrors[0]).toContain('Histórico: O catálogo não respondeu');
        expect(host.textContent).not.toContain('A tela foi atualizada.');
        expect(control(host, '[data-testid="product-history-list"]').textContent)
          .toContain('Versão');
        await api.completeCatalogRefresh();
        await waitFor(host, '[data-testid="site-refresh-ok"]');
        expect(host.querySelector('[data-testid="site-refresh-pending"]')).toBeNull();
        // A later failed reload must preserve the retry action even after a second failure.
        failProduct = true;
        await press(host, 'Salvar rascunho');
        await acceptWrite();
        await waitText(host, /Tentar de novo/u);
        failProduct = true;
        await press(host, 'Tentar de novo');
        await waitText(host, /O catálogo não respondeu/u);
        await press(host, 'Tentar de novo');
        await waitText(host, /A tela foi atualizada/u);
        expect(host.textContent).not.toContain('Histórico: O catálogo não respondeu');
      } finally {
        globalThis.fetch = original;
      }
    });
  });

  test('003/AC-017.1 enforces payout evidence and records commission decisions', async () => {
    await visit('/afiliados', createElement(AffiliatesPage), async (host) => {
      const row = '[data-testid="affiliate-row-coverage-aff"]';
      await waitFor(host, row);
      const setting = control(host, '[data-testid="commission-setting"]');
      await enter(setting, 'input', '12,34');
      await click(setting, 'button[type="submit"]');
      await acceptWrite();
      await waitText(host, /Novos cadastros pelo link geram/u);
      expect(field(setting, 'input').value).toBe('12,34');
      await enter(setting, 'input', '0');
      await click(setting, 'button[type="submit"]');
      await acceptWrite();
      await waitText(host, /Comissão desligada/u);
      expect(field(setting, 'input').value).toBe('0,00');
      await click(host, row);
      const detail = '[data-testid="affiliate-detail"]';
      await waitFor(host, detail);
      const drawer = control(host, detail);
      const submit = 'button[type="submit"]';
      await press(drawer, 'Rejeitar');
      const rejection = control(host, dialog);
      await enter(rejection, 'textarea', 'curt');
      expect(control(rejection, submit).hasAttribute('disabled')).toBe(true);
      await enter(rejection, 'textarea', 'Conta bancária divergente');
      await click(rejection, submit);
      await waitText(drawer, /Motivo: Conta bancária divergente/u);
      expect(drawer.textContent).toContain('Rejeitado com o motivo registrado.');
      await press(drawer, 'Marcar como pago');
      const payment = control(host, dialog);
      await enter(payment, 'input[type="date"]', new Date().toISOString().slice(0, 10));
      expect(control(payment, submit).hasAttribute('disabled')).toBe(true);
      await enter(payment, 'input[maxlength="120"]', 'PIX-024');
      await click(payment, submit);
      await waitText(drawer, /ref\. PIX-024/u);
      expect(drawer.textContent).toContain('Marcado como pago.');
      await press(drawer, 'Comissões (1)');
      await press(drawer, 'Aprovar');
      await click(control(host, dialog), submit);
      await waitText(drawer, /Aprovado\./u);
      expect(control(drawer, '[data-testid="affiliate-balance"]').textContent).toContain('20,00');
    });
  });

  test('009/T-053 real session activity keeps the sheet category draft and metadata lifetime', async () => {
    const unused = await client.adminCreateCategory(api.operatorToken, {
      slug: 'sheet-activity-category', namePt: 'Categoria de atividade', nameEn: 'Activity category', color: null,
    });
    const original = globalThis.fetch;
    let usageReads = 0;
    const deliver = async (input: RequestInfo | URL, init?: RequestInit) => {
      const address = input instanceof Request ? input.url : String(input);
      const url = new URL(address, window.location.href);
      if (url.pathname === '/v1/admin/catalog/products' && !url.searchParams.has('type')) usageReads += 1;
      return original(input, init);
    };
    globalThis.fetch = Object.assign(deliver, { preconnect: original.preconnect });
    try {
      await visit(`/catalogo/${firstProduct}`, createElement(ProductEditorPage), async (host) => {
        await waitFor(host, `select[name="categoryId"] option[value="${unused.id}"]`);
        const category = host.querySelector('select[name="categoryId"]');
        if (!(category instanceof HTMLSelectElement)) throw new Error('Missing sheet category');
        await act(async () => {
          category.value = unused.id;
          category.dispatchEvent(new window.Event('change', { bubbles: true }));
        });
        const before = usageReads;
        await act(async () => {
          await FrontEndCoverage.pause(10);
          await client.adminMe(api.operatorToken);
          await FrontEndCoverage.pause(20);
        });
        expect(before).toBeGreaterThan(0);
        expect(usageReads).toBe(before);
        expect(category.value).toBe(unused.id);
      });
    } finally {
      globalThis.fetch = original;
    }
  });

  test('009/FR-019 and FR-030 save an explicit false refrigeration value', async () => {
    const saved = await client.adminProduct(api.operatorToken, firstProduct);
    await client.adminUpdateProduct(api.operatorToken, firstProduct, {
      ...saved,
      categoryId: saved.categoryId ?? categoryId,
      facts: { ...saved.facts, needsRefrigeration: true },
    });
    await visit(`/catalogo/${firstProduct}`, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, 'input[name="needsRefrigeration"]');
      const checkbox = host.querySelector('input[name="needsRefrigeration"]');
      if (!(checkbox instanceof HTMLInputElement)) throw new Error('Missing refrigeration.');
      expect(checkbox.checked).toBe(true);
      await act(async () => checkbox.click());
      await press(host, 'Salvar rascunho');
      await acceptWrite();
      await waitText(host, /Rascunho salvo/u);
      const stored = await client.adminProduct(api.operatorToken, firstProduct);
      expect(stored.facts.needsRefrigeration).toBe(false);
    });
  });
});
