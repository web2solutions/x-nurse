import PublicAddress from './public-address';

/** Customer app address; the site links there for sign-in and sign-up. */
export const APP_URL = PublicAddress.required(
  'NEXT_PUBLIC_APP_URL',
  process.env.NEXT_PUBLIC_APP_URL,
  'http://127.0.0.1:5176',
);
