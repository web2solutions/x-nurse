/** Demo sign-in fill (006/FR-023). Official production builds drop this branch. */
export function devLogin(kind: 'customer' | 'operator'): { email: string; password: string } | null {
  if (import.meta.env.PROD || (!import.meta.env.DEV && import.meta.env.VITE_PREVIEW_LOGIN !== '1')) {
    return null;
  }
  return {
    email: kind === 'customer' ? 'cliente@x-nurse.test' : 'admin@x-nurse.test',
    password: 'x-nurse-local-seed',
  };
}
