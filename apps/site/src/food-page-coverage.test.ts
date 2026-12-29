import {
  afterAll, beforeAll, describe, expect, mock, test,
} from 'bun:test';
import type { ReactNode } from 'react';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import SiteLocale from './lib/site-locale';

const api = new LiveCoverageApi();

// The unit renderer supplies a server request; all food reads still reach the real API.
mock.module('server-only', () => ({}));
mock.module('next/headers', () => ({
  headers: async () => new Headers({ [SiteLocale.header]: 'pt', 'x-site-path': '/pt/foods' }),
}));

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

async function paint(view: ReactNode): Promise<string> {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(await FrontEndCoverage.resolveServerTree(view));
  });
  await FrontEndCoverage.waitUntilSettled(host, act);
  const text = host.textContent ?? '';
  await act(async () => root.unmount());
  host.remove();
  return text;
}

describe('009 coverage of the public food sheet', () => {
  beforeAll(async () => {
    process.env.SITE_PUBLIC_READS_CACHE = 'off';
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start('catalog');
    await api.seedPublicFoodPage();
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('009 shows a confirmed glycemic index and a shared name', async () => {
    const { NutritionFoodPage } = await import('./components/nutrition-pages');
    const text = await paint(await NutritionFoodPage({
      id: '00000000-0000-4000-8000-000000000803',
    }));
    expect(text).toContain('Índice glicêmico 73');
    expect(text).toContain('Mesmo nome, composição diferente');
    expect(text).toContain('Oryza sativa');
  }, 120_000);
});
