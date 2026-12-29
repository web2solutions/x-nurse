import { DelegationPath, safeText } from './safe-text.ts';
import RequestPath from './request-path.ts';

/** Why a request did not give its page (040/AC-009.1). `fine` did. */
export type Cause =
  | 'fine' | 'probe' | 'gave-up' | 'broken-link' | 'not-found' | 'limited' | 'refused' | 'entry'
  | 'too-large' | 'late' | 'failed';
export type OriginKind = 'person' | 'robot' | 'attack' | 'own';

/** One line of the log of the origins, without the query of its address. */
export type Asked = {
  at: number; address: string; host: string; method: string; path: string; status: number;
  bytes: number; ms: number;
  /** The time of the service behind nginx, or null when a file answered. */
  serviceMs: number | null;
  agent: string;
  /** The name of the site that the visitor came from. */
  from: string;
  /** The address or its query had the form of an attack. */
  odd: boolean;
  /** The code of the request in the API (038/FR-010). */
  code: string;
  /** nginx's independent request identifier permits idempotent archive recovery. */
  requestId?: string;
  /** Old rewritten paths cannot prove what a visitor originally requested. */
  pathSource?: 'original' | 'legacy-internal' | 'legacy';
};

/** What nobody opens in this product: secrets, and programs that it does not have. */
const probed = /(?:^|\/)\.(?!well-known(?:\/|$))\w|\.(?:php\d?|aspx?|jsp|cgi|sql|bak|old|env|ini|conf|config|log|ya?ml|tfstate|zip|gz|tar|tgz|rar|7z)$|(?:^|\/)(?:wp-(?:admin|login|content|includes|json)|xmlrpc|phpmyadmin|pma|cgi-bin|vendor\/phpunit|actuator|solr|boaform|hnap1|owa|autodiscover|geoserver|jenkins|manager\/html|_ignition|telescope|server-status|console\/login)(?:\/|$|\.)/iu;
const forms = /\.\.[/\\]|%2e%2e|<script|\bunion\b.+\bselect\b|\/etc\/passwd|\$\{jndi:|;\s*(?:wget|curl|sh|bash)\b|\bsleep\(\d/iu;
const scanners = /sqlmap|nikto|nuclei|masscan|zgrab|nmap|dirbuster|gobuster|feroxbuster|wpscan|acunetix|nessus|openvas|hydra|l9explore|censys|expanse/iu;
const robots = /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|embedly|preview|headless|python-|curl\/|wget\/|go-http-client|okhttp|java\/|libwww|scrapy|httpx|axios|node-fetch|monitor/iu;
const entries = /^\/v1\/(?!app\/auth\/session$).*(?:auth|invit|password|sign-)/u;
const usual = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

/** The search engines, and the names that their addresses lead back to. */
export const engines: readonly (readonly [RegExp, readonly string[]])[] = [
  [/googlebot|google-inspectiontool|googleother|storebot-google|adsbot-google/iu, ['googlebot.com', 'google.com']],
  [/bingbot|adidxbot|bingpreview/iu, ['search.msn.com']],
  [/applebot/iu, ['applebot.apple.com']],
  [/yandex/iu, ['yandex.ru', 'yandex.net', 'yandex.com']],
  [/baiduspider/iu, ['baidu.com', 'baidu.jp']],
  [/duckduckbot/iu, ['duckduckgo.com']],
];

export function readAsked(line: string): Asked | null {
  try {
    const value = Object(JSON.parse(line)) as Record<string, unknown>;
    const text = (name: string, longest: number) => String(value[name] ?? '').slice(0, longest);
    const at = Number(value.at) * 1000;
    if (!Number.isFinite(at) || at <= 0 || text('address', 60) === '') {
      return null;
    }
    const service = Number.parseFloat(text('service', 60));
    const requestPath = DelegationPath.evidence(text('path', 2000).split(/[?#]/u)[0] ?? '');
    const original = Number(value.v) === 2;
    const internal = /^\/(?:current|opt\/xnurse\/(?:current|releases\/[\w.-]+))\/apps\/site\/\.next\/static\//u.test(requestPath);
    const requestId = text('requestId', 64);
    let pathSource: Asked['pathSource'] = 'legacy';
    if (original) pathSource = 'original';
    else if (internal) pathSource = 'legacy-internal';
    return {
      at: Math.round(at),
      address: text('address', 60),
      host: text('host', 100),
      method: text('method', 12),
      path: requestPath,
      status: Number(value.status) || 0,
      bytes: Number(value.bytes) || 0,
      ms: Math.round((Number(value.seconds) || 0) * 1000),
      serviceMs: Number.isFinite(service) ? Math.round(service * 1000) : null,
      agent: safeText(text('agent', 1000), 300),
      from: text('from', 100),
      odd: Number(value.odd) === 1,
      code: /^[\w-]{8,64}$/u.test(text('code', 64)) ? text('code', 64) : '',
      ...(original && /^[a-f\d]{32}$/iu.test(requestId) ? { requestId: requestId.toLowerCase() } : {}),
      pathSource,
    };
  } catch {
    return null;
  }
}

export const isProbe = ({ path, odd, pathSource }: Pick<Asked, 'path' | 'odd' | 'pathSource'>): boolean => (
  odd || forms.test(RequestPath.decoded(path))
  || (pathSource !== 'legacy-internal' && probed.test(RequestPath.decoded(path))));

export function causeOf(asked: Asked, hosts: readonly string[]): Cause {
  const { status } = asked;
  if (status < 400) {
    return 'fine';
  }
  if (status === 429) {
    return 'limited';
  }
  if (isProbe(asked) && status < 500) {
    return 'probe';
  }
  if (status === 499) {
    return 'gave-up';
  }
  if (status === 404 || status === 410) {
    return hosts.includes(asked.from) ? 'broken-link' : 'not-found';
  }
  if (status === 413) {
    return 'too-large';
  }
  if (status === 504) {
    return 'late';
  }
  if (status >= 500) {
    return 'failed';
  }
  return entries.test(asked.path) ? 'entry' : 'refused';
}

/** An IPv6 visitor owns a whole /64, so it is judged and closed as one. */
export function networkOf(address: string): string {
  if (!address.includes(':')) {
    return address;
  }
  const inside = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/iu.exec(address)?.[1];
  if (inside) {
    return inside;
  }
  const [head = '', tail] = address.toLowerCase().split('%')[0]!.split('::');
  const first = head === '' ? [] : head.split(':');
  const last = tail ? tail.split(':') : [];
  const groups = tail === undefined ? first
    : [...first, ...Array.from({ length: 8 - first.length - last.length }, () => '0'), ...last];
  return `${groups.slice(0, 4).map((each) => parseInt(each, 16).toString(16)).join(':')}::/64`;
}

export const isRobot = (agent: string): boolean => agent.trim() === '' || robots.test(agent);

const windowMs = 10 * 60_000;
/** An origin at this score is an attack. */
export const limit = 20;
const words = {
  probe: 'procurou',
  odd: 'mandou código no endereço',
  scanner: 'usa um programa de ataque',
  entry: 'errou a entrada muitas vezes',
  method: 'usou um comando que o site não tem',
  missing: 'abriu dezenas de endereços que não existem',
} as const;

type Sign = { at: number; score: number; words: string };

/**
 * 040/FR-010: the signs that one origin gave in the last ten minutes. No sign is a count of its
 * requests: many people can share one address, as in a gym (040, section 10).
 */
export class Signs {
  readonly #signs = new Map<string, Sign>();

  readonly #refused: number[] = [];

  readonly #missing = new Map<string, number>();

  add(asked: Asked, cause: Cause): void {
    const { at } = asked;
    const decoded = RequestPath.decoded(asked.path);
    const sign = (key: string, score: number, text: string) => (
      this.#signs.set(key, { at, score, words: text }));
    if (asked.odd || forms.test(decoded)) {
      sign('odd', limit, words.odd);
    } else if (asked.pathSource !== 'legacy-internal' && probed.test(decoded)) {
      sign(`probe ${asked.path}`, limit / 2, `${words.probe} ${asked.path.slice(0, 60)}`);
    }
    if (scanners.test(asked.agent)) {
      sign('scanner', limit, words.scanner);
    }
    if (!usual.includes(asked.method)) {
      sign('method', limit / 2, words.method);
    }
    if (cause === 'entry') {
      this.#refused.push(at);
      if (this.#refused.filter((each) => at - each < windowMs).length >= 20) {
        sign('entry', limit, words.entry);
      }
      this.#refused.splice(0, Math.max(0, this.#refused.length - 20));
    }
    if (cause === 'not-found') {
      this.#missing.set(asked.path, at);
      const recent = [...this.#missing].filter(([, each]) => at - each < windowMs);
      if (recent.length >= 30) {
        sign('missing', limit / 2, words.missing);
      }
      this.#missing.clear();
      recent.slice(-30).forEach(([path, each]) => this.#missing.set(path, each));
    }
  }

  judge(now: number): { score: number; reasons: string[] } {
    this.#signs.forEach(({ at }, key) => {
      if (now - at >= windowMs) {
        this.#signs.delete(key);
      }
    });
    const signs = [...this.#signs.values()];
    return {
      score: signs.reduce((sum, { score }) => sum + score, 0),
      reasons: signs.sort((one, other) => other.score - one.score)
        .slice(0, 6).map((sign) => sign.words),
    };
  }
}
