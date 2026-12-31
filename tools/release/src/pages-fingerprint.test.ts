// 035/AC-016.3, 039/AC-002.4: two packages with the same fingerprint make the same public pages.
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import {
  mkdirSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import PagesFingerprint from './pages-fingerprint.ts';

let folder: string;
const put = (name: string, text: string) => {
  mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
  writeFileSync(path.join(folder, name), text);
};
const of = (settings: Record<string, string> = {}) => PagesFingerprint.of(folder, settings);

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'fingerprint-'));
  put('apps/site/src/page.tsx', 'page');
  put('packages/ui/src/card.tsx', 'card');
  put('seed/products.json', '[]');
  put('bun.lock', 'lock');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe('pages fingerprint (T-015)', () => {
  it('stays the same for what no public page shows', () => {
    const before = of();
    expect(before).toMatch(/^[a-f0-9]{64}$/u);
    put('apps/web/src/app.tsx', 'app');
    put('apps/backoffice-web/src/app.tsx', 'office');
    put('infra/server/release.sh', 'release');
    put('RELEASE', 'abc');
    put('PAGES_FINGERPRINT', 'former');
    put('apps/site/node_modules/next/index.js', 'next');
    put('apps/site/.next/BUILD_ID', 'id');
    expect(of({ VITE_API_URL: 'https://app.example' })).toBe(before);
  });

  it('changes with the site, the API, the packages, the seeds, and what a build takes from outside', () => {
    const seen = [of()];
    ['apps/site/src/page.tsx', 'apps/api/src/serve.ts', 'packages/ui/src/card.tsx', 'seed/products.json',
      'bun.lock', 'something-new/file'].forEach((name) => {
      put(name, `changed ${name}`);
      seen.push(of());
    });
    seen.push(of({ NEXT_PUBLIC_API_URL: 'https://api.example' }));
    rmSync(path.join(folder, 'seed/products.json'));
    seen.push(of());
    expect(new Set(seen).size).toBe(seen.length);
  });
});
