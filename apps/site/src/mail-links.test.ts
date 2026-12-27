import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import nextConfig from '../next.config.mjs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

/**
 * Account messages hold links to the product address, and the customer app lives under /app
 * there. Every link the API can write must lead to a page of the app (035/FR-009).
 */
describe('links of account messages', () => {
  const modules = '../../api/src/modules/';
  const wiring = [
    '../../api/src/shared-services.ts',
    ...readdirSync(new URL(modules, import.meta.url)).map((file) => `${modules}${file}`),
  ];
  const links = [...wiring.map(read).join('\n')
    .matchAll(/\$\{config\.appOrigin\}(\/[\w/-]+)#/gu)].map((match) => match[1]!);

  it('finds the links the API writes', () => {
    expect(links).toContain('/confirmar');
    expect(links).toContain('/profissional/senha');
    expect(links.length).toBeGreaterThanOrEqual(5);
  });

  it('035/FR-009 leads each one to a page of the customer app', async () => {
    const redirects = await nextConfig.redirects?.();
    const app = read('../../web/src/app.tsx');
    links.forEach((link) => {
      expect(redirects).toContainEqual({ source: link, destination: `/app${link}`, permanent: false });
      // The professional pages are nested, so their route holds only the last part.
      expect([link, link.split('/').at(-1)!].some((path) => app.includes(`path="${path}"`)))
        .toBe(true);
    });
  });
});
