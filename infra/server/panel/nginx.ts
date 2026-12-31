import { X509Certificate } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import {
  defaultsOf, onlyValid, siteNames, type NginxSettings, type SiteKey,
} from './nginx-settings.ts';
import { routesOf } from './routes.ts';
import TrafficLog from './traffic.ts';
import type { NginxView, Status } from './views.ts';

const templates = '/usr/local/lib/xnurse/nginx';

/** The answer of `stub_status`. */
export function readStatus(text: string): Status | null {
  const numbers = [...text.matchAll(/\d+/gu)].map(Number);
  const [active, , , requests, reading, writing, waiting] = numbers;
  return numbers.length !== 7 ? null : {
    active: active!, reading: reading!, writing: writing!, waiting: waiting!, requests: requests!,
  };
}

/** The side of nginx that the agent reads (035/AC-017.8). */
export default class Nginx {
  readonly #log = new TrafficLog('/var/log/nginx/xnurse.log');

  #defaults: NginxSettings | null = null;

  #before: { at: number; requests: number } | null = null;

  async view(): Promise<Omit<NginxView, 'passing'>> {
    const now = Date.now();
    const [status, settings] = await Promise.all([
      fetch('http://127.0.0.1:8081/nginx-status', { signal: AbortSignal.timeout(2000) })
        .then((answer) => answer.text()).then(readStatus, () => null),
      readFile('/etc/xnurse/nginx.json', 'utf8').then((text) => onlyValid(JSON.parse(text)))
        .catch(() => ({})),
      this.#log.read(),
    ]);
    const before = this.#before;
    this.#before = status && { at: now, requests: status.requests };
    this.#defaults ??= await Nginx.#readDefaults();
    return {
      status: status && {
        active: status.active,
        reading: status.reading,
        writing: status.writing,
        waiting: status.waiting,
      },
      requestsPerSecond: status && before && status.requests >= before.requests && now > before.at
        ? (status.requests - before.requests) / ((now - before.at) / 1000) : null,
      sites: await Promise.all(Object.entries(siteNames).map(async ([key, name]) => ({
        key: key as SiteKey,
        name,
        published: await stat(`/etc/nginx/sites-enabled/${name}.conf`).then(() => true, () => false),
        certificateEnds: await readFile(`/etc/letsencrypt/live/${name}/fullchain.pem`)
          .then((text) => Date.parse(new X509Certificate(text).validTo), () => null),
        traffic: this.#log.of(name, now),
        routes: routesOf(await readFile(`/etc/nginx/sites-enabled/${name}.conf`, 'utf8')
          .catch(() => ''), name),
      }))),
      pages: this.#log.of(`${siteNames.site}/`, now),
      app: this.#log.of(`${siteNames.site}/app`, now),
      settings,
      defaults: this.#defaults,
    };
  }

  /** The files in use, only to read. They name the keys of the certificates and hold none. */
  static async files(): Promise<{ name: string; text: string }[]> {
    const all = [
      '/etc/nginx/nginx.conf',
      ...['limits', 'upstreams'].map((name) => `/etc/nginx/conf.d/xnurse-${name}.conf`),
      ...['server', 'proxy'].map((name) => `/etc/nginx/snippets/xnurse-${name}.conf`),
      ...Object.values(siteNames).map((name) => `/etc/nginx/sites-enabled/${name}.conf`),
    ];
    const texts = await Promise.all(all.map((name) => readFile(name, 'utf8').then(
      (text) => [{ name, text }],
      () => [],
    )));
    return texts.flat();
  }

  static async #readDefaults(): Promise<NginxSettings> {
    const names = ['xnurse-limits', 'xnurse-server', 'xnurse-proxy', 'xnurse-upstreams',
      ...Object.values(siteNames)];
    const texts = new Map(await Promise.all(names.map(async (name) => (
      [name, await readFile(`${templates}/${name}.conf`, 'utf8')] as const))));
    return defaultsOf((name) => texts.get(name) ?? '');
  }
}
