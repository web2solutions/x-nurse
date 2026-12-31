import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import {
  mkdtemp, readdir, readFile, rm, stat, writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import PageStore from './page-store';
import { countReadFailure } from './read-failures';
import StaticPages, { type PageAddress } from './static-pages';

const extra = ['/sitemap.xml', '/robots.txt', '/en/busca.json', '/en/coming-soon', '/pt/busca.json', '/pt/coming-soon'];

/** The site answers these with its not-found page, and they are files too. */
const notFound = ['/en/404', '/pt/404'];

/** The site as the generator sees it: a list of pages and what each one answers. */
class FakeSite {
  pages = new Map<string, { page: PageAddress; text: string; status?: number }>();

  frame = 'one';

  listStatus = 200;

  asked: string[] = [];

  /** Runs while a page is being made. */
  // eslint-disable-next-line class-methods-use-this
  during: (address: string) => Promise<void> | void = () => {};

  put(address: string, text: string, groups = ['catalog'], version: string | null = text): void {
    this.pages.set(address, { page: { path: address, groups, version }, text });
  }

  ask = async (address: string): Promise<Response> => {
    if (address === '/internal/addresses') {
      return Response.json(
        { pages: [...this.pages.values()].map(({ page }) => page), frame: this.frame },
        { status: this.listStatus },
      );
    }
    this.asked.push(address);
    await this.during(address);
    const found = this.pages.get(address);
    if (notFound.includes(address)) return new Response('not found', { status: 404 });
    if (!found) return new Response(extra.includes(address) ? address : 'missing', { status: extra.includes(address) ? 200 : 404 });
    return new Response(found.text, { status: found.status ?? 200 });
  };
}

let folder: string;
let site: FakeSite;
let running: StaticPages[];

const file = (name: string) => readFile(path.join(folder, name), 'utf8').catch(() => null);

async function idle(pages: StaticPages): Promise<void> {
  if (pages.state().running !== null) {
    await Bun.sleep(2);
    await idle(pages);
    return;
  }
  // The state reaches the disk a moment later, and later still on a busy machine.
  const written = async (tries: number): Promise<void> => {
    if (tries === 0 || await file('.state.json') === JSON.stringify(pages.state())) return;
    await Bun.sleep(5);
    await written(tries - 1);
  };
  await written(100);
}

async function until(done: () => boolean, tries = 1000): Promise<void> {
  if (done()) return;
  if (tries === 0) throw new Error('It did not happen in time.');
  await Bun.sleep(5);
  await until(done, tries - 1);
}

function generator(options: Partial<ConstructorParameters<typeof StaticPages>[0]> = {}) {
  const pages = new StaticPages({
    store: new PageStore(folder), ask: site.ask, retryMs: 3_600_000, ...options,
  });
  running.push(pages);
  return pages;
}

async function started(options = {}): Promise<StaticPages> {
  const pages = generator(options);
  await pages.start();
  await idle(pages);
  site.asked = [];
  return pages;
}

beforeEach(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'pages-'));
  site = new FakeSite();
  running = [];
  site.put('/', 'home', ['*'], null);
  site.put('/peptideos', 'list', ['catalog'], null);
  site.put('/peptideos/bpc-157', 'bpc one');
  site.put('/peptideos/tb-500', 'tb one');
  site.put('/alimentos/arroz', 'rice', ['nutrition']);
});

afterEach(async () => {
  running.forEach((pages) => pages.stop());
  await rm(folder, { recursive: true, force: true });
});

describe('PageStore (039/FR-001)', () => {
  it('gives each address one file inside the folder, and back', () => {
    const files: [string, string | null][] = [
      ['/', 'index.html'],
      ['/peptideos/bpc-157', 'peptideos/bpc-157.html'],
      ['/exercicios/supino%20reto', 'exercicios/supino reto.html'],
      ['/en', 'en.html'],
      ['/pt/busca.json', 'pt/busca.json'],
      ['/molecula/bpc-157', 'molecula/bpc-157.txt'],
      ['/../etc/passwd', null], ['/a/%2e%2e/b', null], ['/.env', null], ['/a//b', null],
      ['/a%00b', null], ['/a%5Cb', null], ['/%E0%A4%A', null], [`/${'a'.repeat(201)}`, null],
      ['peptideos', null],
    ];
    expect(files.map(([address]) => [address, PageStore.fileOf(address)])).toEqual(files);
    files.filter(([, name]) => name !== null)
      .forEach(([address, name]) => expect(PageStore.addressOf(name!)).toBe(address));
  });

  it('writes a readable page with its compressed copy, and keeps the date of the same content', async () => {
    const store = new PageStore(folder);
    await store.write('/a/b', Buffer.from('text'));
    const target = path.join(folder, 'a/b.html');
    expect(gunzipSync(await readFile(`${target}.gz`)).toString()).toBe('text');
    expect((await stat(target)).mode % 0o1000).toBe(0o644);
    expect((await stat(path.dirname(target))).mode % 0o1000).toBe(0o755);
    const { mtimeMs } = await stat(target);
    await Bun.sleep(5);
    await store.write('/a/b', Buffer.from('text'));
    expect((await stat(target)).mtimeMs).toBe(mtimeMs);
    expect((await readdir(path.join(folder, 'a'))).sort()).toEqual(['b.html', 'b.html.gz']);
    // A process that ended between the two files left another page in the compressed one.
    await writeFile(`${target}.gz`, gzipSync('former'));
    await store.write('/a/b', Buffer.from('text'));
    expect(gunzipSync(await readFile(`${target}.gz`)).toString()).toBe('text');
    await store.remove('/a/b');
    expect(await store.addresses()).toEqual([]);
    await store.remove('/..');
    await expect(store.write('/..', Buffer.from('x'))).rejects.toThrow('cannot be a file');
  });
});

describe('StaticPages (039/FR-001, FR-002, FR-004, T-004)', () => {
  it('makes every page at the start, and nothing at a later one (039/FR-002)', async () => {
    const pages = await started();
    expect(await file('index.html')).toBe('home');
    expect(await file('peptideos/bpc-157.html')).toBe('bpc one');
    expect(pages.state()).toMatchObject({
      complete: true, pages: 13, running: null, failures: [], last: { reason: 'start', pages: 13 },
    });
    await started();
    expect(site.asked).toEqual([]);
    const later = generator({ clock: { now: () => new Date(Date.now() + 25 * 3_600_000) } });
    await later.start();
    await idle(later);
    expect(site.asked).toEqual([]);
  });

  it('035/AC-016.3 — after a trial it makes only the lists and what is another page now', async () => {
    const trial = await started({ trial: true });
    expect(trial.state()).toMatchObject({ complete: true, lastFullAt: null });
    trial.stop();
    site.put('/peptideos/bpc-157', 'changed during the trial');
    site.pages.delete('/alimentos/arroz');
    const pages = generator();
    await pages.start();
    await idle(pages);
    expect([...site.asked].sort()).toEqual([
      ...extra, ...notFound, '/', '/peptideos', '/peptideos/bpc-157',
    ].sort());
    expect(await file('peptideos/bpc-157.html')).toBe('changed during the trial');
    expect(await file('alimentos/arroz.html')).toBeNull();
    expect(pages.state().last?.reason).toBe('release');
    expect(pages.state().lastFullAt).not.toBeNull();
    site.asked = [];
    await started();
    expect(site.asked).toEqual([]);
  });

  it('035/AC-016.3 — after a trial, another header or footer makes every page', async () => {
    (await started({ trial: true })).stop();
    site.frame = 'two';
    await started().then((pages) => {
      expect(pages.state().last).toMatchObject({ reason: 'release', pages: 13 });
    });
  });

  it('035/AC-016.3 — after a trial, a page whose file is not there is made', async () => {
    (await started({ trial: true })).stop();
    await rm(path.join(folder, 'peptideos/tb-500.html'));
    await started();
    expect(await file('peptideos/tb-500.html')).toBe('tb one');
  });

  it('035/AC-016.3 — a change that comes first does not hide what the catch-up must make', async () => {
    (await started({ trial: true })).stop();
    site.put('/alimentos/arroz', 'brown rice', ['nutrition']);
    const pages = generator();
    const change = pages.changed(['catalog']);
    const start = pages.start();
    await change;
    await start;
    await idle(pages);
    expect(await file('alimentos/arroz.html')).toBe('brown rice');
  });

  it('035/FR-016 — it is busy from the plan of a run until the state is on disk', async () => {
    const pages = await started();
    await until(() => !pages.busy());
    let release = () => {};
    site.during = () => new Promise<void>((resolve) => { release = resolve; });
    const one = pages.one('/peptideos/tb-500');
    expect(pages.busy()).toBe(true);
    await until(() => site.asked.length === 1);
    expect(pages.busy()).toBe(true);
    release();
    await one;
    await until(() => !pages.busy());
    expect(JSON.parse((await file('.state.json'))!).running).toBeNull();
  });

  it('AC-002.1 — makes the lists and the changed page before it answers, and the rest after', async () => {
    const pages = await started({ workers: 1 });
    site.put('/peptideos/bpc-157', 'bpc two');
    site.put('/peptideos/novo', 'new');
    await pages.changed(['catalog']);
    expect(await file('peptideos/bpc-157.html')).toBe('bpc two');
    expect(await file('peptideos/novo.html')).toBe('new');
    await idle(pages);
    expect(site.asked.at(-1)).toBe('/peptideos/tb-500');
    expect(new Set(site.asked).size).toBe(site.asked.length);
    expect(site.asked).not.toContain('/alimentos/arroz');
  });

  it('AC-004.2 — removes the page of an unpublished item before it answers', async () => {
    const pages = await started();
    site.pages.delete('/peptideos/bpc-157');
    await pages.changed(['catalog']);
    expect(await file('peptideos/bpc-157.html')).toBeNull();
    expect(await file('peptideos/bpc-157.html.gz')).toBeNull();
    expect(await file('peptideos/tb-500.html')).toBe('tb one');
  });

  it('makes every page again when the header or the footer changes', async () => {
    const pages = await started();
    site.frame = 'two';
    await pages.changed(['catalog']);
    await idle(pages);
    expect(site.asked).toContain('/alimentos/arroz');
  });

  it('AC-004.1 — keeps the former page when a read fails, says why, and tries it again', async () => {
    const pages = await started();
    site.put('/peptideos/bpc-157', 'an empty list');
    site.during = (address) => { if (address === '/peptideos/bpc-157') countReadFailure(); };
    await expect(pages.changed(['catalog'])).rejects.toThrow('a read of the API failed');
    expect(await file('peptideos/bpc-157.html')).toBe('bpc one');
    expect(pages.state().failures).toContainEqual({
      path: '/peptideos/bpc-157', reason: 'a read of the API failed',
    });
    await idle(pages);
    site.during = () => {};
    const again = generator();
    await again.start();
    await idle(again);
    expect(again.state().failures).toEqual([]);
    expect(await file('peptideos/bpc-157.html')).toBe('an empty list');
  });

  it('keeps the former page after an error, an empty answer, or no answer', async () => {
    const pages = await started();
    site.pages.get('/peptideos/bpc-157')!.status = 500;
    expect(await pages.one('/peptideos/bpc-157')).toBe('the page answered 500');
    site.pages.get('/peptideos/tb-500')!.text = '';
    expect(await pages.one('/peptideos/tb-500')).toBe('the page is empty');
    site.during = () => { throw new Error('connection refused'); };
    expect(await pages.one('/')).toBe('connection refused');
    expect(await file('peptideos/bpc-157.html')).toBe('bpc one');
    expect(await file('peptideos/tb-500.html')).toBe('tb one');
    expect(await file('index.html')).toBe('home');
  });

  it('AC-004.1 — a failed read of one page is not the failure of the page beside it', async () => {
    const pages = await started({ workers: 2 });
    site.put('/peptideos/bpc-157', 'bpc two');
    site.put('/peptideos/tb-500', 'tb two');
    // Both pages are asked at once, and the read of only one of them fails while they are.
    site.during = async (address) => {
      if (address === '/peptideos/bpc-157') countReadFailure();
      await Bun.sleep(5);
    };
    await expect(pages.changed(['catalog'])).rejects.toThrow('1 pages failed');
    expect(await file('peptideos/bpc-157.html')).toBe('bpc one');
    expect(await file('peptideos/tb-500.html')).toBe('tb two');
    expect(pages.state().failures.map(({ path: failed }) => failed)).toEqual(['/peptideos/bpc-157']);
  });

  it('AC-004.2 — a page that moved for good leaves, and any other redirect keeps the file', async () => {
    const pages = await started();
    const page = site.pages.get('/peptideos/bpc-157')!;
    page.status = 307;
    expect(await pages.one('/peptideos/bpc-157')).toBe('the page answered 307');
    expect(await file('peptideos/bpc-157.html')).toBe('bpc one');
    page.status = 308;
    expect(await pages.one('/peptideos/bpc-157')).toBeNull();
    expect(await file('peptideos/bpc-157.html')).toBeNull();
  });

  it('FR-002 — a run of a release that does not begin is among the failures, until one does', async () => {
    const trial = await started({ trial: true });
    trial.stop();
    site.listStatus = 503;
    const pages = generator({ retryMs: 5 });
    await expect(pages.start()).rejects.toThrow('503');
    expect(pages.state().failures).toEqual([{
      path: '/sitemap.xml', reason: 'the run did not begin: the list of pages answered 503',
    }]);
    site.listStatus = 200;
    await until(() => pages.state().lastFullAt !== null);
    await idle(pages);
    expect(pages.state().failures).toEqual([]);
  });

  it('keeps the not-found page of each language as a file (039/FR-001)', async () => {
    await started();
    expect(await file('pt/404.html')).toBe('not found');
    expect(await file('en/404.html')).toBe('not found');
  });

  it('AC-002.1 — a change that comes before the start is compared with the pages on disk', async () => {
    await started();
    site.put('/peptideos/bpc-157', 'bpc two');
    // The site answers before the generator of the new process starts.
    const pages = generator();
    const change = pages.changed(['catalog']);
    const start = pages.start();
    await change;
    expect(await file('peptideos/bpc-157.html')).toBe('bpc two');
    expect(site.asked).toContain('/peptideos/bpc-157');
    await start;
    await idle(pages);
    expect(pages.state().failures).toEqual([]);
  });

  it('035/NFR-002 — a run goes on when a page without an address cannot be removed', async () => {
    const store = new PageStore(folder);
    const pages = await started({ store });
    const remove = store.remove.bind(store);
    store.remove = async () => { throw new Error('read-only disk'); };
    site.pages.delete('/peptideos/tb-500');
    expect(await pages.all()).toBe(true);
    await idle(pages);
    expect(pages.state().last).toMatchObject({ reason: 'all' });
    expect(pages.state().failures).toEqual([{ path: '/peptideos/tb-500', reason: 'read-only disk' }]);
    store.remove = remove;
    expect(await pages.one('/peptideos/tb-500')).toBeNull();
    expect(await file('peptideos/tb-500.html')).toBeNull();
  });

  it('FR-002 — a first run that does not begin is on disk with its reason', async () => {
    site.listStatus = 503;
    const pages = generator();
    await expect(pages.start()).rejects.toThrow('503');
    expect(JSON.parse((await file('.state.json'))!)).toMatchObject({
      complete: false,
      failures: [{ path: '/sitemap.xml', reason: 'the run did not begin: the list of pages answered 503' }],
    });
  });

  it('035/NFR-002 — does not say that a run began when the disk did not keep it', async () => {
    const store = new PageStore(folder);
    const pages = await started({ store });
    const save = store.save.bind(store);
    store.save = async (name, value) => {
      if (name === 'state') throw new Error('no space left');
      await save(name, value);
    };
    site.pages.delete('/peptideos/tb-500');
    site.put('/peptideos/bpc-157', 'bpc two');
    await expect(pages.all()).rejects.toThrow('no space left');
    await expect(pages.changed(['catalog'])).rejects.toThrow('no space left');
    expect(await pages.one('/peptideos/bpc-157')).toBe('no space left');
    // Nothing began, and nothing left its place.
    expect(pages.state().running).toBeNull();
    expect(site.asked).toEqual([]);
    expect(await file('peptideos/tb-500.html')).toBe('tb one');
    store.save = save;
    await pages.changed(['catalog']);
    expect(await file('peptideos/tb-500.html')).toBeNull();
    expect(await file('peptideos/bpc-157.html')).toBe('bpc two');
  });

  it('removes nothing when the list of pages cannot be read', async () => {
    const pages = await started();
    site.pages.clear();
    site.listStatus = 503;
    await expect(pages.changed(['catalog'])).rejects.toThrow('the list of pages answered 503');
    await expect(pages.all()).rejects.toThrow('503');
    expect(await file('peptideos/bpc-157.html')).toBe('bpc one');
    site.listStatus = 200;
    site.put('/', 'home two', ['*'], null);
    await pages.changed(['catalog']);
    expect(await file('index.html')).toBe('home two');
  });

  it('gives the last word to a change that arrives while the page is being made', async () => {
    const pages = await started();
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    const { ask } = site;
    let first = true;
    const slow = generator({
      ask: async (address) => {
        const answer = await ask(address);
        if (address === '/peptideos/bpc-157' && first) {
          first = false;
          await held;
        }
        return answer;
      },
    });
    pages.stop();
    await slow.start();
    const old = slow.one('/peptideos/bpc-157');
    await Bun.sleep(5);
    site.put('/peptideos/bpc-157', 'bpc two');
    const change = slow.changed(['catalog']);
    await Bun.sleep(5);
    release();
    await Promise.all([old, change]);
    expect(await file('peptideos/bpc-157.html')).toBe('bpc two');
  });

  it('runs one generation of every page at a time', async () => {
    const pages = await started();
    expect(await Promise.all([pages.all('operator'), pages.all('operator')])).toEqual([true, false]);
    await idle(pages);
    expect(pages.state().last).toMatchObject({ reason: 'operator', pages: 13 });
    expect(await pages.all()).toBe(true);
    await idle(pages);
  });

  it('035/NFR-002 — a stop leaves the run, ends what somebody waits for, and the next start makes all', async () => {
    const pages = generator({ workers: 1 });
    await pages.start();
    await idle(pages);
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    site.asked = [];
    site.during = () => held;
    // At once after the run before it: the new run is on disk when the answer comes.
    expect(await pages.all()).toBe(true);
    expect(JSON.parse((await file('.state.json'))!)).toMatchObject({ running: { reason: 'all' } });
    const one = pages.one('/peptideos/tb-500');
    await Bun.sleep(20);
    pages.stop();
    release();
    expect(await one).toBeNull();
    await Bun.sleep(20);
    expect(site.asked).toHaveLength(2);
    expect(site.asked[1]).toBe('/peptideos/tb-500');

    site.asked = [];
    site.during = () => {};
    const next = generator();
    await next.start();
    await idle(next);
    expect(site.asked).toHaveLength(site.pages.size + extra.length + notFound.length);
    expect(next.state().last?.reason).toBe('start');
  });

  it('035/NFR-002 — a process that ends while it makes one page leaves it for the next one', async () => {
    const pages = await started();
    site.put('/peptideos/bpc-157', 'bpc two');
    let left: string | null = null;
    site.during = async () => { left ??= await file('.state.json'); };
    expect(await pages.one('/peptideos/bpc-157')).toBeNull();
    pages.stop();
    await idle(pages);
    // The disk as it was when the page began, with the former page still in its place.
    await writeFile(path.join(folder, '.state.json'), left!);
    await writeFile(path.join(folder, 'peptideos/bpc-157.html'), 'bpc one');
    await started();
    expect(await file('peptideos/bpc-157.html')).toBe('bpc two');
  });

  it('starts again from a state that cannot be read', async () => {
    await started();
    await writeFile(path.join(folder, '.state.json'), '{"complete":');
    await started();
    expect(await file('index.html')).toBe('home');
    expect(await (await started()).list()).toContain('/peptideos/bpc-157');
  });
});
