import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'bun:test';

const readme = readFileSync('README.md', 'utf8');
type Package = { scripts?: Record<string, string>; dependencies?: Record<string, string> };
const manifest = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as Package;

it('026/AC-008.1 names only files and headings that exist', () => {
  const links = [...readme.matchAll(/\]\((?!https?:)([^)\s]+)\)/gu)].map(([, target]) => target!);
  expect(links.length).toBeGreaterThan(15);
  links.forEach((target) => {
    const [file, anchor] = target.split('#') as [string, string | undefined];
    if (file) expect(existsSync(file), target).toBe(true);
    if (!anchor) return;
    const headings = [...readFileSync(file || 'README.md', 'utf8').matchAll(/^#+ (.+)$/gmu)]
      .map(([, heading]) => heading!.toLowerCase().replace(/[^\w\s-]/gu, '').replaceAll(' ', '-'));
    expect(headings, target).toContain(anchor);
  });
});

it('026/AC-008.1 names only commands that exist', () => {
  const { scripts = {} } = manifest('package.json');
  const commands = [...readme.matchAll(/bun run ([a-z][\w:-]*)/gu)].map(([, name]) => name!);
  expect(commands.length).toBeGreaterThan(10);
  commands.forEach((name) => expect(Object.keys(scripts)).toContain(name));
  expect(Object.keys(scripts)).toContain('dev');
});

it('026/AC-008.1 states the versions of the repository', () => {
  const bun = readFileSync('.bun-version', 'utf8').trim();
  expect(readme).toContain(`badge/bun-${bun}-`);
  expect(readme).toContain(`Requires Bun ${bun}`);
  const [, node] = /badge\/node-([\d.]+)-/u.exec(readme)!;
  expect(readFileSync('.circleci/bootstrap.sh', 'utf8')).toContain(node!);
  const major = (file: string, name: string) => /\d+/u.exec(JSON.stringify(manifest(file)).split(`"${name}":"`)[1]!)![0];
  expect(readme).toContain(`Vite ${major('apps/web/package.json', 'vite')} + React ${major('apps/web/package.json', 'react')}`);
  expect(readme).toContain(`Next.js ${major('apps/site/package.json', 'next')} + React`);
  expect(readme).toContain(`Sequelize ${major('apps/api/package.json', 'sequelize')}`);
  expect(readFileSync('docker-compose.yml', 'utf8')).toContain('image: postgres:16');
  expect(readme).toContain('PostgreSQL 16');
});

it('026/AC-008.1 describes every workflow and shows the board as an image only', () => {
  ['ci', 'ci-provider', 'deploy-vercel', 'main-source', 'readme-status'].forEach((name) => {
    expect(readme).toContain(`(.github/workflows/${name}.yml)`);
  });
  expect(readme).toContain('/raw/readme-status/linear-status.svg)](https://linear.app/jumentix/team/XNU/)');
  expect(readme).not.toContain('LINEAR-STATUS:');
});
