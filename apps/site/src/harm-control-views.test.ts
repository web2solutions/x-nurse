import {
  afterAll, beforeAll, describe, expect, mock, spyOn, test,
} from 'bun:test';
import {
  ApiClient, collateralKnowledgeSchema, type Product, type StackSummary,
} from '@x-nurse/contracts';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { UiLocaleProvider } from '@x-nurse/ui';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { catalog } from './lib/catalog';
import { harmSignals } from './lib/compound-scenes';
import { harmCompounds, harmItems } from './lib/harm-items';
import { SiteLocaleProvider } from './components/site-locale-provider';

function inPortuguese(view: ReactNode): ReactNode {
  return createElement(
    SiteLocaleProvider,
    { locale: 'pt', children: createElement(UiLocaleProvider, { locale: 'pt', children: view }) },
  );
}

mock.module('server-only', () => ({}));
mock.module('./lib/site-request-locale', () => ({
  requestLocale: async () => 'pt' as const,
  requestPath: async () => '/pt',
}));

/** What the address holds: a choice of the list changes it, without another page (039/FR-005). */
const chosenIn = () => `${window.location.pathname}${window.location.search}`;
mock.module('next/navigation', () => ({
  useRouter: () => ({ prefetch: () => undefined }),
  usePathname: () => '/controle-de-danos',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => { throw new Error('notFound'); },
}));

const product = (
  slug: string,
  name: string,
  type: Product['type'],
  productClass: string | null = null,
) => ({
  id: slug,
  slug,
  name,
  type,
  categoryId: null,
  facts: { halfLife: type === 'supply' ? '7D' : null, primaryRoute: 'Oral' },
  texts: {},
  profile: { synonyms: [], productClass, doseFrequency: null },
  components: [],
} as unknown as Product);
const source = (title: string) => ({ sourceTitle: title, sourceUrl: `https://example.test/${title}` });
const point = (y: number, z = 0.2) => ({
  x: 0.1, y, z, concepts: ['FMA1'],
});
const place = (slug: string, name: string, y: number, system: string | null, women = true) => ({
  slug, name, system, men: point(y), women: women ? point(y - 0.1) : null,
});

const steroids = ['Testosterona', 'Trembolona', 'Oxandrolona', 'Boldenona'].map((name) => product(name.toLowerCase(), name, 'steroid'));
const drugs = Array.from({ length: 8 }, (_, at) => product(`farmaco-${at}`, `Fármaco ${at}`, 'supply', 'Antiandrogen'));
const saw = product('saw-palmetto', 'Saw Palmetto', 'supplement', 'Botanical');
const products = [...steroids, ...drugs, saw];
const said = (
  productSlug: string,
  collateralSlug: string,
  role: 'cause' | 'control' | 'limit',
  kind: string,
  scope = 'compound',
) => ({
  productSlug, collateralSlug, role, scope, kind, statement: `${productSlug} em ${collateralSlug}, ${kind}.`, ...source(`${kind}-${productSlug}-${role}`),
});
const acts = (
  collateralSlug: string,
  at: string,
  sex: string,
  what: string,
  look: string | null = null,
) => ({
  collateralSlug, placeSlug: at, sex, what, how: `Como: ${what}.`, look, ...source(`efeito-${at}-${sex}`),
});
const places = [
  place('couro', 'Couro cabeludo', 1.4, null), place('coracao', 'Coração', 0.8, 'cardiovascular'),
  place('prostata', 'Próstata', -0.1, 'reproductive', false), place('rosto', 'Rosto', 1.1, null),
];
const collateral = (slug: string, label: string, at: string | null, care = false) => ({
  slug,
  name: label,
  label,
  summary: `Resumo de ${label}.`,
  place: at,
  care: care ? { text: `Cuidar de ${label}.`, ...source(`cuidado-${slug}`) } : null,
});
const knowledge = collateralKnowledgeSchema.parse({
  collaterals: [
    collateral('dht', 'DHT', 'prostata'), collateral('queda', 'Queda de cabelo', 'couro', true),
    collateral('coracao', 'Coração', 'coracao', true), collateral('humor', 'Humor', null),
  ],
  evidence: [
    said('testosterona', 'dht', 'cause', 'trial'), said('saw-palmetto', 'dht', 'control', 'review'),
    ...steroids.map(({ slug }, at) => said(slug, 'queda', 'cause', 'cohort', at ? 'class' : 'compound')),
    ...drugs.map(({ slug }) => said(slug, 'queda', 'control', 'label')),
    said('farmaco-0', 'queda', 'limit', 'case-report'), said('trembolona', 'coracao', 'cause', 'meta-analysis'),
    said('farmaco-1', 'humor', 'control', 'record', 'class'),
  ],
  paths: [{
    causeSlug: 'dht', effectSlug: 'queda', statement: 'DHT encurta o fio.', ...source('caminho'),
  }],
  effects: [
    acts('dht', 'prostata', 'men', 'Próstata maior'), acts('queda', 'couro', 'men', 'Entradas', 'hairline'),
    acts('queda', 'couro', 'women', 'Fio ralo no topo', 'crown'), acts('queda', 'rosto', 'women', 'Pelo grosso', 'hair'),
  ],
  places,
  classes: [{ name: 'Botanical', label: 'Botânico', plant: true }, { name: 'Antiandrogen', label: 'Antiandrógeno', plant: false }],
});
const stacks = [{ slug: 'pct', name: 'Pós-ciclo', memberSlugs: ['farmaco-0'] }] as unknown as StackSummary[];
const signals = harmSignals(harmItems(products, [], knowledge.evidence), {
  ...knowledge, contexts: [], compounds: harmCompounds(products, [], knowledge.evidence),
});
const at = (key: string) => signals.findIndex((own) => own.key === key);

async function mount(view: ReactNode) {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => { root.render(inPortuguese(view)); });
  const find = <T extends HTMLElement = HTMLElement>(selector: string, text = ''): T => {
    const found = [...host.querySelectorAll<T>(selector)]
      .find((own) => own.textContent?.includes(text));
    if (!found) throw new Error(`Missing ${selector} ${text}`);
    return found;
  };
  return {
    host,
    find,
    fire: async (target: Element, ...events: Event[]) => {
      await act(async () => { events.forEach((event) => target.dispatchEvent(event)); });
    },
    close: async () => {
      await act(async () => { root.unmount(); });
      host.remove();
    },
  };
}
const click = (init: MouseEventInit = {}) => new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
const over = (type: 'over' | 'out') => new PointerEvent(`pointer${type}`, { bubbles: true });
const key = (name: string) => new KeyboardEvent('keydown', { key: name, bubbles: true });

describe('the views of harm control (023/FR-017, FR-022, 005/FR-037)', () => {
  const reads = [
    spyOn(catalog, 'publicProducts').mockImplementation(async () => products),
    spyOn(catalog, 'publicHarmControl').mockImplementation(async () => []),
    spyOn(catalog, 'publicCollaterals').mockImplementation(async () => knowledge),
    spyOn(catalog, 'publicStacks').mockImplementation(async () => stacks),
  ];
  const facts = spyOn(catalog, 'publicProductFacts');
  beforeAll(() => { FrontEndCoverage.ensureDom(); });
  afterAll(() => { [...reads, facts].forEach((read) => read.mockRestore()); });

  test('a collateral lists where it acts, who causes it, what is used, and every source', async () => {
    const { CollateralGroups } = await import('./components/guides/collateral-groups');
    const all = await mount(await FrontEndCoverage.resolveServerTree(
      createElement(CollateralGroups, { signals, stacks, locale: 'pt' }),
      [CollateralGroups],
    ));
    const own = all.find('[data-collateral="queda"]');
    const text = own.textContent!;
    // Where, in whom, and how (023/AC-022.1).
    expect([...own.querySelectorAll('[data-testid="effects"] h4')].map((title) => title.textContent))
      .toEqual(['Em homens', 'Em mulheres']);
    expect(text).toContain('Como: Entradas.');
    // The compound named by itself comes first; the rest of its class waits behind a tap.
    expect(text).toContain('3 pela classe');
    expect(own.querySelector('a[href="/pt/harm-control?faixa=queda&uso=testosterona"]')).not.toBeNull();
    // Saw palmetto acts on DHT, which leads to hair loss (023/AC-017.1).
    expect(text).toContain('Age na causa: DHT');
    expect(text).toContain('Vem de');
    expect(all.find('[data-collateral="dht"]').textContent).toContain('Leva a');
    expect(own.querySelector('[data-testid="limits"]')?.textContent).toContain('Relato de caso');
    expect(text).toContain('Cuidar de Queda de cabelo.');
    expect(text).toContain('1 stack com estes itens');
    expect(text).toMatch(/Mais \d+ fontes/u);
    // A source about a class says so, and names no product.
    expect(all.find('[data-collateral="humor"]').textContent).toContain('Registro químico, sobre a classe');
    own.querySelectorAll('[data-testid="evidence"] a').forEach((link) => (
      expect(link.getAttribute('href')).toStartWith('https://')));
    await all.close();
  });

  test('the index names each collateral in one line, with its care when nothing is used', async () => {
    const { CollateralIndex } = await import('./components/guides/collateral-groups');
    const html = renderToStaticMarkup(inPortuguese(createElement(CollateralIndex, { signals })));
    expect(html).toContain('href="/pt/harm-control?faixa=queda"');
    expect(html).toContain('mais 3');
    const hair = signals[at('queda')]!;
    expect(renderToStaticMarkup(inPortuguese(createElement(CollateralIndex, {
      signals: [{ ...hair, items: hair.items.slice(-1) }],
    })))).toContain('Planta, via DHT');
    expect(html).toContain('e mais 1');
    expect(html).toContain('Cuidar de Coração.');
  });

  test('a sheet shows its facts with sources, and nothing without them (023/AC-018.1)', async () => {
    const { ProductFacts } = await import('./components/guides/product-facts');
    facts.mockImplementationOnce(async () => [
      { field: 'route', value: 'via oral', ...source('bula') }, { field: 'caution', value: 'não use na gravidez', ...source('anvisa') },
    ] as never);
    const html = renderToStaticMarkup(await ProductFacts({ slug: 'saw-palmetto' }));
    // The warning comes before any other fact.
    expect(html.indexOf('Não use na gravidez')).toBeLessThan(html.indexOf('Via oral'));
    expect(html).toContain('href="https://example.test/anvisa"');
    facts.mockImplementationOnce(async () => { throw new Error('offline'); });
    expect(await ProductFacts({ slug: 'saw-palmetto' })).toBeNull();
  });

  test('a sheet leads to its collaterals, seen from the item and from the compound (023/AC-008.4, AC-016.3)', async () => {
    const { HarmLinks } = await import('./components/guides/harm-links');
    const item = renderToStaticMarkup(await HarmLinks({ product: saw }));
    expect(item).toContain('Usado para controlar');
    expect(item).toContain('Age na causa: DHT.');
    expect(item).toContain('Também se usa');
    const compound = renderToStaticMarkup(await HarmLinks({ product: steroids[0]! }));
    expect(compound).toContain('Colaterais com Testosterona, e o que se usa');
    expect(compound).toContain('href="/pt/harm-control?uso=testosterona&amp;faixa=queda"');
    expect(compound).toContain('testosterona em queda, cohort.');
    expect(await HarmLinks({ product: product('creatina', 'Creatina', 'supplement') })).toBeNull();
  });

  test('the sheet of a supply opens with its point on the body and its stacks (005/AC-030.1)', async () => {
    const { SheetOpening } = await import('./components/guides/sheet-opening');
    const opened = async (own: Product) => mount(await FrontEndCoverage.resolveServerTree(
      createElement(SheetOpening, { product: own, sequence: '' }),
      [SheetOpening],
    ));
    const drug = await opened(drugs[0]!);
    expect(drug.find('[aria-label="Colaterais em que age"]').textContent).toBe('Queda de cabelo');
    expect(drug.host.textContent).toContain('Entra em 1 stack');
    await drug.close();
    // An item whose collateral has no point, and that is in no stack, opens without a scene.
    const none = await opened(product('novo', 'Novo', 'supply'));
    expect(none.host.textContent).toBe('');
    await none.close();
  });

  test('the guide opens a collateral in place, and shows men and women (005/AC-037.1 to AC-037.4)', async () => {
    const { GuideSignals } = await import('./components/guides/signal-stage');
    const guide = await mount(createElement(GuideSignals, { signals, color: '#2dd4bf' }));
    const board = guide.find('[data-testid="signal-stage"]');
    expect(board.dataset.sex).toBe('men');
    await guide.fire(guide.find('[aria-label="Em quem"] button', 'Mulher'), click());
    expect(board.dataset.sex).toBe('women');
    const focus = guide.find<HTMLSelectElement>('select[aria-label="Sistema em foco"]');
    focus.value = 'cardiovascular';
    await guide.fire(focus, new Event('change', { bubbles: true }));
    expect(board.dataset.system).toBe('cardiovascular');
    expect(guide.find('[data-testid="system-organs"]').textContent).toStartWith('Cardiovascular');

    const name = guide.find('nav[aria-label="Colateral"] button', 'Queda de cabelo');
    await guide.fire(name, over('over'), over('out'), new FocusEvent('focusin', { bubbles: true }), new FocusEvent('focusout', { bubbles: true }));
    await guide.fire(name, click());
    // Two effects in women, both seen from outside: the body shows its skin.
    expect(board.dataset.looks).toBe('crown,hair');
    expect(guide.host.textContent).toContain('Ilustração do efeito em um corpo sintético.');
    const effects = guide.find('[data-testid="signal-effects"]');
    const face = [...effects.querySelectorAll('button')].find((own) => own.textContent?.includes('Pelo grosso'))!;
    await guide.fire(face, over('over'));
    expect(guide.find('[data-testid="effect-how"]').textContent).toContain('Como: Pelo grosso.');
    await guide.fire(face, over('out'), click());
    expect(face.getAttribute('aria-pressed')).toBe('true');
    expect(board.dataset.looks).toBe('hair');
    await guide.fire(face, click());
    expect(face.getAttribute('aria-pressed')).toBe('false');
    // The name of an item under the pointer brings what its source says.
    await guide.fire(guide.find('[data-testid="signal-items"] a', 'Fármaco 0'), over('over'));
    expect(guide.host.textContent).toContain('Cuidado: Fármaco 0');
    await guide.fire(guide.find('[data-testid="signal-causes"] a', 'Testosterona'), over('over'));
    expect(guide.host.textContent).toContain('testosterona em queda, cohort.');
    expect(guide.find('[data-testid="signal-items"]').textContent).toContain('mais 2');
    await guide.fire(guide.find('[data-back]'), click());
    expect(guide.host.querySelector('[data-testid="signal-items"]')).toBeNull();
    await guide.close();
  });

  test('the points answer to the keyboard, as collaterals and then as effects', async () => {
    const { GuideSignals } = await import('./components/guides/signal-stage');
    const guide = await mount(createElement(GuideSignals, { signals, color: '#2dd4bf' }));
    const stage = guide.find('[role="application"], [data-testid="signal-stage"] [tabindex="0"]');
    await guide.fire(stage, key('End'));
    expect(guide.host.querySelector('[data-back]')).not.toBeNull();
    await guide.fire(stage, key('Escape'));
    expect(guide.host.querySelector('[data-back]')).toBeNull();
    await guide.fire(guide.find('[aria-label="Em quem"] button', 'Mulher'), click());
    await guide.fire(guide.find('nav[aria-label="Colateral"] button', 'Queda de cabelo'), click());
    await guide.fire(stage, key('Home'));
    expect(guide.host.querySelectorAll('[data-testid="signal-effects"] [aria-pressed="true"]').length)
      .toBeGreaterThan(1);
    // The first Escape leaves the place, and the next one leaves the collateral.
    await guide.fire(stage, key('Escape'));
    expect(guide.host.querySelector('[data-back]')).not.toBeNull();
    await guide.fire(stage, key('Escape'));
    expect(guide.host.querySelector('[data-back]')).toBeNull();
    await guide.close();
  });

  test('a domain without its records fails, and never says that none is stored (023/AC-017.5)', async () => {
    const { harmCatalog } = await import('./lib/harm-control');
    const offline = async () => { throw new Error('offline'); };
    reads[2]!.mockImplementationOnce(offline);
    await expect(harmCatalog()).rejects.toThrow('offline');
    reads[1]!.mockImplementationOnce(offline);
    await expect(harmCatalog()).rejects.toThrow('offline');
  });

  test('the live supply count of the home is hidden while its sources cannot be read (023/AC-017.5)', async () => {
    const { LiveCounts } = await import('./components/live-counts');
    const offline = async () => { throw new Error('offline'); };
    const known = spyOn(ApiClient.prototype, 'publicCollaterals').mockImplementation(offline);
    const live = [
      known,
      spyOn(ApiClient.prototype, 'publicProducts').mockImplementation(async () => products),
      spyOn(ApiClient.prototype, 'publicHarmControl').mockImplementation(async () => []),
      ...(['publicFoods', 'publicStacks', 'publicExerciseCatalog', 'publicProgramCatalog'] as const)
        .map((read) => spyOn(ApiClient.prototype, read).mockImplementation(offline)),
    ];
    const { act } = await import('react');
    const home = await mount(createElement(
      'div',
      null,
      createElement(LiveCounts),
      createElement('li', { 'data-live-item': 'supply' }, createElement(
        'a',
        { 'data-live-section': 'supply', href: '/controle-de-danos' },
        createElement('span', { 'data-live-count': 'supply' }, 'antes'),
      )),
      createElement('span', { 'data-live-count': 'steroid' }, 'antes'),
    ));
    try {
      await FrontEndCoverage.waitUntilText(home.host, act, /fichas?/u);
      expect(home.find('[data-live-count="supply"]').textContent).toBe('');
      // The grid item leaves with its link; an invisible link must not leave an
      // empty cell behind (023/AC-017.5, PR 392 review).
      expect(home.find('[data-live-item="supply"]').hasAttribute('hidden')).toBe(true);
      known.mockImplementation(async () => knowledge);
      await act(async () => { window.dispatchEvent(new Event('focus')); });
      const count = harmItems(products, [], knowledge.evidence).length;
      await FrontEndCoverage.waitUntilText(home.host, act, new RegExp(`^${count} ficha`, 'u'));
      expect(home.find('[data-live-item="supply"]').hasAttribute('hidden')).toBe(false);
    } finally {
      await home.close();
      live.forEach((read) => read.mockRestore());
    }
  });

  test('a stale supply refresh cannot overwrite the latest paint (023/AC-017.5, PR 392 review)', async () => {
    const { LiveCounts } = await import('./components/live-counts');
    const offline = async () => { throw new Error('offline'); };
    const first = Promise.withResolvers<typeof knowledge>();
    const known = spyOn(ApiClient.prototype, 'publicCollaterals')
      .mockImplementationOnce(() => first.promise)
      .mockImplementation(offline);
    const live = [
      known,
      spyOn(ApiClient.prototype, 'publicProducts').mockImplementation(async () => products),
      spyOn(ApiClient.prototype, 'publicHarmControl').mockImplementation(async () => []),
      ...(['publicFoods', 'publicStacks', 'publicExerciseCatalog', 'publicProgramCatalog'] as const)
        .map((read) => spyOn(ApiClient.prototype, read).mockImplementation(offline)),
    ];
    const { act } = await import('react');
    const home = await mount(createElement(
      'div',
      null,
      createElement(LiveCounts),
      createElement('span', { 'data-live-count': 'supply', 'data-live-section': 'supply' }, 'antes'),
    ));
    try {
      // The focus refresh fails while the initial read remains open. Its newer
      // unknown state must survive the older read's later success.
      await act(async () => { window.dispatchEvent(new Event('focus')); });
      await FrontEndCoverage.waitUntilSelector(home.host, act, '[data-live-section][hidden]');
      first.resolve(knowledge);
      await act(async () => { await FrontEndCoverage.pause(100); });
      expect(home.find('[data-live-section="supply"]').hasAttribute('hidden')).toBe(true);
      expect(home.find('[data-live-count="supply"]').textContent).toBe('');
    } finally {
      first.resolve(knowledge);
      await home.close();
      live.forEach((read) => read.mockRestore());
    }
  });

  test('the list keeps the choice in the address, and a new tab stays with the browser', async () => {
    const { ListSignals } = await import('./components/guides/signal-stage');
    const hrefs = Object.fromEntries(['', ...signals.map((own) => own.key)].map((own) => [own, `/controle-de-danos?faixa=${own}`]));
    const list = (chosen: string) => createElement(ListSignals, {
      title: 'Controle de danos',
      signals,
      chosen,
      hrefs,
      use: {
        compounds: steroids.map((own) => ({
          slug: own.slug, name: own.name, type: own.type, href: '/x',
        })),
        chosen: chosen ? 'testosterona' : '',
        hrefs: { '': '/controle-de-danos', trembolona: '/controle-de-danos?uso=trembolona' },
      },
      kinds: [{
        label: 'Fármacos', count: 8, href: '/controle-de-danos?tipo=farmaco', on: true,
      }],
      stacksOf: { queda: [{ slug: 'pct', name: 'Pós-ciclo' }] },
      guide: '/guia/controle-de-danos',
      color: '#2dd4bf',
    });
    FrontEndCoverage.visit('/controle-de-danos');
    const rest = await mount(list(''));
    const name = rest.find('nav[aria-label="Colateral"] a', 'Queda de cabelo');
    const newTab = click({ metaKey: true });
    const left: boolean[] = [];
    // What this test page would do with the click is not what a browser does with a new tab.
    window.addEventListener('click', (event) => {
      left.push(!event.defaultPrevented);
      event.preventDefault();
    }, { once: true });
    await rest.fire(name, newTab);
    expect(left).toEqual([true]);
    expect(chosenIn()).toBe('/controle-de-danos');
    await rest.fire(name, click());
    expect(chosenIn()).toBe('/controle-de-danos?faixa=queda');
    const use = rest.find<HTMLSelectElement>('select[aria-label="O que está em uso?"]');
    use.value = 'trembolona';
    await rest.fire(use, new Event('change', { bubbles: true }));
    expect(chosenIn()).toBe('/controle-de-danos?uso=trembolona');
    await rest.close();

    const chosen = await mount(list('queda'));
    // DHT is the driver: its name stands on the body and leads to its own case (005/AC-037.3).
    await chosen.fire(chosen.find('[data-pin]', 'DHT'), click());
    expect(chosenIn()).toBe('/controle-de-danos?faixa=dht');
    expect(chosen.host.textContent).toContain('1 stack usa estes itens');
    await chosen.fire(chosen.find('[data-back]'), click());
    expect(chosenIn()).toBe('/controle-de-danos?faixa=');
    await chosen.close();
    expect(at('queda')).toBeGreaterThan(at('dht'));
  });
});
