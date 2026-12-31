import { locales } from '@x-nurse/i18n';
import SiteLocale from '../site-locale';
import type PageStore from './page-store';
import { readFailures } from './read-failures';

/** One public page, as the site lists it. */
export type PageAddress = {
  path: string;
  /** The content it shows; a change of one of them makes the page again. */
  groups: string[];
  /** Changes with the content of the page itself. A list has none and is always made first. */
  version: string | null;
};

export type PageList = {
  pages: PageAddress[];
  /** What the header and the footer of every page show. */
  frame: string;
};

export type PageFailure = { path: string; reason: string };

/** What the backoffice, the panel, and the release read. */
export type PagesState = {
  /** True once a run over every page ended. A page that failed in it is in `failures`. */
  complete: boolean;
  pages: number;
  /** The run in progress, or null. */
  running: { reason: string; done: number; total: number; startedAt: string } | null;
  last: { reason: string; pages: number; seconds: number; finishedAt: string } | null;
  /** When all pages were last made. */
  lastFullAt: string | null;
  failures: PageFailure[];
};

type Clock = { now(): Date };

export type StaticPagesOptions = {
  store: PageStore;
  /** Asks the site itself for a path; the answer is what a visitor would get. */
  ask: (path: string) => Promise<Response>;
  clock?: Clock;
  workers?: number;
  retryMs?: number;
  /** A version on trial: no change reaches it, so the process after it looks for what changed. */
  trial?: boolean;
};

const nothing: PagesState = {
  complete: false, pages: 0, running: null, last: null, lastFullAt: null, failures: [],
};

/** The not-found page of each language, which the web server sends itself (039/FR-001). */
const notFoundPages = locales.map((locale) => SiteLocale.publicPath(locale, '/404'));

/** Files too, and no page lists them. `/sitemap.xml` and the search follow every group. */
const always: PageAddress[] = [
  '/sitemap.xml',
  '/robots.txt',
  ...notFoundPages,
  ...locales.flatMap((locale) => [
    SiteLocale.searchIndex(locale), SiteLocale.publicPath(locale, '/em-breve'),
  ]),
].map((path) => ({ path, groups: ['*'], version: null }));

const textOf = (error: unknown): string => (
  error instanceof Error ? error.message : 'unknown error'
);

type Waiter = (failure: string | null) => void;
type Run = { reason: string; done: number; total: number; startedAt: Date; full: boolean };

/**
 * Makes the public pages as files, from the pages of Next (spec 039, decision 0066). Pages wait in
 * two lines: what an operator waits for goes first, and the rest follows. A page is made by one
 * worker at a time, so an older one never replaces a newer one. A page that fails keeps its file.
 */
export default class StaticPages {
  readonly #store: PageStore;

  readonly #ask: (path: string) => Promise<Response>;

  readonly #clock: Clock;

  readonly #workers: number;

  readonly #retryMs: number;

  readonly #trial: boolean;

  readonly #first = new Set<string>();

  readonly #later = new Set<string>();

  readonly #making = new Map<string, Promise<void>>();

  /** The pages being asked beside others, and the end of the last one that is asked alone. */
  readonly #together = new Set<Promise<string | null>>();

  #alone: Promise<void> = Promise.resolve();

  /** Who waits for a page, by its path. */
  readonly #waiting = new Map<string, Waiter[]>();

  readonly #failures = new Map<string, string>();

  #known = new Map<string, PageAddress>();

  #frame = '';

  /** The list that was on disk when the process began, which the files there follow. */
  #former: PageList | null = null;

  #state: PagesState = nothing;

  #run: Run | null = null;

  /** True while a run over every page is asked for and has no page in line yet. */
  #beginning = false;

  #active = 0;

  /** Plans and writes of the state that did not end yet. */
  #pending = 0;

  #savedAt = 0;

  /** The state is written once at a time, because every write uses the same file beside it. */
  #saving: Promise<void> = Promise.resolve();

  #stopped = false;

  /** One change is planned at a time: the list of pages must not be read twice at once. */
  #planning: Promise<unknown> = Promise.resolve();

  #timer: ReturnType<typeof setInterval> | undefined;

  #loaded: Promise<void> | undefined;

  constructor(options: StaticPagesOptions) {
    this.#store = options.store;
    this.#ask = options.ask;
    this.#clock = options.clock ?? { now: () => new Date() };
    this.#workers = options.workers ?? 2;
    this.#retryMs = options.retryMs ?? 60_000;
    this.#trial = options.trial ?? false;
  }

  /**
   * Reads what is on disk. Without a complete set, all pages are made. A set made on trial, or
   * copied from the former version, only gets what is not as the list says (035/FR-016).
   */
  async start(): Promise<void> {
    await this.#load();
    const tick = () => { this.#turn().catch(() => {}); };
    this.#timer = setInterval(tick, this.#retryMs);
    this.#timer.unref?.();
    await this.#turn();
  }

  /**
   * What the process before this one left. Once, and before any plan: the site answers before the
   * start, so a change may come first, and it must be compared with these pages.
   */
  #load(): Promise<void> {
    this.#loaded ??= this.#readDisk();
    return this.#loaded;
  }

  async #readDisk(): Promise<void> {
    const [state, list] = await Promise.all([
      this.#store.read<PagesState>('state'), this.#store.read<PageList>('list'),
    ]);
    if (state) {
      // A process that ended in the middle of a run left pages behind, so all of them are made.
      const complete = state.complete && !state.running;
      this.#state = {
        ...nothing, ...state, running: null, complete,
      };
    }
    state?.failures.forEach(({ path, reason }) => this.#failures.set(path, reason));
    this.#former = list;
    if (list) this.#learn(list);
  }

  /**
   * The process ends. Only the pages that somebody waits for are still made: Next ends when its
   * requests end, and a whole run would hold the process, and with it the return to the former
   * version (035/NFR-002). The state on disk keeps the run, so the next process makes the rest.
   */
  stop(): void {
    this.#stopped = true;
    clearInterval(this.#timer);
    this.#later.clear();
  }

  /** True while a run, its plan, or a write of the state goes on: the process must not end. */
  busy(): boolean {
    return this.#run !== null || this.#beginning || this.#active > 0 || this.#pending > 0;
  }

  state(): PagesState {
    return {
      ...this.#state,
      running: this.#run && {
        reason: this.#run.reason,
        done: this.#run.done,
        total: this.#run.total,
        startedAt: this.#run.startedAt.toISOString(),
      },
      failures: [...this.#failures].map(([path, reason]) => ({ path, reason })),
    };
  }

  /**
   * Content of these groups changed (039/AC-002.1). It ends when the pages that show the change
   * are made: the lists and every page whose own content is another one. The other pages of the
   * group, which only mention it, follow. It throws when one of the first ones failed.
   */
  async changed(groups: readonly string[]): Promise<void> {
    const first = await this.#announced(groups.join(', '), async () => {
      const former = this.#known;
      const { frame } = await this.#read();
      const affected = [...this.#known.values()].filter((page) => (
        page.groups.includes('*') || page.groups.some((group) => groups.includes(group))));
      const own = affected.filter(({ path, version }) => (
        version === null || (former.size > 0 && former.get(path)?.version !== version)));
      const gone = [...former.keys()].filter((path) => !this.#known.has(path));
      const rest = frame ? [...this.#known.values()] : affected;
      const urgent = [...own.map(({ path }) => path), ...gone];
      const later = rest.map(({ path }) => path)
        .filter((path) => !urgent.includes(path));
      this.#begin(groups.join(', '), false);
      const waiting = this.#wait(urgent);
      this.#put(this.#first, urgent);
      this.#put(this.#later, later);
      // In an object, because the next change must not wait for these pages to be planned.
      return { waiting };
    });
    const failed = (await first.waiting).filter((reason) => reason !== null);
    if (failed.length > 0) throw new Error(`${failed.length} pages failed: ${failed[0]}`);
  }

  /** Makes every page again. It answers when the run began; false when one is already going. */
  async all(reason = 'all'): Promise<boolean> {
    return this.#whole(reason, () => [...this.#known.keys()]);
  }

  /**
   * The lists, the pages that are another one now or have no file, and every page when the header
   * or the footer changed. It covers a publication made during a release (035/AC-016.3).
   */
  #catchUp(): Promise<boolean> {
    return this.#whole('release', (present) => {
      const former = new Map(this.#former?.pages.map(({ path, version }) => [path, version]));
      const frame = this.#former?.frame !== this.#frame;
      return [...this.#known.values()]
        .filter(({ path, version }) => frame || version === null
          || former.get(path) !== version || !present.has(path))
        .map(({ path }) => path);
    });
  }

  /** A run that leaves a full set: it takes the pages `choose` gives, and drops what is gone. */
  async #whole(reason: string, choose: (present: Set<string>) => string[]): Promise<boolean> {
    if (this.#run?.full || this.#beginning) return false;
    // At once, because a second request may come while the first one waits for the disk.
    this.#beginning = true;
    return this.#announced(reason, async () => {
      await this.#read();
      const present = new Set(await this.#store.addresses());
      const orphans = [...present].filter((path) => !this.#known.has(path));
      const chosen = choose(present);
      // Together, because a run without a page in line would end at once.
      this.#begin(reason, true);
      this.#put(this.#later, chosen);
      // A page that could not leave is among the failures, so it is asked again, and leaves then.
      await Promise.all(orphans.map((path) => this.#store.remove(path).catch((error: unknown) => {
        this.#failures.set(path, textOf(error).slice(0, 200));
      })));
      return true;
    }).finally(() => { this.#beginning = false; });
  }

  /** Makes one page, and says why when it could not. */
  async one(path: string): Promise<string | null> {
    try {
      const { waiting } = await this.#announced(path, async () => {
        this.#begin(path, false);
        const made = this.#wait([path]);
        this.#put(this.#first, [path]);
        return { waiting: made };
      });
      return (await waiting)[0] ?? null;
    } catch (error) {
      return textOf(error).slice(0, 200);
    }
  }

  /** The public addresses that have a page, for the choice in the backoffice. */
  async list(): Promise<string[]> {
    if (this.#known.size === 0) await this.#plan(() => this.#read());
    return [...this.#known.keys()].sort((a, b) => a.localeCompare(b));
  }

  /** One turn of the clock. A run that does not begin is shown, and the next turn tries again. */
  async #turn(): Promise<void> {
    try {
      await this.#tick();
    } catch (error) {
      this.#failures.set('/sitemap.xml', `the run did not begin: ${textOf(error).slice(0, 170)}`);
      await this.#save(true).catch(() => {});
      throw error;
    }
  }

  async #tick(): Promise<void> {
    const { complete, lastFullAt } = this.#state;
    if (!complete) {
      await this.all('start');
      return;
    }
    if (!this.#trial && lastFullAt === null) {
      await this.#catchUp();
      return;
    }
    if (this.#run || this.#failures.size === 0) return;
    await this.#announced('retry', async () => {
      this.#begin('retry', false);
      this.#put(this.#later, [...this.#failures.keys()]);
    });
  }

  /** Reads the list of pages. Says whether the header or the footer changed. */
  async #read(): Promise<{ frame: boolean }> {
    const answer = await this.#ask('/internal/addresses');
    if (!answer.ok) throw new Error(`the list of pages answered ${answer.status}`);
    const list = await answer.json() as PageList;
    const frame = this.#frame !== '' && this.#frame !== list.frame;
    await this.#store.save('list', list);
    this.#learn(list);
    return { frame };
  }

  #learn(list: PageList): void {
    this.#known = new Map([...list.pages, ...always].map((page) => [page.path, page]));
    this.#frame = list.frame;
  }

  /**
   * Plans a run that is on disk before it changes anything: a process that ends at any moment after
   * leaves it for the next one, and a disk that refuses it leaves everything as it was.
   */
  #announced<T>(reason: string, work: () => Promise<T>): Promise<T> {
    return this.#plan(async () => {
      const startedAt = this.#clock.now().toISOString();
      const running = this.state().running ?? {
        reason, done: 0, total: 0, startedAt,
      };
      await this.#save(true, running);
      try {
        return await work();
      } finally {
        // What is true now: the run with its pages in line, or none when it could not begin.
        this.#save(true).catch(() => {});
      }
    });
  }

  #plan<T>(work: () => Promise<T>): Promise<T> {
    this.#pending += 1;
    const done = () => { this.#pending -= 1; };
    const ready = () => this.#load().then(work).finally(done);
    const next = this.#planning.then(ready, ready);
    this.#planning = next.catch(() => {});
    return next;
  }

  #begin(reason: string, full: boolean): void {
    if (this.#run) {
      if (full) {
        this.#run.full = true;
        this.#run.reason = reason;
      }
      return;
    }
    this.#run = {
      reason, done: 0, total: 0, startedAt: this.#clock.now(), full,
    };
  }

  #put(line: Set<string>, paths: readonly string[]): void {
    if (this.#stopped && line === this.#later) return;
    paths.forEach((path) => {
      if (this.#first.has(path)) return;
      if (line === this.#first) this.#later.delete(path);
      line.add(path);
    });
    this.#work();
  }

  #wait(paths: readonly string[]): Promise<(string | null)[]> {
    return Promise.all(paths.map((path) => new Promise<string | null>((resolve) => {
      this.#waiting.set(path, [...this.#waiting.get(path) ?? [], resolve]);
    })));
  }

  #work(): void {
    while (this.#active < this.#workers) {
      const line = this.#first.size > 0 ? this.#first : this.#later;
      const path = [...line].find((one) => !this.#making.has(one));
      if (path === undefined) break;
      line.delete(path);
      this.#active += 1;
      const making = this.#make(path).finally(() => {
        this.#active -= 1;
        this.#making.delete(path);
        this.#work();
      });
      this.#making.set(path, making);
    }
    if (this.#run && !this.#stopped) {
      this.#run.total = this.#run.done + this.#active + this.#first.size + this.#later.size;
      if (this.#run.total === this.#run.done) this.#end();
      else this.#save(false).catch(() => {});
    }
  }

  async #make(path: string): Promise<void> {
    // The ones who came after this page began wait for the next one.
    const waiting = this.#waiting.get(path) ?? [];
    this.#waiting.delete(path);
    // A dropped connection is not worth a failure: the second try answers for the page. It is made
    // alone, because the count of failed reads belongs to the process, and not to one page.
    let reason = await this.#beside(path);
    if (reason !== null) reason = await this.#apart(path);
    if (reason === null) this.#failures.delete(path);
    else this.#failures.set(path, reason);
    if (this.#run) this.#run.done += 1;
    waiting.forEach((resolve) => resolve(reason));
  }

  async #beside(path: string): Promise<string | null> {
    let last;
    do {
      last = this.#alone;
      // eslint-disable-next-line no-await-in-loop
      await last;
    } while (last !== this.#alone);
    const writing = this.#write(path);
    this.#together.add(writing);
    return writing.finally(() => this.#together.delete(writing));
  }

  async #apart(path: string): Promise<string | null> {
    const former = this.#alone;
    let end = () => {};
    this.#alone = new Promise((resolve) => { end = resolve; });
    await former;
    await Promise.all(this.#together);
    return this.#write(path).finally(end);
  }

  /** Null when the file is right, or the reason why the former one stayed. */
  async #write(path: string): Promise<string | null> {
    try {
      const before = readFailures();
      const answer = await this.#ask(path);
      const content = Buffer.from(await answer.arrayBuffer());
      if (readFailures() !== before) return 'a read of the API failed';
      // Unpublished, or moved for good. Any other redirect says nothing about the content.
      const missing = notFoundPages.includes(path);
      if (!missing && [404, 410, 301, 308].includes(answer.status)) {
        await this.#store.remove(path);
        return null;
      }
      if (answer.status !== (missing ? 404 : 200)) return `the page answered ${answer.status}`;
      if (content.length === 0) return 'the page is empty';
      await this.#store.write(path, content);
      return null;
    } catch (error) {
      return textOf(error).slice(0, 200);
    }
  }

  #end(): void {
    const run = this.#run!;
    const now = this.#clock.now();
    this.#run = null;
    this.#state = {
      ...this.#state,
      complete: this.#state.complete || run.full,
      pages: this.#known.size,
      last: {
        reason: run.reason,
        pages: run.done,
        seconds: Math.round((now.getTime() - run.startedAt.getTime()) / 100) / 10,
        finishedAt: now.toISOString(),
      },
      lastFullAt: run.full && !this.#trial ? now.toISOString() : this.#state.lastFullAt,
    };
    this.#save(true).catch(() => {});
  }

  /**
   * The state on disk is for the readers outside this process; twice a second is enough. It throws
   * when the disk refuses it: whoever promises that a run is on disk must know.
   */
  #save(atOnce: boolean, running?: PagesState['running']): Promise<void> {
    const now = this.#clock.now().getTime();
    if (!atOnce && now - this.#savedAt < 500) return this.#saving;
    this.#savedAt = now;
    this.#pending += 1;
    const saved = this.#saving.then(() => this.#store.save('state', {
      ...this.state(), ...(running ? { running } : {}),
    }));
    this.#saving = saved.catch(() => {}).finally(() => { this.#pending -= 1; });
    return saved;
  }
}
