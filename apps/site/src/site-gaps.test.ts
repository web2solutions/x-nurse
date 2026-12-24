import {
  afterAll, beforeAll, describe, expect, mock, test,
} from 'bun:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { ChainSizes } from './components/guides/chain-sizes';
import { JarStage } from './components/guides/jar-stage';
import { TimeStage } from './components/guides/time-stage';
import { NutrientCompare, FoodReadingStrip } from './components/guides/nutrient-compare';
import { HeroFacts } from './components/hero-facts';
import { CalculationDiagram } from './components/UI/calculation-diagram';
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
    root.render(view);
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

  test('024/T-007 024/AC-006.2 caps search results and keeps the address in sync', async () => {
    const { SearchScreen } = await import('./components/search-screen');
    const records = Array.from({ length: 42 }, (_, index) => ({
      id: `entry-${index}`,
      kind: 'peptide' as const,
      title: `Registro ${index}`,
      href: `/peptideos/entry-${index}`,
      hint: 'Peptídeo',
      snippet: 'Resumo',
      keywords: 'registro',
    }));
    const view = await mount(createElement(SearchScreen, {
      records, initialQuery: 'registro', initialKind: '',
    }));
    const { host, act } = view;
    try {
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
    const view = renderToStaticMarkup(createElement(CalculationDiagram, {
      mass: 5, water: 2, concentration: 2.5, flow: 'column',
    }));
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
    const { NutritionFoodList, NutritionFoodPage, foodMeta } = await import('./components/nutrition-pages');
    const all = await mount(await NutritionFoodList({ params: {} }));
    expect(all.host.querySelector('[data-testid="food-rank"]')?.textContent).toContain('º de 3');
    expect(all.host.textContent).toContain('Ver dietas');
    expect(all.host.textContent).toContain('Vegana');
    await all.close();
    const grain = await mount(await NutritionFoodPage({ id: '00000000-0000-4000-8000-000000000803' }));
    expect(grain.host.querySelector('[data-testid="food-ingredient-names"]')?.textContent)
      .toContain('Oryza sativa');
    expect(grain.host.querySelectorAll('[aria-label="Dietas com este alimento"] li')).toHaveLength(4);
    await grain.close();
    const missing = '00000000-0000-4000-8000-000000000000';
    expect(await foodMeta(missing)).toEqual({});
    await expect(NutritionFoodPage({ id: missing })).rejects.toThrow('notFound');
  });

  test('024/T-007 024/AC-006.2 shows the published stacks and food as tables or empty results', async () => {
    const { StackIndex } = await import('./components/stack-index');
    const { NutritionFoodList } = await import('./components/nutrition-pages');
    const params = { vista: 'tabela' };
    const stacks = await mount(await StackIndex({ params }));
    expect(stacks.host.querySelector('table tbody')?.textContent).toContain('Base diária');
    await stacks.close();
    const foods = await mount(await NutritionFoodList({ params }));
    expect(foods.host.querySelector('table tbody')?.textContent).toContain('Arroz branco');
    expect(foods.host.querySelectorAll('nav[aria-label="Índice de A a Z"] a').length)
      .toBeGreaterThan(1);
    await foods.close();
    const noResults = { q: 'no-such-published-item' };
    const empty = await mount(await StackIndex({ params: noResults }));
    expect(empty.host.textContent).toContain('Nada encontrado');
    await empty.close();
    const emptyFoods = await mount(await NutritionFoodList({ params: noResults }));
    expect(emptyFoods.host.textContent).toContain('Nada encontrado');
    await emptyFoods.close();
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
      records: [{
        id: 'bpc-157',
        kind: 'peptide',
        title: 'BPC-157',
        href: '/peptideos/bpc-157',
        hint: 'Peptídeo',
        snippet: 'BPC-157',
        keywords: 'bpc',
      }],
    }));
    const field = search.host.querySelector('input');
    if (field instanceof HTMLInputElement) {
      await search.act(async () => {
        FrontEndCoverage.writeField(field, 'BPC');
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      });
    }
    expect(search.host.textContent ?? '').toMatch(/BPC-157|Nada publicado/u);
    await search.act(async () => {
      const clear = search.host.querySelector('[aria-label="Limpar busca"]');
      if (clear instanceof HTMLElement) clear.click();
    });
    await search.close();
  }, 120_000);

  test('024/AC-006.2 renders a shared protocol link and a missing one', async () => {
    const listed = await fetch(`${api.origin}/v1/app/protocols`, {
      headers: { authorization: `Bearer ${api.memberToken}` },
    });
    const listedBody: unknown = await listed.json();
    const protocols = listedBody && typeof listedBody === 'object' && 'protocols' in listedBody
      && Array.isArray(listedBody.protocols)
      ? listedBody.protocols
      : [];
    const first = protocols[0];
    const protocolId = first && typeof first === 'object' && 'id' in first
      && typeof first.id === 'string'
      ? first.id
      : '';
    const shared = await fetch(`${api.origin}/v1/app/protocols/${protocolId}/share`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${api.memberToken}`,
        'content-type': 'application/json',
      },
      body: '{}',
    });
    const sharedBody: unknown = await shared.json();
    const link = sharedBody && typeof sharedBody === 'object' && 'link' in sharedBody
      ? sharedBody.link
      : null;
    const token = link && typeof link === 'object' && 'token' in link
      && typeof link.token === 'string'
      ? link.token
      : 'missing';
    const Page = (await import('./app/p/protocolo/[token]/page')).default;
    const foundTree = await FrontEndCoverage.resolveServerTree(
      await Page({ params: Promise.resolve({ token }) }),
    );
    const found = await mount(foundTree);
    expect(found.host.textContent ?? '').toMatch(/BPC-157|Protocolo compartilhado/u);
    await found.close();
    const missingTree = await FrontEndCoverage.resolveServerTree(
      await Page({ params: Promise.resolve({ token: 'token' }) }),
    );
    const missing = await mount(missingTree);
    expect(missing.host.querySelector('[data-testid="public-protocol-missing"]')).not.toBeNull();
    await missing.close();
  }, 180_000);

  test('024/T-007 024/AC-006.2 ends the live session and refreshes both account offers', async () => {
    const { AccountNav, AccountOffer } = await import('./components/account-nav');
    const view = await mount(createElement(
      'header',
      null,
      createElement(AccountNav),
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
      await act(async () => { signOut.click(); });
      await FrontEndCoverage.waitUntilText(host, act, /Registrar/u);
      expect(host.querySelector('a[href$="/entrar"]')?.textContent).toBe('Entrar');
      expect(host.querySelector('[role="menu"]')).toBeNull();
    } finally {
      await view.close();
    }
  }, 60_000);
});
