import { describe, expect, it } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

// 040/FR-023 and decision 0080: one kit, for the panel now and for the product later.
const root = path.resolve(import.meta.dir, '../../..');
const kit = 'packages/ui/src/components/kit';
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const packages = (file: string) => (
  JSON.parse(read(file)) as { dependencies: Record<string, string> }
).dependencies;
const components = readdirSync(path.join(root, kit)).filter((name) => name.endsWith('.tsx'));

describe('the shared interface kit', () => {
  it('has its license, and depends on no address of the template', () => {
    expect(read(`${kit}/LICENSE`)).toContain('MIT License');
    expect(components.length).toBeGreaterThan(60);
    expect(components.filter((name) => /from "@\//u.test(read(`${kit}/${name}`)))).toEqual([]);
  });

  it('names only packages that the shared package installs', () => {
    const known = Object.keys(packages('packages/ui/package.json'));
    const asked = new Set(components.flatMap((name) => (
      [...read(`${kit}/${name}`).matchAll(/from "([^".][^"]*)"/gu)].map(([, from]) => (
        from!.split('/').slice(0, from!.startsWith('@') ? 2 : 1).join('/')
      ))
    )));
    expect([...asked].filter((name) => name !== 'react' && !known.includes(name))).toEqual([]);
  });

  it('has in the panel the versions of the shared package', () => {
    const shared = packages('packages/ui/package.json');
    const page = packages('infra/server/panel/client/package.json');
    const both = Object.keys(page).filter((name) => name in shared && !name.startsWith('d3-'));
    expect(both).toContain('radix-ui');
    expect(both.filter((name) => page[name] !== shared[name])).toEqual([]);
  });

  it('stays out of the main entry, so a page that does not use it carries none of it (AC-023.6)', () => {
    expect(read('packages/ui/src/index.tsx')).not.toContain('/kit/');
    expect(read('packages/ui/src/styles.css')).not.toContain('/kit/');
  });

  it('gives the styles of the panel every component that its page uses', () => {
    const used = [...read('infra/server/panel/client/kit.ts').matchAll(/kit\/([\w-]+)\.tsx/gu)].map(([, name]) => name!);
    const listed = /kit\/\{([^}]+)\}/u.exec(read('infra/server/panel/client/painel.css'))![1]!.split(',');
    expect(used.filter((name) => !listed.includes(name))).toEqual([]);
  });
});

describe('the policy of the page', () => {
  it('accepts no style and no script inside the page (AC-023.4)', () => {
    const panel = read('infra/server/panel/panel.ts');
    expect(panel).toContain("style-src 'self'; ");
    expect(panel).not.toContain('unsafe-inline');
  });
});
