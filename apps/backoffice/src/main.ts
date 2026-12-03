import { renderBackoffice } from './shell';

type Host = {
  document?: {
    getElementById(id: string): { innerHTML: string } | null;
  };
};

export const appRootId = 'app';

export function boot(): void {
  const root = (globalThis as Host).document?.getElementById(appRootId);
  if (!root) {
    return;
  }
  root.innerHTML = renderBackoffice();
}

boot();
