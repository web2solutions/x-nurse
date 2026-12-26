import { ApiClient } from '@x-nurse/contracts';
import PublicAddress from './public-address';

/** Browser origin of the API; credentialed calls send the session cookie (decision 0030). */
export const BROWSER_API_URL = PublicAddress.required(
  'NEXT_PUBLIC_API_URL',
  process.env.NEXT_PUBLIC_API_URL,
  'http://127.0.0.1:8788',
);

export const browserApi = new ApiClient(BROWSER_API_URL, (input, init) => fetch(input, init));
