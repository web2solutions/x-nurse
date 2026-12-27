import type { Route } from './router';

export type Address = {
  readonly host: string;
  readonly port: number;
  /** Whether other instances of this server listen on the same port (035/FR-016). */
  readonly shared?: boolean;
};

/**
 * The web server port. It receives routes and orchestrates connections; it knows no controller,
 * use case, or store. Each web framework has one adapter.
 */
export default abstract class Server {
  /** Adds routes. Call it before `start`. */
  abstract register(routes: readonly Route[]): this;

  /** Resolves with the address in use once connections are accepted. */
  abstract start(address: Address): Promise<Address>;

  /** Refuses new connections and resolves when the open requests are answered. */
  abstract stop(): Promise<void>;
}
