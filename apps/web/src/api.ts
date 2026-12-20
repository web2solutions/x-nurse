import { ApiClient } from '@x-nurse/contracts';

/** The browser calls the API origin so the session cookie lives on that host (decision 0030). */
const apiOrigin = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8788';

export const api = new ApiClient(apiOrigin, (input, init) => fetch(input, init));
