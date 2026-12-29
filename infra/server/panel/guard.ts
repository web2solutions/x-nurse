import { isIP } from 'node:net';
import GuardState from './guard-state.ts';

const table = 'xnurse_guard';
export const guardFile = '/usr/local/lib/xnurse/guard.nft';
/** Each time that an attacker returns it stays outside for longer (040/FR-011). */
export const closedHours: readonly number[] = [1, 24, 168];

export type Closed = {
  network: string;
  until: number | null;
  /** The rule of this panel, or the name of the rule of fail2ban. */
  by: string;
};

type Run = (command: readonly string[]) => Promise<{ code: number; text: string }>;

/** An address or a /64, and nothing else: it goes into a rule of the firewall. */
export const isNetwork = (value: unknown): value is string => {
  if (typeof value !== 'string') {
    return false;
  }
  const [address = '', size, more] = value.split('/');
  return more === undefined && ((size === undefined && isIP(address) === 4)
    || (size === '64' && isIP(address) === 6));
};

/** Reopening an existing address never turns it into a wider firewall range. */
export const isOpenTarget = (value: unknown): value is string => isNetwork(value)
  || (typeof value === 'string' && isIP(value) === 6);

/** `fail2ban-client banned`: a list of one rule and its addresses, in the form of Python. */
export function readBanned(text: string): Closed[] {
  return [...text.matchAll(/'([\w-]+)':\s*\[([^\]]*)\]/gu)].flatMap(([, by, list]) => (
    [...list!.matchAll(/'([\da-f.:/]+)'/giu)].map(([, network]) => (
      { network: network!, until: null, by: by! }))));
}

/**
 * The firewall of the server (035/FR-003) has one more table, with the addresses that the rules of
 * `origins.ts` close. nftables opens each again by itself when its time ends.
 */
export default class Guard {
  readonly #run: Run;

  constructor(run: Run) {
    this.#run = run;
  }

  /** Makes the table when it is not there, and closes again who was closed. */
  async prepare(closed: readonly Closed[], now: number): Promise<boolean> {
    const found = await this.#run(['/usr/sbin/nft', 'list', 'table', 'inet', table]);
    if (found.code === 0) {
      return true;
    }
    const made = await this.#run(['/usr/sbin/nft', '-f', guardFile]);
    await closed.reduce(async (former, { network, until }) => {
      await former;
      if (until !== null && until > now) {
        await this.close(network, (until - now) / 1000);
      }
    }, Promise.resolve());
    return made.code === 0;
  }

  /** Whether the rules of the server are in use. The unit of nftables only loads them once. */
  async standing(): Promise<boolean> {
    const { code } = await this.#run(['/usr/sbin/nft', 'list', 'chain', 'inet', 'xnurse', 'input']);
    return code === 0;
  }

  async close(network: string, seconds: number): Promise<boolean> {
    if (!isNetwork(network)) {
      return false;
    }
    await this.#element('delete', network);
    return this.#element('add', network, ` timeout ${Math.max(1, Math.round(seconds))}s`);
  }

  async open(network: string): Promise<boolean> {
    if (!isOpenTarget(network)) return false;
    try {
      const before = await this.#state(network);
      const previousBans = await this.#bans();
      const previousKernel = await this.#fail2banKernel();
      if (before === null || previousBans === null || previousKernel === null) return false;
      const sources = [before, previousBans, previousKernel];
      if (sources.some((source) => source.differentOverlap(network))) {
        return false;
      }
      // A host inside an existing /64 is not permission to delete that /64.
      if (before.exact(network)) await this.#element('delete', network);
      if (previousBans.exact(network)) await this.#run(['/usr/bin/fail2ban-client', 'unban', network]);
      const after = await this.#state(network);
      const rules = await this.#bans();
      const kernel = await this.#fail2banKernel();
      return after !== null && rules !== null && kernel !== null
        && [after, rules, kernel].every((source) => !source.overlaps(network));
    } catch {
      return false;
    }
  }

  async #fail2banKernel(): Promise<GuardState | null> {
    const result = await this.#run(['/usr/sbin/nft', '-j', 'list', 'ruleset']);
    return result.code === 0 ? GuardState.fail2banKernel(result.text) : null;
  }

  async #bans(): Promise<GuardState | null> {
    const banned = await this.#run(['/usr/bin/fail2ban-client', 'banned']);
    return banned.code === 0 ? GuardState.fail2ban(banned.text) : null;
  }

  async #state(network: string): Promise<GuardState | null> {
    const set = network.includes(':') ? 'closed6' : 'closed4';
    const result = await this.#run(['/usr/sbin/nft', '-j', 'list', 'set', 'inet', table, set]);
    return result.code === 0 ? GuardState.nft(result.text, set) : null;
  }

  async banned(): Promise<Closed[]> {
    const { code, text } = await this.#run(['/usr/bin/fail2ban-client', 'banned']);
    const tickets = code === 0 ? GuardState.fail2ban(text) : null;
    if (tickets === null) {
      throw new Error('A leitura dos bloqueios do fail2ban não está disponível.');
    }
    const kernel = await this.#fail2banKernel();
    if (kernel === null) throw new Error('As regras do fail2ban no kernel estão sem leitura válida.');
    if (!tickets.sameCoverage(kernel)) {
      throw new Error('As regras do fail2ban no kernel divergem dos registros. A leitura completa não foi confirmada.');
    }
    // The shared parser above validated every jail, list and address before this mapping.
    const jails = JSON.parse(text.replaceAll("'", '"')) as Record<string, string[]>[];
    return jails.flatMap((jail) => Object.entries(jail)
      .flatMap(([by, networks]) => networks.map((network) => ({ network, until: null, by }))));
  }

  async #element(what: 'add' | 'delete', network: string, more = ''): Promise<boolean> {
    const set = network.includes(':') ? 'closed6' : 'closed4';
    const { code } = await this.#run([
      '/usr/sbin/nft', what, 'element', 'inet', table, set, `{ ${network}${more} }`,
    ]);
    return code === 0;
  }
}
