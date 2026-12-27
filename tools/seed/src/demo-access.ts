/** The password of the demo accounts on a developer machine. The repository is public. */
export const localDemoPassword = 'x-nurse-local-seed';

const shortest = 20;

/**
 * The password the demo accounts get, or null when there must be none (006/FR-023, 035/FR-004).
 * Production gets demo data only when its settings name a password of their own: the local one is
 * published with the code.
 */
export function demoPassword(env: Record<string, string | undefined>): string | null {
  if (env.APP_ENV !== 'production' && env.NODE_ENV !== 'production') {
    return localDemoPassword;
  }
  const own = env.DEMO_PASSWORD ?? '';
  if (own === '') {
    return null;
  }
  if (own.length < shortest || own === localDemoPassword) {
    throw new Error(`seed: DEMO_PASSWORD needs ${shortest} characters and must not be the local one.`);
  }
  return own;
}
