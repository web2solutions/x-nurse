import {
  afterAll, beforeAll, describe, expect, mock, test,
} from 'bun:test';
import { ApiClient } from '@x-nurse/contracts';
import { createElement, type ReactNode } from 'react';
import { UiLocaleProvider } from '@x-nurse/ui';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { SiteLocaleProvider } from './components/site-locale-provider';

function inPortuguese(view: ReactNode): ReactNode {
  return createElement(
    SiteLocaleProvider,
    { locale: 'pt', children: createElement(UiLocaleProvider, { locale: 'pt', children: view }) },
  );
}

const api = new LiveCoverageApi();

mock.module('server-only', () => ({}));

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

describe('024/FR-006 public compare page', () => {
  beforeAll(async () => {
    process.env.SITE_PUBLIC_READS_CACHE = 'off';
    FrontEndCoverage.ensureDom();
    await api.start('catalog');
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/AC-006.2 renders two published peptides side by side', async () => {
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { ComparePage } = await import('./components/compare-page');
    const client = new ApiClient(api.origin, fetch);
    const publish = async (slug: string, halfLife: string) => {
      const product = await client.publicProduct(slug);
      if (!product?.categoryId) throw new Error(`Missing product category for ${slug}.`);
      const {
        id, name, type, categoryId, facts, texts,
      } = product;
      await client.adminUpdateProduct(api.operatorToken, id, {
        slug,
        name,
        type,
        categoryId,
        facts: {
          ...facts, halfLife, sealedShelfDays: 180, reconstitutedShelfDays: 21,
        },
        texts,
      });
      await client.adminPublish(api.operatorToken, id);
    };
    await publish('bpc-157', '4 h');
    await publish('tb-500', '8 h');
    const view = await FrontEndCoverage.resolveServerTree(
      await ComparePage({ pair: 'bpc-157-vs-tb-500', base: '/peptideos' }),
    );
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(inPortuguese(view));
    });
    await FrontEndCoverage.waitUntilSettled(host, act);
    expect(host.textContent).toContain('BPC-157');
    expect(host.textContent).toContain('TB-500');
    const axis = host.querySelector('[aria-labelledby="meia-vida"]');
    expect(axis?.querySelectorAll('li')).toHaveLength(2);
    expect(axis?.textContent).toContain('4 h');
    expect(axis?.textContent).toContain('8 h');
    await act(async () => {
      root.unmount();
    });
    host.remove();
  }, 120_000);
});
