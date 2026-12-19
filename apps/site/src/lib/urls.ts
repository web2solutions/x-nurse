/** Customer app origin; the site links there for sign-in and sign-up. */
export const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://127.0.0.1:5176';

/** API origin the browser calls for public counts and the session probe. */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:8788';
