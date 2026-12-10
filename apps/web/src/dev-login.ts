/** Local sign-in fill (006/FR-023). Production builds drop this branch. */
export function devLogin(kind: 'customer' | 'operator'): { email: string; password: string } | null {
  if (!import.meta.env.DEV) {
    return null;
  }
  return {
    email: kind === 'customer' ? 'cliente@x-nurse.test' : 'admin@x-nurse.test',
    password: 'x-nurse-local-seed',
  };
}
