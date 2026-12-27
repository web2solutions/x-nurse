import { isIP } from 'node:net';

/**
 * The address that per-address limits and logs use (002/AC-021.2, ASVS 14.5.4). Only the header the
 * host is declared to set counts. A repeated or forged value is not one IP address, so it falls
 * back to the socket.
 */
export default class ClientAddress {
  readonly #header: string | null;

  constructor(header: string | null) {
    this.#header = header;
  }

  of(headers: Record<string, string>, socketAddress: string | undefined): string | undefined {
    const value = this.#header === null ? '' : (headers[this.#header] ?? '').trim();
    return isIP(value) === 0 ? socketAddress : value;
  }
}
