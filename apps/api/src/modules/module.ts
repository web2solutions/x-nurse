import type { Route } from '../router';

/**
 * One area of the backend (decision 0059). It builds its stores, use cases, and controllers from
 * `SharedServices`, and returns its routes. It does not know the web server.
 */
export default interface Module {
  routes(): Route[];
}
