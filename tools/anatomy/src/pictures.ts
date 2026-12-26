/// <reference lib="dom" />
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from '@playwright/test';

type Page = { pictures: () => Promise<[string, string][]> };

/** Draws the still pictures of the body, for the cards and for a visitor without 3D. */
export default async function main(
  root: string,
  launch: () => Promise<Browser> = () => chromium.launch({ args: ['--use-gl=angle'] }),
): Promise<void> {
  const files = path.join(root, 'apps/site/public/anatomia');
  const work = await mkdtemp(path.join(os.tmpdir(), 'x-nurse-atlas-'));
  const built = await Bun.build({
    entrypoints: [path.join(import.meta.dir, 'pictures-page.ts')],
    outdir: work,
    target: 'browser',
  });
  if (!built.success) throw new AggregateError(built.logs, 'The page did not build.');
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === '/') return new Response('<!doctype html><script type="module" src="/pictures-page.js"></script>', { headers: { 'content-type': 'text/html' } });
      const name = path.basename(pathname);
      return new Response(Bun.file(path.join(
        pathname.startsWith('/anatomia/') ? files : work,
        name,
      )));
    },
  });
  const browser = await launch();
  try {
    const page = await browser.newPage();
    page.on('pageerror', (error) => { process.stderr.write(`${error.message}\n`); });
    await page.goto(server.url.href);
    await page.waitForFunction(() => 'pictures' in window);
    const all = await page.evaluate(() => (window as unknown as Page).pictures());
    await Promise.all(all
      .map(([name, data]) => writeFile(path.join(files, `${name}.webp`), Buffer.from(data.split(',')[1]!, 'base64'))));
    process.stdout.write(`${all.length} pictures\n`);
  } finally {
    await browser.close();
    await server.stop(true);
    await rm(work, { recursive: true });
  }
}

if (import.meta.main) await main(path.resolve(import.meta.dir, '../../..'));
