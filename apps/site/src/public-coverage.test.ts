import {
  afterAll, beforeAll, describe, expect, mock, test,
} from 'bun:test';
import { createElement, type ReactNode } from 'react';
import { UiLocaleProvider } from '@x-nurse/ui';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { GuideRecommendations } from './components/guide-recommendations';
import { SiteLocaleProvider } from './components/site-locale-provider';

function inPortuguese(view: ReactNode): ReactNode {
  return createElement(
    SiteLocaleProvider,
    { locale: 'pt', children: createElement(UiLocaleProvider, { locale: 'pt', children: view }) },
  );
}

const api = new LiveCoverageApi();

mock.module('server-only', () => ({}));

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
  usePathname: () => {
    const pathName = (globalThis as Record<string, unknown>).XNU_PATH;
    return typeof pathName === 'string' ? pathName : '/';
  },
  useSearchParams: () => {
    const search = (globalThis as Record<string, unknown>).XNU_SEARCH;
    return new URLSearchParams(typeof search === 'string' ? search : '');
  },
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

async function paint(view: ReactNode): Promise<string> {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(inPortuguese(await FrontEndCoverage.resolveServerTree(view)));
  });
  await act(async () => {
    await FrontEndCoverage.pause(80);
  });
  await FrontEndCoverage.waitUntilSettled(host, act);
  await FrontEndCoverage.interact(host, act, 16);
  const text = host.textContent ?? '';
  await act(async () => {
    root.unmount();
  });
  host.remove();
  return text;
}

describe('024/FR-006 public catalog sheets', () => {
  beforeAll(async () => {
    process.env.SITE_PUBLIC_READS_CACHE = 'off';
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start('catalog');
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/AC-006.2 renders the published food, stack, and exercise sheets', async () => {
    const { NutritionFoodPage } = await import('./components/nutrition-pages');
    const { StackPage } = await import('./components/stack-page');
    const { TrainingExercisePage } = await import('./components/training-pages');
    const food = await NutritionFoodPage({ id: '00000000-0000-4000-8000-000000000803' });
    const stack = await StackPage({ slug: 'base-diaria', phaseIndex: 0 });
    const exercise = await TrainingExercisePage({ name: 'supino reto' });
    const foodText = await paint(food);
    expect(foodText).toContain('Arroz');
    expect(foodText).toContain('kcal');
    expect(await paint(stack)).toContain('Base');
    expect(await paint(exercise)).toMatch(/Supino reto/iu);
  }, 120_000);

  test('024/AC-006.2 renders published guide recommendations', async () => {
    const shown = await paint(createElement(GuideRecommendations, {
      recommendations: [{
        id: 'rec-1',
        textEn: 'The trials report a shorter recovery.',
        populationEn: 'Adults after soft-tissue injury.',
        evidenceKindEn: 'Randomized trial',
        citation: {
          title: 'Published trial',
          journal: 'Journal',
          year: 2024,
          publicId: 'PMC123',
        },
      }, {
        id: 'rec-2',
        textEn: 'A second reading stays on the page.',
        populationEn: 'Healthy adults.',
        evidenceKindEn: 'Observational',
        citation: null,
      }],
    }));
    expect(shown).toContain('The trials report');
    expect(await paint(createElement(GuideRecommendations, { recommendations: [] }))).toBe('');
  });
});
