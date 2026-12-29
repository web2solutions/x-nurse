import { ApiClient } from '@x-nurse/contracts';
import FailureCodes from './failure-codes';

/** The browser calls the API origin so the session cookie lives on that host (decision 0030). */
const apiOrigin = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8788';

/** The codes of the failures, for the notice of every screen (038/AC-015.1). */
export const failureCodes = new FailureCodes();

export const api = new ApiClient(
  apiOrigin,
  failureCodes.watch((input, init) => fetch(input, init)),
);
