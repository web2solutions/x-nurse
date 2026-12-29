import { BlockList, isIP } from 'node:net';

type Network = { address: string; prefix: number; type: 'ipv4' | 'ipv6' };

/** Validated, read-only enforcement evidence. Unknown output is never an empty firewall. */
export default class GuardState {
  readonly #networks: readonly Network[];

  private constructor(networks: readonly Network[]) {
    this.#networks = networks;
  }

  static #record(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  static #network(value: unknown): Network | null {
    if (typeof value !== 'string') return null;
    const [address = '', length, extra] = value.split('/');
    const family = isIP(address);
    if (family === 0 || extra !== undefined || (length !== undefined && !/^\d{1,3}$/u.test(length))) return null;
    const maximum = family === 4 ? 32 : 128;
    const prefix = length === undefined ? maximum : Number(length);
    return prefix <= maximum ? { address, prefix, type: family === 4 ? 'ipv4' : 'ipv6' } : null;
  }

  static #contains(network: Network, address: Network): boolean {
    if (network.type !== address.type) return false;
    const list = new BlockList();
    list.addSubnet(network.address, network.prefix, network.type);
    return list.check(address.address, address.type);
  }

  exact(value: string): boolean {
    const asked = GuardState.#network(value);
    return asked !== null && this.#networks.some((network) => network.prefix === asked.prefix
      && GuardState.#contains(network, asked) && GuardState.#contains(asked, network));
  }

  overlaps(value: string): boolean {
    const asked = GuardState.#network(value);
    return asked === null || this.#networks.some((network) => GuardState.#contains(network, asked)
      || GuardState.#contains(asked, network));
  }

  differentOverlap(value: string): boolean {
    const asked = GuardState.#network(value);
    return asked === null || this.#networks.some((network) => (
      GuardState.#contains(network, asked) || GuardState.#contains(asked, network)
    ) && !(network.prefix === asked.prefix && GuardState.#contains(network, asked)
      && GuardState.#contains(asked, network)));
  }

  static #identity(network: Network): string | null {
    try {
      let value = 0n;
      const maximum = network.type === 'ipv4' ? 32 : 128;
      if (network.type === 'ipv4') {
        value = network.address.split('.').reduce((sum, part) => sum * 256n + BigInt(part), 0n);
      } else {
        const address = new URL(`http://[${network.address}]/`).hostname.slice(1, -1);
        const [first = '', second] = address.split('::');
        const left = first.split(':').filter(Boolean);
        const right = second?.split(':').filter(Boolean) ?? [];
        const groups = second === undefined ? left
          : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];
        if (groups.length !== 8) return null;
        value = groups.reduce((sum, part) => sum * 65_536n + BigInt(`0x${part}`), 0n);
      }
      // Remove only host bits. Different prefix lengths remain different evidence.
      // eslint-disable-next-line no-bitwise
      return `${network.type}/${network.prefix}:${value >> BigInt(maximum - network.prefix)}`;
    } catch { return null; }
  }

  sameCoverage(other: GuardState): boolean {
    const own = this.#networks.map((network) => GuardState.#identity(network));
    const theirs = other.#networks.map((network) => GuardState.#identity(network));
    if (own.includes(null) || theirs.includes(null)) return false;
    const expected = new Set(own);
    const found = new Set(theirs);
    return expected.size === found.size && [...expected].every((key) => found.has(key));
  }

  static nft(
    text: string,
    name: string,
    owner = 'xnurse_guard',
    family: Network['type'] = name === 'closed4' ? 'ipv4' : 'ipv6',
  ): GuardState | null {
    try {
      const value: unknown = JSON.parse(text);
      if (!GuardState.#record(value) || !Array.isArray(value.nftables)) return null;
      const found = value.nftables.flatMap((entry: unknown) => {
        if (!GuardState.#record(entry) || !GuardState.#record(entry.set)) return [];
        const item = entry.set;
        return item.family === 'inet' && item.table === owner && item.name === name
          ? [item] : [];
      });
      const [set] = found;
      if (found.length !== 1 || !set || (set.elem !== undefined && !Array.isArray(set.elem))) {
        return null;
      }
      const networks: Network[] = [];
      const elements: unknown[] = set.elem ?? [];
      // eslint-disable-next-line no-restricted-syntax
      for (const element of elements) {
        let item = element;
        if (GuardState.#record(item) && GuardState.#record(item.elem)) item = item.elem.val;
        if (GuardState.#record(item) && GuardState.#record(item.prefix)) {
          const { addr, len } = item.prefix;
          if (typeof addr !== 'string' || !Number.isInteger(len)) return null;
          item = `${addr}/${String(len)}`;
        }
        const network = GuardState.#network(item);
        if (!network || network.type !== family) return null;
        networks.push(network);
      }
      return new GuardState(networks);
    } catch {
      return null;
    }
  }

  /** The installed fail2ban action uses nftables' f2b-table, including orphaned kernel entries. */
  static fail2banKernel(text: string): GuardState | null {
    try {
      const value: unknown = JSON.parse(text);
      if (!GuardState.#record(value) || !Array.isArray(value.nftables)) return null;
      const networks: Network[] = [];
      const entries = value.nftables.flatMap((entry: unknown) => {
        if (!GuardState.#record(entry) || !GuardState.#record(entry.set)) return [];
        return entry.set.family === 'inet' && entry.set.table === 'f2b-table' ? [entry] : [];
      });
      // eslint-disable-next-line no-restricted-syntax
      for (const entry of entries) {
        const { set } = entry;
        if (!GuardState.#record(set)) return null;
        if (typeof set.name !== 'string'
          || !['ipv4_addr', 'ipv6_addr'].includes(String(set.type))) return null;
        const state = GuardState.nft(
          JSON.stringify({ nftables: [entry] }),
          set.name,
          'f2b-table',
          set.type === 'ipv4_addr' ? 'ipv4' : 'ipv6',
        );
        if (state === null) return null;
        networks.push(...state.#networks);
      }
      return new GuardState(networks);
    } catch {
      return null;
    }
  }

  static fail2ban(text: string): GuardState | null {
    try {
      const value: unknown = JSON.parse(text.replaceAll("'", '"'));
      if (!Array.isArray(value)) return null;
      const networks: Network[] = [];
      // eslint-disable-next-line no-restricted-syntax
      for (const entry of value) {
        if (!GuardState.#record(entry)) return null;
        // eslint-disable-next-line no-restricted-syntax
        for (const [jail, addresses] of Object.entries(entry)) {
          if (!/^[\w-]+$/u.test(jail) || !Array.isArray(addresses)) return null;
          // eslint-disable-next-line no-restricted-syntax
          for (const address of addresses) {
            const network = GuardState.#network(address);
            if (!network) return null;
            networks.push(network);
          }
        }
      }
      return new GuardState(networks);
    } catch {
      return null;
    }
  }
}
