import { ApiClient } from '@x-nurse/contracts';

/** The backoffice reaches the API only through the typed client; Vite proxies /v1 to it. */
export const api = new ApiClient('', (input, init) => fetch(input, init));
