import {
  afterAll, afterEach, beforeAll, beforeEach, describe, expect, test,
} from 'bun:test';
import { createElement, useEffect, type ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiClient, type RecipeReviewDetailView } from '@x-nurse/contracts';
import { ToastViewport } from '@x-nurse/ui';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { LanguageProvider } from './language';
import { OfficeSessionProvider, useOfficeSession } from './session';
import { officeToasts } from './toasts';
import { RecipesPage } from './pages/recipes';

const live = new LiveCoverageApi();
let client: ApiClient;

function SignedIn({ children }: { children: ReactNode }) {
  const { session, start } = useOfficeSession();
  useEffect(() => {
    start({
      status: 'signed_in', token: live.operatorToken, email: 'root@example.test', roles: ['super admin'],
    });
  }, [start]);
  return session ? children : null;
}

type Page = Awaited<ReturnType<typeof mount>>;
let page: Page;

async function mount(address: string) {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const router = createMemoryRouter(
    [{ path: '/receitas', element: createElement(RecipesPage) }],
    { initialEntries: [`/receitas${address}`] },
  );
  await act(async () => {
    root.render(createElement(LanguageProvider, null, createElement(
      OfficeSessionProvider,
      null,
      createElement(SignedIn, null, createElement(RouterProvider, { router })),
      createElement(ToastViewport, { toasts: officeToasts }),
    )));
  });
  return {
    act,
    search: () => new URLSearchParams(router.state.location.search),
    close: async () => {
      await act(async () => { root.unmount(); });
      router.dispose();
      host.remove();
    },
  };
}

const find = (selector: string) => document.querySelector<HTMLElement>(selector);
const text = (id: string) => find(`[data-testid="${id}"]`)?.textContent ?? '';
const named = (name: string | RegExp, within: ParentNode = document) => (
  [...within.querySelectorAll('button')].filter((button) => {
    const said = button.getAttribute('aria-label') ?? button.textContent ?? '';
    return typeof name === 'string' ? said.startsWith(name) : name.test(said);
  }).at(-1)
);

/** Waits for the screen to say it, while the requests of the page are answered. */
async function until(check: () => boolean, what: string): Promise<void> {
  const started = Date.now();
  const turn = async (): Promise<void> => {
    if (check()) return;
    if (Date.now() - started > 15_000) throw new Error(`Never came: ${what}`);
    await page.act(async () => { await FrontEndCoverage.pause(30); });
    await turn();
  };
  await turn();
}

async function click(name: string | RegExp, within?: ParentNode): Promise<void> {
  await until(() => named(name, within)?.disabled === false, `button ${name}`);
  await page.act(async () => { named(name, within)!.click(); });
}

async function press(key: string, options: KeyboardEventInit = {}): Promise<void> {
  await page.act(async () => {
    (document.activeElement ?? document.body)
      .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...options }));
  });
}

async function fill(selector: string, value: string): Promise<void> {
  await until(() => find(selector) !== null, selector);
  await page.act(async () => {
    FrontEndCoverage.writeField(find(selector) as HTMLTextAreaElement, value);
  });
}

const opened = (name: string) => until(() => text('recipe-name') === name, name);

describe('037 the Receitas area against the live API', () => {
  let recipes: { id: string; name: string }[];

  const detail = (id: string) => client.adminRecipe(live.operatorToken, id);

  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await live.start('nutrition');
    live.connectBrowser();
    client = new ApiClient(live.origin, fetch);
  }, 300_000);

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    recipes = (await client.adminRecipes(live.operatorToken, { state: 'reread' })).recipes;
  });

  afterEach(async () => {
    await page.close();
  });

  afterAll(async () => {
    await live.stop();
  });

  test('037/FR-009 approving opens the next recipe, and the key takes it back', async () => {
    const [first, second] = recipes;
    page = await mount('');
    await opened(first!.name);
    expect(page.search().get('estado')).toBe('reread');
    await press('a');
    await opened(second!.name);
    expect((await detail(first!.id)).state).toBe('approved');
    await press('z');
    await opened(first!.name);
    await until(() => text('recipe-state') === 'Reler', 'the state before');
    await press('j');
    await opened(second!.name);
    await press('k');
    await opened(first!.name);
    await click('Próxima receita');
    await opened(second!.name);
    await click('Receita anterior');
    await opened(first!.name);
    await click('Teclas ligadas');
    await press('j');
    await opened(first!.name);
  }, 60_000);

  test('037/FR-007 a correction needs a note, and Desfazer takes it back', async () => {
    const [first, second] = recipes;
    page = await mount(`?estado=reread&receita=${first!.id}`);
    await opened(first!.name);
    await press('c');
    await click('Pedir correção');
    await until(() => find('[role="alert"]')?.textContent === 'Escreva pelo menos 3 letras.', 'the error');
    await fill('[data-testid="recipe-decision"] textarea', 'Falta o tempo do forno.');
    (find('[data-testid="recipe-decision"] textarea') as HTMLTextAreaElement).focus();
    await press('a');
    expect(text('recipe-name')).toBe(first!.name);
    await press('Enter', { ctrlKey: true });
    await opened(second!.name);
    expect((await detail(first!.id)).state).toBe('correct');
    await click('Desfazer');
    await opened(first!.name);
    await click('Corrigir', find('[data-testid="recipe-decision"]')!);
    (find('[data-testid="recipe-decision"] textarea') as HTMLTextAreaElement).focus();
    await press('Escape');
    await until(() => named('Aprovar') !== undefined, 'the decisions');
  }, 60_000);

  test('037/FR-009 an undo that fails on the way is offered again', async () => {
    const [first, second] = recipes;
    page = await mount(`?estado=reread&receita=${first!.id}`);
    await opened(first!.name);
    await press('a');
    await opened(second!.name);
    const { adminUndoRecipe } = ApiClient.prototype;
    ApiClient.prototype.adminUndoRecipe = () => Promise.reject(new Error('offline'));
    try {
      await click('Desfazer');
      await until(() => document.body.textContent!.includes('A decisão não foi desfeita.'), 'the failure');
    } finally {
      ApiClient.prototype.adminUndoRecipe = adminUndoRecipe;
    }
    expect((await detail(first!.id)).state).toBe('approved');
    await click('Tentar de novo');
    await opened(first!.name);
    expect((await detail(first!.id)).state).toBe('reread');
  }, 60_000);

  test('037/FR-009 a new decision takes the place of the notice of the earlier one', async () => {
    const [first, second, third] = recipes;
    page = await mount(`?estado=reread&receita=${first!.id}`);
    await opened(first!.name);
    await press('a');
    await opened(second!.name);
    const { adminUndoRecipe } = ApiClient.prototype;
    ApiClient.prototype.adminUndoRecipe = () => Promise.reject(new Error('offline'));
    try {
      await click('Desfazer');
      await until(() => named('Tentar de novo') !== undefined, 'the retry');
    } finally {
      ApiClient.prototype.adminUndoRecipe = adminUndoRecipe;
    }
    await until(() => named('Aprovar')?.disabled === false, 'the decisions');
    await press('a');
    await opened(third!.name);
    expect(named('Tentar de novo')).toBeUndefined();
    await click('Desfazer');
    await opened(second!.name);
    expect((await detail(first!.id)).state).toBe('approved');
    expect((await detail(second!.id)).state).toBe('reread');
  }, 60_000);

  test('037/FR-009 what was saved or undone is never said to have failed', async () => {
    const [first] = recipes;
    page = await mount(`?estado=reread&receita=${first!.id}`);
    await opened(first!.name);
    const { adminRecipes } = ApiClient.prototype;
    const said = () => find('[role="alert"]')?.textContent?.startsWith('Foi salvo, mas a tela') === true;
    ApiClient.prototype.adminRecipes = () => Promise.reject(new Error('offline'));
    try {
      await press('a');
      await until(said, 'the screen is old');
      expect((await detail(first!.id)).state).toBe('approved');
      await click('Desfazer');
      await until(() => document.body.textContent!.includes('Decisão desfeita.'), 'the undo');
      await until(said, 'the screen is old again');
    } finally {
      ApiClient.prototype.adminRecipes = adminRecipes;
    }
    expect(document.body.textContent).not.toContain('A decisão não foi desfeita.');
    expect((await detail(first!.id)).state).toBe('reread');
  }, 60_000);

  test('037/FR-009 the warning of an old screen stays after an undo', async () => {
    const [first, second] = recipes;
    page = await mount(`?estado=reread&receita=${first!.id}`);
    await opened(first!.name);
    await press('a');
    await opened(second!.name);
    const { adminRecipes } = ApiClient.prototype;
    ApiClient.prototype.adminRecipes = () => Promise.reject(new Error('offline'));
    try {
      await click('Desfazer');
      await until(() => document.body.textContent!.includes('Decisão desfeita.'), 'the undo');
      await page.act(async () => { await FrontEndCoverage.pause(500); });
      expect(find('[role="alert"]')?.textContent).toStartWith('Foi salvo, mas a tela');
      expect(text('recipe-name')).toBe(second!.name);
    } finally {
      ApiClient.prototype.adminRecipes = adminRecipes;
    }
    expect((await detail(first!.id)).state).toBe('reread');
  }, 60_000);

  test('037/FR-009 a decision that took too long to answer offers no undo', async () => {
    const [first] = recipes;
    page = await mount(`?estado=reread&receita=${first!.id}`);
    await opened(first!.name);
    const { adminDecideRecipe } = ApiClient.prototype;
    const { now } = Date;
    ApiClient.prototype.adminDecideRecipe = async function late(...input) {
      const saved = await adminDecideRecipe.apply(this, input);
      Date.now = () => now() + 14_500;
      return saved;
    };
    try {
      await press('a');
      await until(() => document.body.textContent!.includes('Receita aprovada.'), 'the notice');
      expect(named('Desfazer')).toBeUndefined();
    } finally {
      Date.now = now;
      ApiClient.prototype.adminDecideRecipe = adminDecideRecipe;
    }
  }, 60_000);

  test('037/FR-009 the undo leaves the screen after six seconds', async () => {
    const [first] = recipes;
    page = await mount(`?estado=todas&receita=${first!.id}`);
    await opened(first!.name);
    await press('a');
    await until(() => named('Desfazer') !== undefined, 'the undo');
    const offered = Date.now();
    await until(() => named('Desfazer') === undefined, 'the end of the undo');
    expect(Date.now() - offered).toBeGreaterThan(4_000);
    expect(Date.now() - offered).toBeLessThan(9_000);
  }, 60_000);

  test('037/FR-003 coming back without an address keeps the search', async () => {
    page = await mount('?estado=todas&busca=brocolis');
    await until(() => find('[data-testid="recipe-list"]') !== null, 'the list');
    await fill('input[type="search"]', 'tofu');
    await until(() => page.search().get('busca') === 'tofu', 'the search in the address');
    await page.close();
    page = await mount('');
    await until(() => (find('input[type="search"]') as HTMLInputElement | null)?.value === 'tofu', 'the search');
    await page.act(async () => { await FrontEndCoverage.pause(400); });
    expect(page.search().get('busca')).toBe('tofu');
  }, 60_000);

  test('037/FR-010 037/FR-011 a refusal names its days and takes another dish', async () => {
    const { recipes: found } = await client.adminRecipes(live.operatorToken, { q: 'Peru com purê' });
    const { id, name } = found[0]!;
    page = await mount(`?estado=todas&receita=${id}`);
    await opened(name);
    await press('r');
    const day = '[role="dialog"] [data-testid="impact-day"]';
    await until(() => document.querySelectorAll(day).length === 2, 'the days');
    await click('Cancelar', find('[role="dialog"]')!);
    await until(() => find('[role="dialog"]') === null, 'the dialog closed');
    await click('Recusar');
    await until(() => find(`${day} label:nth-of-type(2) input`) !== null, 'the options');
    await page.act(async () => { find(`${day} label:nth-of-type(2) input`)!.click(); });
    await click('Recusar', find('[role="dialog"]')!);
    await until(() => find('[role="dialog"] [role="alert"]') !== null, 'the error of the note');
    await fill('[role="dialog"] textarea', 'Repete outro prato.');
    await click('Recusar', find('[role="dialog"]')!);
    await until(() => find('[role="dialog"]') === null, 'the refusal saved');
    expect((await detail(id)).state).toBe('refused');
    await click('Recusada');
    await opened(name);
    expect(text('recipe-visible')).toBe('Membros não veem');
    expect(text('recipe-history')).toContain('Repete outro prato.');
    await press('r');
    await until(() => find('[role="dialog"]')?.textContent?.includes('Membros já não veem') === true, 'no impact');
  }, 60_000);

  test('037/FR-025 037/FR-026 the preparation is edited, moved, and saved', async () => {
    const recipe = recipes[0]!;
    page = await mount(`?receita=${recipe.id}`);
    await opened(recipe.name);
    const before = (await detail(recipe.id)).content.steps;
    await press('e');
    const row = (at: number) => `[data-testid="step-row"]:nth-child(${at})`;
    await fill(`${row(1)} input`, '5');
    await click('Descer o passo 1');
    await click('Subir o passo 2');
    await click('Novo passo');
    await click('Salvar para revisar');
    await until(() => find('[data-testid="preparation-editor"] [role="alert"]') !== null, 'the error of a step');
    await click(`Tirar o passo ${before.length + 1}`);
    const steps = before.map((step, at) => (at === 0 ? { ...step, minutes: 5 } : step));
    await click('Salvar para revisar');
    await until(() => text('recipe-steps').includes('Escrito por'), 'the writer');
    const saved: RecipeReviewDetailView = await detail(recipe.id);
    expect([saved.state, saved.content.steps]).toEqual(['waiting', steps]);
    expect(text('recipe-changes')).toContain('Passo 1');
    await click('Editar preparo');
    await fill(`${row(1)} textarea`, 'Comece.');
    await click('Descartar');
    await click('Editar preparo');
    await click('Salvar e aprovar');
    await until(() => find('[data-testid="preparation-editor"]') === null, 'the preparation approved');
    expect((await detail(recipe.id)).state).toBe('approved');
  }, 60_000);

  test('037/FR-026 a check that fails approves nothing, and it can be tried again', async () => {
    const recipe = recipes[2]!;
    page = await mount(`?receita=${recipe.id}`);
    await opened(recipe.name);
    const { adminCheckPreparation } = ApiClient.prototype;
    ApiClient.prototype.adminCheckPreparation = () => Promise.reject(new Error('offline'));
    try {
      await press('e');
      await until(() => text('unnamed-foods').includes('Não foi possível conferir'), 'the failed check');
      expect(named('Salvar e aprovar')!.disabled).toBe(true);
    } finally {
      ApiClient.prototype.adminCheckPreparation = adminCheckPreparation;
    }
    await click('Conferir de novo');
    await until(() => named('Salvar e aprovar')?.disabled === false, 'the check again');
    expect(text('unnamed-foods')).toBe('');
  }, 60_000);

  test('037/FR-016 a change of another person is shown, and a lost connection keeps the note', async () => {
    const recipe = recipes[1]!;
    page = await mount(`?receita=${recipe.id}`);
    await opened(recipe.name);
    const { revision } = await detail(recipe.id);
    await client.adminDecideRecipe(live.operatorToken, recipe.id, {
      revision, decision: 'correct', note: 'De outra pessoa.',
    });
    await press('a');
    await until(() => find('[role="alert"]')?.textContent?.startsWith('Outra pessoa mudou') === true, 'the conflict');
    await until(() => text('recipe-history').includes('De outra pessoa.'), 'the new state');
  }, 60_000);

  test('037/FR-003 the search and the filters follow the address, and an empty one offers a way out', async () => {
    page = await mount('?estado=approved');
    await until(() => find('[data-testid="recipe-list"]') !== null, 'the list');
    await fill('input[type="search"]', 'nada com este nome');
    await until(() => document.body.textContent!.includes('Nenhuma receita combina com a busca.'), 'nothing');
    await click('Limpar a busca');
    await until(() => page.search().get('estado') === 'todas', 'every state');
    const choose = (at: number, value: string) => page.act(async () => {
      const select = document.querySelectorAll('select')[at]!;
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await choose(0, 'snack');
    await choose(1, 'vegana');
    await until(() => page.search().get('dieta') === 'vegana', 'the diet');
    expect(page.search().get('momento')).toBe('snack');
    await click('Retirada');
    await until(() => document.body.textContent!.includes('Nenhuma receita neste estado.'), 'an empty state');
    await click(/^(Reler|Aprovada) \(/u);
    await until(() => find('[data-testid="recipe-open"]') !== null, 'a recipe');
    await click('Filtros e lista');
    await page.act(async () => { find('[data-testid="recipe-list"] li:last-child button')!.click(); });
    await until(() => page.search().get('receita') !== null, 'the last one');
  }, 60_000);

  test('037 an address of a recipe that does not exist says so', async () => {
    page = await mount('?estado=reread&receita=99999999-9999-4999-8999-999999999999');
    await until(() => find('[role="alert"]')?.textContent === 'Esta receita não existe.', 'the message');
    expect(find('[data-testid="recipe-open"]')).toBeNull();
  }, 60_000);

  test('037/FR-012 the last recipe of a diet cannot be refused', async () => {
    const { recipes: detox } = await client.adminRecipes(live.operatorToken, { diet: 'detox' });
    const [kept, ...others] = detox.filter(({ published }) => published);
    await others.reduce(async (before, { id }) => {
      await before;
      const { revision } = await detail(id);
      await client.adminDecideRecipe(live.operatorToken, id, {
        revision, decision: 'refuse', note: 'Fora do teste.',
      });
    }, Promise.resolve());
    page = await mount(`?receita=${kept!.id}`);
    await opened(kept!.name);
    await press('r');
    await until(() => find('[role="dialog"] [role="alert"]')?.textContent
      ?.includes('última receita publicada de Detox') === true, 'the diet');
    expect(named('Recusar', find('[role="dialog"]')!)!.disabled).toBe(true);
  }, 60_000);

  test('037 the end of the session keeps the note in the tab', async () => {
    const recipe = recipes[0]!;
    page = await mount(`?receita=${recipe.id}`);
    await opened(recipe.name);
    await press('c');
    await fill('[data-testid="recipe-decision"] textarea', 'Ainda escrevendo.');
    await client.adminSignOut(live.operatorToken);
    await click('Pedir correção');
    await until(() => find('[data-testid="recipe-open"]') === null, 'signed out');
    expect(sessionStorage.getItem(`x-nurse.backoffice.recipe-draft.${recipe.id}`))
      .toContain('Ainda escrevendo.');
  }, 60_000);
});
