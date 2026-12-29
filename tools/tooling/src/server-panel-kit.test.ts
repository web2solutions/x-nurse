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

describe('the page that the setup builds', () => {
  const place = path.join(root, 'infra/server/panel/client');
  const files = readdirSync(place, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/u.test(name) && !name.includes('node_modules') && !name.includes('.test.'));

  it('names only packages that the server installs, with the versions of the repository', () => {
    const own = packages('infra/server/panel/client/package.json');
    const everything = JSON.parse(read('package.json')) as { devDependencies: Record<string, string> };
    const asked = new Set(files.filter((name) => name !== 'styles.ts').flatMap((name) => (
      [...read(`infra/server/panel/client/${name}`).matchAll(/from '([^'.][^']*)'/gu)].map(([, from]) => (
        from!.split('/').slice(0, from!.startsWith('@') ? 2 : 1).join('/'))))));
    expect([...asked]).toContain('d3-sankey');
    expect([...asked].filter((name) => own[name] === undefined)).toEqual([]);
    const both = Object.keys(own).filter((name) => name.startsWith('d3-') && everything.devDependencies[name]);
    expect(both.filter((name) => own[name] !== everything.devDependencies[name])).toEqual([]);
  });

  it('has no part of Node, and its first screen is at most 320 KB with gzip (AC-023.5)', async () => {
    const built = await Bun.build({
      entrypoints: [path.join(place, 'painel.tsx')],
      target: 'browser',
      minify: true,
      splitting: true,
      metafile: true,
      define: { 'process.env.NODE_ENV': '"production"' },
    });
    const { inputs, outputs } = built.metafile!;
    expect(Object.keys(inputs).filter((name) => name.startsWith('node:'))).toEqual([]);
    const sizes = new Map(await Promise.all(built.outputs.map(async (output) => (
      [
        path.basename(output.path),
        Bun.gzipSync(new Uint8Array(await output.arrayBuffer())).length,
      ] as const))));
    // What the browser asks for: the page, a screen, and what each of them needs.
    const weightOf = (screen: string) => {
      const found = new Set<string>();
      const add = (name: string) => {
        if (found.has(name)) return;
        found.add(name);
        const output = Object.entries(outputs).find(([key]) => path.basename(key) === name)![1];
        output.imports.filter(({ kind }) => kind !== 'dynamic-import')
          .forEach((each) => add(path.basename(each.path)));
      };
      add('painel.js');
      add(path.basename(Object.entries(outputs)
        .find(([, { entryPoint }]) => entryPoint?.endsWith(screen))![0]));
      return [...found].reduce((sum, name) => sum + sizes.get(name)!, 0);
    };
    const weights = ['overview.tsx', 'access/index.tsx', 'deploy/index.tsx', 'nginx/index.tsx', 'server/index.tsx',
      'logs.tsx']
      .map((screen) => [screen, Math.round(weightOf(`client/screens/${screen}`) / 1024)] as const);
    // The styles are 20 KB more, for every screen together.
    expect(weights.filter(([, weight]) => weight > 300)).toEqual([]);
    if (process.env.PANEL_WEIGHTS) process.stdout.write(`${JSON.stringify(weights)}\n`);
  }, 30_000);
});

describe('the policy of the page', () => {
  it('accepts no style and no script inside the page (AC-023.4)', () => {
    const panel = read('infra/server/panel/panel.ts');
    expect(panel).toContain("style-src 'self'; ");
    expect(panel).not.toContain('unsafe-inline');
  });
});
