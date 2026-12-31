import {
  afterAll, beforeAll, describe, expect, mock, test,
} from 'bun:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { UiLocaleProvider } from '@x-nurse/ui';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { ChainSizes } from './components/guides/chain-sizes';
import { JarStage } from './components/guides/jar-stage';
import { TimeStage } from './components/guides/time-stage';
import { NutrientCompare, FoodReadingStrip } from './components/guides/nutrient-compare';
import { HeroFacts } from './components/hero-facts';
import { CalculationDiagram } from './components/UI/calculation-diagram';
import { SiteLocaleProvider } from './components/site-locale-provider';
import {
  MoleculeArt, ProductGlyph, StructureArt, TrainingGlyph,
} from './components/illustrations';
import { PublicLearningArt } from './components/UI/public-learning-art';
import { CompoundDossier } from './components/compound-dossier';
import { SiteSearch } from './components/site-search';

const api = new LiveCoverageApi();

mock.module('next/font/local', () => ({
  default: () => ({ className: 'font', variable: '--font', style: { fontFamily: 'font' } }),
}));
mock.module('server-only', () => ({}));

mock.module('./lib/site-request-locale', () => ({
  requestLocale: async () => 'pt' as const,
  requestPath: async () => '/pt',
}));

mock.module('next/navigation', () => ({
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    prefetch: () => undefined,
    back: () => undefined,
  }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('notFound');
  },
  redirect: () => {
    throw new Error('redirect');
  },
  permanentRedirect: () => {
    throw new Error('permanentRedirect');
  },
}));

async function mount(view: ReactNode): Promise<{
  host: HTMLElement;
  act: typeof import('react').act;
  close: () => Promise<void>;
}> {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(createElement(
      SiteLocaleProvider,
      { locale: 'pt', children: createElement(UiLocaleProvider, { locale: 'pt', children: view }) },
    ));
  });
  await FrontEndCoverage.waitUntilSettled(host, act);
  return {
    host,
    act,
    close: async () => {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe('024/FR-006 remaining public site widgets and protocol links', () => {
  beforeAll(async () => {
    process.env.SITE_PUBLIC_READS_CACHE = 'off';
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start();
    await api.seedFoodComparisons();
    api.connectBrowser();
    // The page reads the index once, so every search of this file shares it.
    api.searchIndex = [
      ...Array.from({ length: 42 }, (_, index) => ({
        id: `entry-${index}`,
        kind: 'peptide',
        title: `Registro ${index}`,
        href: `/peptideos/entry-${index}`,
        hint: 'Peptídeo',
        snippet: 'Resumo',
        keywords: 'registro',
      })),
      {
        id: 'bpc-157',
        kind: 'peptide',
        title: 'BPC-157',
        href: '/peptideos/bpc-157',
        hint: 'Peptídeo',
        snippet: 'BPC-157',
        keywords: 'bpc',
      },
    ];
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/T-007 024/AC-006.2 renders reproducible decorative glyphs for all catalogs', () => {
    [ProductGlyph, TrainingGlyph].forEach((Glyph) => {
      const icons = ['a', 'b', 'c'].map((seed) => {
        const glyph = renderToStaticMarkup(createElement(Glyph, { seed }));
        expect(glyph).toContain('viewBox="0 0 64 64"');
        expect(glyph).toContain('aria-hidden="true"');
        expect(glyph).toBe(renderToStaticMarkup(createElement(Glyph, { seed })));
        return glyph;
      });
      expect(new Set(icons).size).toBe(3);
    });
    const molecule = renderToStaticMarkup(createElement(MoleculeArt, {}));
    expect(molecule.match(/<polygon /gu)).toHaveLength(4);
    expect(renderToStaticMarkup(createElement(StructureArt, {}))).toContain('viewBox="0 0 240 180"');
    const food = renderToStaticMarkup(createElement(PublicLearningArt, { kind: 'nutrition' }));
    const exercise = renderToStaticMarkup(createElement(PublicLearningArt, { kind: 'training' }));
    expect(food).toContain('aria-hidden="true"');
    expect(exercise).toContain('aria-hidden="true"');
    expect(food).not.toBe(exercise);
  });

  test('024/T-007 024/AC-006.2 groups class, studies and ranges under the recorded compound', () => {
    const data = {
      type: 'steroid',
      productClass: 'Oral',
      route: 'oral',
      frequency: 'daily',
      halfLife: '4 HR',
      cycleMinWeeks: 3,
      cycleMaxWeeks: 5,
      maxEfficacyWeeks: 6,
      weeklyDecayFactor: 0.01379,
      pctRequired: true,
      ancillaryRequired: true,
      leanMassMaleLb: 0.34,
      leanMassFemaleLb: 0.21,
      fatLossMaleLb: 0.1,
      fatLossFemaleLb: null,
      trialCount: 5,
      trialsWithArms: 3,
    };
    const dossier = renderToStaticMarkup(createElement(CompoundDossier, {
      ...data,
      classification: {
        mesh: ['Test class'],
        ghs: ['H300'],
        atc: 'A12',
        maxPhase: 2,
        target: 'Test target',
        food: 'with-food',
        contraindications: ['pregnancy'],
      },
    }));
    expect(dossier).toContain('data-compound-domain="oral"');
    expect(dossier).toContain('3–5');
    expect(dossier).toContain('0.014');
    expect(dossier).toContain('Test class');
    expect(dossier).toContain('Test target');
    expect(dossier).toContain('data-testid="compound-trials"');
    expect(dossier).toContain('data-testid="compound-rates"');
    const single = renderToStaticMarkup(createElement(CompoundDossier, {
      ...data, cycleMinWeeks: 5, classification: null, trialCount: 0, trialsWithArms: 0,
    }));
    expect(single).not.toContain('5–5');
    expect(single).not.toContain('data-testid="compound-trials"');
  });

  test('024/T-007 024/AC-006.2 renders public versions as paragraphs with the publication day', async () => {
    const { PublishedLegalPage } = await import('./components/legal-page');
    const views = [
      { title: 'Política de privacidade', kind: 'privacy' as const },
      { title: 'Termos de uso', kind: 'terms' as const },
    ];
    views.forEach(({ title, kind }) => {
      const view = renderToStaticMarkup(createElement(PublishedLegalPage, {
        title,
        document: {
          kind,
          version: 4,
          bodyPt: 'Introdução.\n\nSegunda parte.',
          bodyEn: 'Introduction.',
          publishedAt: '2026-11-19T00:15:00.000Z',
          changeNote: null,
          publishedByEmail: 'editor@example.test',
          acceptances: 3,
        },
      }));
      expect(view).toContain('Versão 4');
      expect(view).toContain('19/11/2026');
      expect(view).toContain('<p>Introdução.</p><p>Segunda parte.</p>');
      expect(view).not.toContain('editor@example.test');
    });
  });

  test('024/T-007 024/AC-006.2 expands category choices and narrows to strong evidence', async () => {
    const { GoalFinder } = await import('./components/home-lab');
    const goals = Array.from({ length: 13 }, (_, index) => ({
      slug: `goal-${index}`,
      name: `Categoria ${index}`,
      href: '/peptideos',
      total: 14 - index,
      strong: 1,
    }));
    const view = await mount(createElement(GoalFinder, { goals }));
    const { act, host } = view;
    expect(host.querySelectorAll('[role="radio"]')).toHaveLength(12);
    const all = host.querySelector<HTMLButtonElement>('button:not([role="radio"])');
    if (!all) throw new Error('No expansion for hidden categories.');
    await act(async () => { all.click(); });
    const last = host.querySelectorAll<HTMLButtonElement>('[role="radio"]')[12];
    const onlyStrong = host.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (!last || !onlyStrong) throw new Error('Missing category controls.');
    await act(async () => { last.click(); });
    await act(async () => { onlyStrong.click(); });
    expect(host.querySelector('a')?.getAttribute('href'))
      .toBe('/peptideos?categoria=goal-12&evidencia=A');
    expect(host.querySelector('[aria-live="polite"]')?.textContent).toContain('1 ficha');
    await view.close();
  });

  test('024/T-007 024/AC-006.2 caps search results and keeps the address in sync', async () => {
    const { SearchScreen } = await import('./components/search-screen');
    FrontEndCoverage.visit('/buscar?q=registro');
    const view = await mount(createElement(SearchScreen));
    const { host, act } = view;
    try {
      await FrontEndCoverage.waitUntilText(host, act, /Mostrando 40/u);
      expect(host.querySelectorAll('li a[href^="/peptideos/entry-"]')).toHaveLength(40);
      expect(host.textContent).toContain('Mostrando 40 de 42');
      const input = host.querySelector<HTMLInputElement>('#busca-q');
      if (!input) throw new Error('No catalog search input.');
      await act(async () => {
        FrontEndCoverage.writeField(input, 'inexistente');
      });
      expect(host.textContent).toContain('Nada publicado contém esse texto.');
      await act(async () => { await FrontEndCoverage.pause(250); });
      expect(new URLSearchParams(window.location.search).get('q')).toBe('inexistente');
      expect(host.querySelector('li a[href^="/peptideos/entry-"]')).toBeNull();
    } finally {
      await view.close();
      window.history.replaceState(null, '', '/');
    }
  });

  test('024/T-007 024/AC-006.2 exposes the same arithmetic in both responsive diagrams', () => {
    const view = renderToStaticMarkup(createElement(
      SiteLocaleProvider,
      {
        locale: 'pt',
        children: createElement(CalculationDiagram, {
          mass: 5, water: 2, concentration: 2.5, flow: 'column',
        }),
      },
    ));
    expect(view.match(/5 mg divididos por 2 mL resultam em 2,5 mg\/mL/gu)).toHaveLength(2);
    expect(view).toContain('viewBox="0 0 170 230"');
    expect(view).toContain('viewBox="0 0 440 145"');
  });

  test('024/T-007 024/AC-006.2 labels published facts and links storage details', () => {
    const facts = {
      dose: '250 mcg',
      halfLife: '4 h',
      route: 'Oral',
      oral: true,
      injectable: false,
      presentation: 'Frasco',
      storage: '2–8 °C',
      frequency: '3 vezes',
      afterDays: 14,
      afterText: '14 dias',
    };
    const view = renderToStaticMarkup(createElement(HeroFacts, facts));
    expect(view).toContain('href="#armazenamento"');
    expect(view).toContain('14 dias');
    expect(view).toContain('Frequência descrita');
    expect(view.match(/<svg/gu)).toHaveLength(7);
    const routes = [
      {
        frequency: 'semanal', oral: false, injectable: true, route: 'Subcutânea',
      },
      {
        frequency: 'daily', oral: false, injectable: false, route: 'Tópica',
      },
    ];
    routes.forEach((route) => {
      const item = renderToStaticMarkup(createElement(HeroFacts, { ...facts, ...route }));
      expect(item).toContain(route.route);
      expect(item).toContain(route.frequency);
    });
  });

  test('024/T-007 024/AC-006.2 distinguishes conflicting nutrients from comparable values', async () => {
    const fields = [
      {
        field: 'vitaminD', gap: false, conflict: false, values: [{ kind: 'confirmed' as const, value: 15 }],
      },
      {
        field: 'iron', gap: false, conflict: false, values: [{ kind: 'working' as const, value: 20 }],
      },
      {
        field: 'leucine', gap: false, conflict: false, values: [{ kind: 'snapshot' as const, value: 2 }],
      },
      {
        field: 'fiber',
        gap: false,
        conflict: true,
        values: [{ kind: 'working' as const, value: 2 }, { kind: 'snapshot' as const, value: 4 }],
      },
    ];
    const view = await mount(createElement(NutrientCompare, { fields }));
    expect(view.host.querySelector('[data-testid="compare-vitaminD"]')?.textContent)
      .toContain('igual à referência');
    expect(view.host.querySelector('[data-testid="compare-iron"]')?.textContent)
      .toContain('passa 12 mg');
    expect(view.host.querySelector('[data-testid="compare-leucine"]')?.textContent)
      .toContain('Leucina');
    const conflict = view.host.querySelector('[data-testid="compare-fiber"]');
    expect(conflict?.querySelectorAll('li')).toHaveLength(2);
    expect(conflict?.querySelector('[style]')).toBeNull();
    await view.close();
    expect(renderToStaticMarkup(createElement(NutrientCompare, { fields: [] }))).toBe('');
    expect(renderToStaticMarkup(createElement(FoodReadingStrip, {
      fields: [], density: null, place: null,
    }))).toBe('');
  });

  test('024/T-007 024/AC-006.2 links each diet and ranks foods against published peers', async () => {
    const { NutritionFoodIndex, NutritionFoodPage, foodMeta } = await import('./components/nutrition-pages');
    const all = await mount(await NutritionFoodIndex());
    expect(all.host.querySelector('[data-testid="food-rank"]')?.textContent).toContain('º de 3');
    expect(all.host.querySelector('[aria-label="Cabe nas dietas"]')?.textContent).toContain('Vegana');
    expect(all.host.textContent).toContain('Sem classificação de dieta');
    await all.close();
    const grain = await mount(await NutritionFoodPage({ id: '00000000-0000-4000-8000-000000000803' }));
    expect(grain.host.querySelector('[data-testid="food-ingredient-names"]')?.textContent)
      .toContain('Oryza sativa');
    expect(grain.host.querySelectorAll('[aria-label="Cabe nas dietas"] li')).toHaveLength(4);
    await grain.close();
    const missing = '00000000-0000-4000-8000-000000000000';
    expect(await foodMeta(missing)).toEqual({});
    await expect(NutritionFoodPage({ id: missing })).rejects.toThrow('notFound');
  });

  test('024/T-007 024/AC-006.2 shows the published stacks and food as tables or empty results', async () => {
    const { StackIndex } = await import('./components/stack-index');
    const { NutritionFoodIndex } = await import('./components/nutrition-pages');
    FrontEndCoverage.visit('/stacks?vista=tabela');
    const stacks = await mount(await StackIndex());
    expect(stacks.host.querySelector('table tbody')?.textContent).toContain('Base diária');
    await stacks.close();
    const foods = await mount(await NutritionFoodIndex());
    expect(foods.host.querySelector('table tbody')?.textContent).toContain('Arroz branco');
    expect(foods.host.querySelectorAll('nav[aria-label="Índice de A a Z"] a').length)
      .toBeGreaterThan(1);
    await foods.close();
    FrontEndCoverage.visit('/stacks?q=no-such-published-item');
    const empty = await mount(await StackIndex());
    expect(empty.host.textContent).toContain('Nada encontrado');
    await empty.close();
    const emptyFoods = await mount(await NutritionFoodIndex());
    expect(emptyFoods.host.textContent).toContain('Nada encontrado');
    await emptyFoods.close();
    FrontEndCoverage.visit('/');
  });

  test('024/AC-006.2 plays the time, jar, chain, and search widgets', async () => {
    const time = await mount(createElement(TimeStage, {
      figure: 'ampoule',
      color: '#38bdf8',
      className: 'h-80',
      forms: [
        {
          slug: 'bpc-157',
          name: 'BPC-157',
          href: '/peptideos/bpc-157',
          form: null,
          low: 4,
          high: 6,
          range: '4–6 h',
        },
        {
          slug: 'tb-500',
          name: 'TB-500',
          href: '/peptideos/tb-500',
          form: 'injetável',
          low: 8,
          high: 12,
          range: '8–12 h',
        },
      ],
    }));
    expect(time.host.querySelector('[data-testid="time-stage"]')).not.toBeNull();
    const slider = time.host.querySelector('input[type="range"]');
    if (slider instanceof HTMLInputElement) {
      await time.act(async () => {
        FrontEndCoverage.writeField(slider, slider.max || '12');
      });
    }
    await time.act(async () => {
      [...time.host.querySelectorAll('button')].at(-1)?.click();
    });
    await FrontEndCoverage.pause(200);
    expect(time.host.querySelector('[data-testid="time-left"]')).not.toBeNull();
    await time.close();

    const dial = await mount(createElement(TimeStage, {
      figure: 'dial',
      color: '#f472b6',
      className: 'h-80',
      linked: false,
      forms: [{
        slug: 'sarm',
        name: 'SARM',
        href: '/sarms/sarm',
        form: 'oral',
        low: 12,
        high: 24,
        range: '12–24 h',
      }],
    }));
    expect(dial.host.querySelector('[data-figure="dial"]')).not.toBeNull();
    await dial.close();

    const jar = await mount(createElement(JarStage, {
      objectives: [
        {
          key: 'massa',
          label: 'Massa',
          color: '#f472b6',
          items: [
            {
              slug: 'whey', name: 'Whey', href: '/suplementos/whey', score: 8,
            },
            {
              slug: 'creatine', name: 'Creatina', href: '/suplementos/creatine', score: 7,
            },
          ],
        },
        {
          key: 'foco',
          label: 'Foco',
          color: '#a78bfa',
          items: [{
            slug: 'focus', name: 'Foco', href: '/suplementos/focus', score: 6,
          }],
        },
      ],
    }));
    expect(jar.host.querySelector('[data-testid="jar-stage"]')).not.toBeNull();
    await jar.act(async () => {
      [...jar.host.querySelectorAll('button')]
        .find((button) => button.textContent === 'Foco')
        ?.click();
    });
    await jar.act(async () => {
      [...jar.host.querySelectorAll('button')].at(-1)?.click();
    });
    expect(jar.host.querySelector('[data-testid="jar-item"]')).not.toBeNull();
    await jar.close();

    const chains = await mount(createElement(ChainSizes, {
      chains: [
        {
          slug: 'short', name: 'Curto', href: '/peptideos/short', tokens: ['Gly', 'Gly'],
        },
        {
          slug: 'bpc-157',
          name: 'BPC-157',
          href: '/peptideos/bpc-157',
          tokens: ['Gly', 'Glu', 'Pro'],
        },
      ],
    }));
    const chainSlider = chains.host.querySelector('input[type="range"]');
    if (chainSlider instanceof HTMLInputElement) {
      await chains.act(async () => {
        FrontEndCoverage.writeField(chainSlider, '0');
      });
    }
    expect(chains.host.querySelector('[data-testid="chain-sizes"]')).not.toBeNull();
    await chains.close();

    const search = await mount(createElement(SiteSearch, {
      variant: 'hero',
    }));
    const field = search.host.querySelector('input');
    if (!field) throw new Error('The search widget needs an input.');
    const key = async (name: string) => search.act(async () => {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
    });
    await search.act(async () => {
      FrontEndCoverage.writeField(field, 'BPC');
    });
    await FrontEndCoverage.waitUntilSelector(
      search.host,
      search.act,
      'a[href="/peptideos/bpc-157"]',
    );
    await key('ArrowDown');
    await key('ArrowUp');
    expect(search.host.querySelector('a[href="/peptideos/bpc-157"]')?.textContent)
      .toContain('BPC-157');
    await key('Escape');
    expect(search.host.querySelector('a[href="/peptideos/bpc-157"]')).toBeNull();
    await search.act(async () => {
      FrontEndCoverage.writeField(field, 'nenhum');
    });
    expect(search.host.textContent).toContain('Nada publicado com esse texto.');
    await search.act(async () => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(search.host.textContent).not.toContain('Nada publicado com esse texto.');
    const clear = search.host.querySelector<HTMLButtonElement>('[aria-label="Limpar busca"]');
    if (!clear) throw new Error('The query has no clear button.');
    await search.act(async () => {
      clear.click();
    });
    expect(field.value).toBe('');
    await search.close();
  }, 120_000);

  test('024/AC-006.2 shows public schedule details until the owner revokes the link', async () => {
    const { ApiClient } = await import('@x-nurse/contracts');
    const client = new ApiClient(api.origin, fetch);
    const [protocol] = await client.protocols(api.memberToken);
    if (!protocol?.doseMg) throw new Error('Missing scheduled protocol.');
    const Page = (await import('./app/p/protocolo/[token]/page')).default;
    const {
      itemId, doseMg, times, id,
    } = protocol;
    const edit = {
      itemId, doseMg, times, weekday: null,
    };
    await client.editProtocol(api.memberToken, id, {
      ...edit,
      frequency: '2_per_week',
      weekdays: [1, 3],
      intervalDays: null,
    });
    await client.saveProtocolDetail(api.memberToken, id, {
      description: 'Acompanhamento',
      notes: 'Nota privada',
      plannedEnd: '2035-06-20',
    });
    const link = await client.shareProtocol(api.memberToken, id);
    const open = async (token: string) => {
      const tree = await Page({ params: Promise.resolve({ token }) });
      return mount(await FrontEndCoverage.resolveServerTree(tree));
    };
    const published = await open(link.token);
    expect(published.host.textContent).toContain('BPC-157');
    expect(published.host.textContent).toContain('segunda, quarta');
    expect(published.host.textContent).toContain('20/06/2035');
    expect(published.host.textContent).not.toContain('Nota privada');
    await published.close();
    await client.editProtocol(api.memberToken, id, {
      ...edit,
      frequency: 'every_n_days',
      weekdays: [],
      intervalDays: 3,
    });
    const interval = await open(link.token);
    expect(interval.host.textContent).toContain('A cada 3 dias');
    expect(interval.host.textContent).not.toContain('Dias da semana');
    await interval.close();
    await client.revokeProtocolLink(api.memberToken, link.id);
    const missing = await open(link.token);
    expect(missing.host.querySelector('[data-testid="public-protocol-missing"]')).not.toBeNull();
    expect(missing.host.textContent).not.toContain('BPC-157');
    await missing.close();
    const unknown = await open('token');
    expect(unknown.host.querySelector('[data-testid="public-protocol-missing"]')).not.toBeNull();
    await unknown.close();
  }, 60_000);

  test('024/T-007 024/AC-006.2 links a published citation and searches glossary anchors', async () => {
    const { GuideRecommendations } = await import('./components/guide-recommendations');
    const { GlossaryBrowser } = await import('./components/glossary-browser');
    const citation = {
      title: 'Exemplo de teste', journal: 'Boletim', year: 2026, publicId: '10.1000/example',
    };
    const view = await mount(createElement(GuideRecommendations, {
      recommendations: [{
        id: 'source',
        textEn: 'Published recommendation.',
        populationEn: 'Adults',
        evidenceKindEn: 'Review',
        citation,
      }],
    }));
    const source = view.host.querySelector<HTMLAnchorElement>('a');
    expect(source?.href).toBe('https://doi.org/10.1000/example');
    expect(source?.rel).toBe('noopener noreferrer');
    expect(view.host.textContent).toContain('Boletim · 2026 · 10.1000/example');
    await view.close();
    const terms = [{
      id: 'amino', term: 'Aminoácido', text: 'Verbete', haystack: 'aminoacido',
    }];
    const glossary = await mount(createElement(GlossaryBrowser, { terms }));
    expect(glossary.host.querySelector('a[href="#amino"]')).not.toBeNull();
    const input = glossary.host.querySelector<HTMLInputElement>('#busca-glossario');
    if (!input) throw new Error('Missing glossary search.');
    await glossary.act(async () => { FrontEndCoverage.writeField(input, 'inexistente'); });
    expect(glossary.host.textContent).toContain('Nenhum termo encontrado.');
    await glossary.close();
    const empty = await mount(createElement(GlossaryBrowser, { terms: [] }));
    expect(empty.host.textContent).toContain('Nenhum termo publicado ainda.');
    await empty.close();
  });

  test('024/T-007 024/AC-006.2 loads the chosen program and counts only distinct foods', async () => {
    const { PlateStage } = await import('./components/guides/plate-stage');
    const { BarStage } = await import('./components/guides/bar-stage');
    const { catalog } = await import('./lib/catalog');
    const program = await catalog.publicProgramPage('00000000-0000-4000-8000-000000000809');
    const first = program?.structure[0];
    if (!first) throw new Error('No day published for the bar.');
    const alternate = {
      ...first,
      lines: first.lines.map((line) => ({ ...line, setCount: 5 })),
    };
    const bars = await mount(createElement(BarStage, {
      programs: [
        { title: 'Plano A', href: '/programas/a', days: [first] },
        { title: 'Plano B', href: '/programas/b', days: [alternate] },
      ],
      color: '#3377ee',
      className: 'h-80',
    }));
    const bar = bars.host.querySelector('[data-testid="bar-stage"]');
    expect(bar?.getAttribute('data-sets')).toBe('3');
    const second = bars.host.querySelectorAll<HTMLButtonElement>('[aria-label="Programa"] button')[1];
    if (!second) throw new Error('No alternative program.');
    await bars.act(async () => { second.click(); });
    expect(second.getAttribute('aria-pressed')).toBe('true');
    expect(bar?.getAttribute('data-sets')).toBe('5');
    await bars.close();
    const macros = {
      calories: 100, protein: 4, carbohydrate: 19, fat: 1,
    };
    const plate = await mount(createElement(PlateStage, {
      foods: [
        {
          id: 'corn', href: '/milho', name: 'Milho', category: 'Grãos', macros,
        },
        {
          id: 'grain', href: '/grao', name: 'Grão', category: 'Grãos', macros,
        },
      ],
      starters: ['corn'],
      color: '#3377ee',
    }));
    const input = plate.host.querySelector('input');
    const drop = plate.host.querySelector('[data-testid="plate"]');
    if (!input || !drop) throw new Error('Missing plate controls.');
    await plate.act(async () => { FrontEndCoverage.writeField(input, 'grao'); });
    expect(plate.host.textContent).toContain('Grão');
    const transfer = new DataTransfer();
    transfer.setData('text/plain', 'grain');
    const add = async () => plate.act(async () => {
      const event = new DragEvent('drop', { bubbles: true });
      Object.defineProperty(event, 'dataTransfer', { value: transfer });
      drop.dispatchEvent(event);
    });
    await add();
    await add();
    expect(plate.host.querySelector('[data-testid="plate-stage"]')?.getAttribute('data-foods'))
      .toBe('2');
    await plate.close();
  });

  test('024/T-007 024/AC-006.2 distinguishes published combinations, controls and stack lengths', async () => {
    await api.seedSiteDetails();
    const { ProductPage } = await import('./components/product-page');
    const { SheetOpening } = await import('./components/guides/sheet-opening');
    const { StackIndex } = await import('./components/stack-index');
    const { StackGuidePage } = await import('./components/guides/training-guide-pages');
    const { TrainingCatalog } = await import('./components/training-catalogs');
    const { TrainingProgramPage } = await import('./components/training-pages');
    const { catalog } = await import('./lib/catalog');
    const { default: ControlPage } = await import('./app/controle-de-danos/page');

    const combination = await ProductPage({ slug: 'mistura-publicada', section: 'peptideos' });
    const resolved = await FrontEndCoverage.resolveServerTree(combination, [SheetOpening]);
    const blend = await mount(resolved);
    expect(blend.host.querySelector('h1')?.textContent).toContain('Mistura publicada');
    const links = blend.host.querySelector('#combinacoes');
    expect(links?.querySelector('a[href="/pt/peptides/bpc-157"]')).not.toBeNull();
    expect(links?.querySelector('a[href="/pt/peptides/tb-500"]')).not.toBeNull();
    expect(blend.host.querySelector('[data-testid="guide-cycle-record"]')?.textContent)
      .toContain('4–6 semanas');
    await blend.close();

    const steroid = await ProductPage({ slug: 'cobertura-esteroide', section: 'esteroides' });
    const source = await mount(await FrontEndCoverage.resolveServerTree(steroid, [SheetOpening]));
    const periods = source.host.querySelectorAll('[data-testid="compound-stacks"] li');
    expect(periods).toHaveLength(2);
    expect(periods[0]?.textContent).toContain('4 sem');
    expect(periods[1]?.textContent).toContain('8–12 sem');
    await source.close();

    const control = async (address: string) => {
      FrontEndCoverage.visit(address);
      return mount(await FrontEndCoverage.resolveServerTree(ControlPage()));
    };
    const controls = await control('/controle-de-danos');
    expect(controls.host.textContent).toContain('Contexto gravado');
    // 023/FR-007, AC-008.2: a marked steroid and its collateral stay on the steroid sheet.
    expect(controls.host.textContent).not.toContain('Efeito publicado');
    expect(controls.host.querySelector('a[href="/esteroides/cobertura-esteroide"]')).toBeNull();
    await controls.close();
    // 023/AC-008.3: a result without the supply shows no collateral.
    const none = await control('/controle-de-danos?q=nada-com-este-nome');
    expect(none.host.querySelector('[data-collateral]')).toBeNull();
    await none.close();

    const { CompoundGuidePage } = await import('./components/guides/compound-guide-page');
    const signals = await mount(
      await FrontEndCoverage.resolveServerTree(await CompoundGuidePage({ kind: 'supply' })),
    );
    // 005/AC-028.11: the weeks of the supply beside those of the other compounds.
    expect(signals.host.querySelector('[data-testid="supply-weeks"]')?.textContent)
      .toContain('semanas 10–12');
    const button = signals.host.querySelector<HTMLButtonElement>('[aria-label="Colateral"] button');
    await signals.act(async () => { button?.click(); });
    expect(signals.host.querySelector('[data-testid="signal-items"]')?.textContent)
      .toContain('Fármaco');
    await signals.close();

    FrontEndCoverage.visit('/stacks?vista=tabela');
    const stacks = await mount(await FrontEndCoverage.resolveServerTree(await StackIndex()));
    expect(stacks.host.querySelector('nav[aria-label="Duração"]')?.textContent)
      .toContain('De 9 a 16');
    expect(stacks.host.querySelectorAll('nav[aria-label="Índice de A a Z"] a')).toHaveLength(2);
    await stacks.close();
    const guide = await mount(await FrontEndCoverage.resolveServerTree(await StackGuidePage()));
    expect(guide.host.querySelector('#duracao')?.textContent).toContain('12 semanas');
    expect(guide.host.querySelector('a[href="/pt/stacks/sequencia-publicada"]')).not.toBeNull();
    await guide.close();

    const programs = await catalog.publicProgramCatalog();
    const [program] = programs.programs.filter((entry) => entry.volume);
    if (!program) throw new Error('The seeded program has no published volume.');
    FrontEndCoverage.visit('/programas?faixa=2-dias');
    const one = await mount(await FrontEndCoverage.resolveServerTree(await TrainingCatalog({
      kind: 'programs',
      catalog: {
        ...programs,
        programs: [
          program,
          {
            ...program, id: 'two', title: 'Duas sessões', volume: { days: 2, sets: 8 },
          },
        ],
      },
    })));
    const active = one.host.querySelector('nav[aria-label="Dias de treino"] a[aria-current="true"]');
    expect(active?.textContent).toContain('2 dias');
    await one.close();

    const emptyProgram = await TrainingProgramPage({
      id: '00000000-0000-4000-8000-000000000844',
    });
    const empty = await mount(await FrontEndCoverage.resolveServerTree(emptyProgram));
    expect(empty.host.querySelector('[data-testid="estrutura-vazia"]')).not.toBeNull();
    await empty.close();
  }, 90_000);

  test('024/T-007 024/AC-006.2, 023/AC-017.5 hides archived and unreadable supply counts', async () => {
    const { ApiClient } = await import('@x-nurse/contracts');
    const { LiveCounts } = await import('./components/live-counts');
    const client = new ApiClient(api.origin, fetch);
    const supply = await client.publicProduct('cobertura-insumo');
    if (!supply) throw new Error('Missing supply record.');
    const token = api.operatorToken;
    const section = createElement('section', {
      'data-live-section': '',
      'aria-label': 'Controle de danos',
    }, createElement('span', { 'data-live-count': 'supply' }));
    const view = await mount(createElement(
      'div',
      null,
      createElement(LiveCounts),
      section,
      createElement('span', { 'data-live-count': 'food' }),
    ));
    const { host, act } = view;
    try {
      await FrontEndCoverage.waitUntilText(host, act, /1 ficha/u);
      expect(host.querySelector('section')?.getAttribute('aria-label'))
        .toBe('Controle de danos: 1 ficha');
      api.connectBrowser('refuse-reads');
      await act(async () => {
        window.dispatchEvent(new Event('focus'));
        await FrontEndCoverage.pause(100);
      });
      expect(host.querySelector('section')?.hasAttribute('hidden')).toBe(true);
      expect(host.querySelector('section')?.textContent).toBe('');
      api.connectBrowser();
      await client.adminArchive(token, supply.id);
      await act(async () => { window.dispatchEvent(new Event('focus')); });
      await FrontEndCoverage.waitUntilSelector(host, act, 'section[hidden]');
      expect(host.querySelector('section')?.textContent).toBe('');
      expect(host.querySelector('[data-live-count="food"]')?.textContent).toBe('3 alimentos');
    } finally {
      api.connectBrowser();
      await view.close();
    }
  }, 60_000);

  test('024/T-007 024/AC-006.2 retries a dropped catalog read once and reports other errors', async () => {
    const { catalog } = await import('./lib/catalog');
    const request = globalThis.fetch;
    let attempts = 0;
    const failOnce = async (input: RequestInfo | URL, init?: RequestInit) => {
      attempts += 1;
      if (attempts === 1) throw new TypeError('Socket closed');
      return request(input, init);
    };
    try {
      globalThis.fetch = Object.assign(failOnce, { preconnect: request.preconnect });
      expect((await catalog.publicProduct('bpc-157'))?.name).toBe('BPC-157');
      expect(attempts).toBe(2);
      const fail = async (): Promise<Response> => {
        attempts += 1;
        throw new Error('Catalog unavailable');
      };
      globalThis.fetch = Object.assign(fail, { preconnect: request.preconnect });
      await expect(catalog.publicProduct('bpc-157')).rejects.toThrow('Catalog unavailable');
      expect(attempts).toBe(3);
    } finally {
      globalThis.fetch = request;
    }
  });

  test('024/T-007 024/AC-006.2 ends the live session and refreshes both account offers', async () => {
    const { AccountNav, AccountOffer } = await import('./components/account-nav');
    const { useSiteSession } = await import('./components/use-session');
    const LiveAccount = () => createElement(AccountNav, { account: useSiteSession() });
    const { ApiClient } = await import('@x-nurse/contracts');
    const request = globalThis.fetch;
    const otherTab = new ApiClient(api.origin, request);
    let attempts = 0;
    const duringRenewal = async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/v1/app/auth/sign-out')) {
        attempts += 1;
        if (attempts === 1) throw new TypeError('Socket closed');
        if (attempts === 2) {
          await otherTab.session();
          await otherTab.renew();
        }
      }
      return request(input, init);
    };
    const view = await mount(createElement(
      'header',
      null,
      createElement(LiveAccount),
      createElement(AccountOffer, {
        anonymousHref: '/criar-conta',
        anonymousLabel: 'Registrar',
        signedInHref: '/hoje',
        signedInLabel: 'Ver meu dia',
      }),
    ));
    const { act, host } = view;
    try {
      await FrontEndCoverage.waitUntilText(host, act, /Ver meu dia/u);
      const avatar = host.querySelector<HTMLButtonElement>('button[aria-label^="Conta de"]');
      if (!avatar) throw new Error('Signed-in navigation has no account avatar.');
      await act(async () => { avatar.click(); });
      expect(avatar.getAttribute('aria-expanded')).toBe('true');
      expect(host.querySelectorAll('a[role="menuitem"]')).toHaveLength(7);
      const signOut = host.querySelector<HTMLButtonElement>('button[role="menuitem"]');
      if (!signOut) throw new Error('Signed-in menu has no sign-out button.');
      globalThis.fetch = Object.assign(duringRenewal, { preconnect: request.preconnect });
      await act(async () => { signOut.click(); });
      await FrontEndCoverage.waitUntilText(host, act, /Não foi possível sair/u);
      expect(host.querySelector('[role="alert"]')?.textContent).toContain('Tente de novo.');
      await act(async () => { signOut.click(); });
      await FrontEndCoverage.waitUntilText(host, act, /Registrar/u);
      expect(attempts).toBe(3);
      expect(host.querySelector('a[href$="/entrar"]')?.textContent).toBe('Entrar');
      expect(host.querySelector('[role="menu"]')).toBeNull();
    } finally {
      globalThis.fetch = request;
      await view.close();
    }
  }, 60_000);
});
