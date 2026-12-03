import '@ionic/core/css/core.css';
import { defineCustomElements } from '@ionic/core/loader';
import { mount } from './shell';

type Host = {
  document?: {
    getElementById(id: string): { innerHTML: string } | null;
  };
  location?: {
    pathname: string;
  };
};

function host(): Host {
  return globalThis as Host;
}

export const appRootId = 'app';

export function boot(): void {
  const root = host().document?.getElementById(appRootId);
  if (!root) {
    return;
  }
  defineCustomElements().then(() => undefined, () => undefined);
  mount(root, host().location?.pathname ?? '/sign-in');
}

boot();
