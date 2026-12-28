/**
 * The site as this process serves it (039/FR-001, 035/NFR-002).
 *
 * During a release the former process and this one listen on the same port, and the system chooses
 * who gets a connection. A page of the former version must not become a file of this one, and a
 * kept connection would hold the former process until it is killed. So each request has its own
 * connection, and an answer counts only when it carries the name that `infra/server/pm2/site.cjs`
 * gave to this process. Without a name nobody shares the port, and every answer counts.
 */
export const instanceHeader = 'x-xnurse-instance';

export type OwnSiteOptions = {
  origin: string;
  name?: string | undefined;
  /** How many answers of another process are left aside, one each `pauseMs`. */
  tries?: number;
  pauseMs?: number;
};

const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });

export default class OwnSite {
  readonly #origin: string;

  readonly #name: string | undefined;

  readonly #tries: number;

  readonly #pauseMs: number;

  constructor(options: OwnSiteOptions) {
    this.#origin = options.origin;
    this.#name = options.name;
    this.#tries = options.tries ?? 100;
    this.#pauseMs = options.pauseMs ?? 100;
  }

  /** The answer of this process for a path, or an error when only another one answered. */
  async ask(path: string, tries = this.#tries): Promise<Response> {
    const answer = await fetch(`${this.#origin}${path}`, {
      cache: 'no-store',
      redirect: 'manual',
      keepalive: false,
      headers: { connection: 'close', ...(this.#name ? { [instanceHeader]: this.#name } : {}) },
      signal: AbortSignal.timeout(30_000),
    });
    if (!this.#name || answer.headers.get(instanceHeader) === this.#name) return answer;
    await answer.body?.cancel();
    if (tries <= 1) throw new Error('another process of the site answered');
    await pause(this.#pauseMs);
    return this.ask(path, tries - 1);
  }

  /** Waits until this process answers: Next calls the start before it listens. */
  async listening(tries = 600): Promise<void> {
    const answered = await this.ask('/robots.txt', 1).then((answer) => answer.ok, () => false);
    if (answered || tries === 0) return;
    await pause(this.#pauseMs);
    await this.listening(tries - 1);
  }
}
