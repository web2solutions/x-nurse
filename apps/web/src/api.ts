import { ApiClient } from '@x-nurse/contracts';

/** Same-origin client: Vite (dev) and the host (production) route /v1 to the API. */
export const api = new ApiClient('', (input, init) => fetch(input, init));
