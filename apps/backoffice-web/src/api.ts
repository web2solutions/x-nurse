import { ApiClient } from '@x-nurse/contracts';

type ActivityListener = () => void;
const listeners = new Set<ActivityListener>();

/**
 * Registers a callback fired by every accepted (2xx) API answer. The server slides the
 * operator session's 30-minute window forward on every authenticated call (003/FR-002), so this
 * is how the session countdown learns about activity that is not the periodic adminMe check.
 */
export function onApiActivity(listener: ActivityListener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The backoffice reaches the API only through the typed client; Vite proxies /v1 to it. */
export const api = new ApiClient('', async (input, init) => {
  const answer = await fetch(input, init);
  if (answer.ok) {
    listeners.forEach((listener) => {
      listener();
    });
  }
  return answer;
});
