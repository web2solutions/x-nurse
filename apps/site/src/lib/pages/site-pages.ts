import PageStore from './page-store';
import StaticPages from './static-pages';

/** Next loads this file once for each of its bundles, so the generator belongs to the process. */
const key = Symbol.for('x-coach.static-pages');
const shared = globalThis as unknown as Record<symbol, StaticPages | undefined>;

/** The generator of this process; null where the pages are not kept, as in development. */
export const sitePages = (): StaticPages | null => shared[key] ?? null;

const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Waits until this same process answers: Next calls the start before it listens. */
async function listening(origin: string, tries = 600): Promise<void> {
  const answered = await fetch(`${origin}/robots.txt`, { cache: 'no-store' })
    .then((answer) => answer.ok, () => false);
  if (answered || tries === 0) return;
  await pause(100);
  await listening(origin, tries - 1);
}

/** Begins to keep the pages in `directory` (039/FR-001). */
export async function startSitePages(directory: string, port: string): Promise<void> {
  if (shared[key]) return;
  const origin = `http://127.0.0.1:${port}`;
  const pages = new StaticPages({
    store: new PageStore(directory),
    trial: process.env.SITE_PAGES_TRIAL === 'on',
    ask: (path) => fetch(`${origin}${path}`, {
      cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(30_000),
    }),
  });
  shared[key] = pages;
  // Next has its own answer to these signals and ends the process; this one only stops the work.
  ['SIGINT', 'SIGTERM'].forEach((signal) => process.once(signal, () => pages.stop()));
  await listening(origin);
  try {
    await pages.start();
  } catch (error) {
    process.stderr.write(`static pages: ${error instanceof Error ? error.message : 'failed'}\n`);
  }
}
