import '@ionic/core/css/core.css';
import { defineCustomElements } from '@ionic/core/loader';
import { mount } from './shell';

type ClickTarget = {
  closest?(selector: string): { getAttribute(name: string): string | null } | null;
};

type ClickRoot = {
  innerHTML: string;
  addEventListener?(
    type: 'click',
    listener: (event: { target: ClickTarget | null }) => void,
  ): void;
};

type Host = {
  document?: {
    getElementById(id: string): ClickRoot | null;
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
  const session = mount(root, host().location?.pathname ?? '/sign-in');
  root.addEventListener?.('click', (event) => {
    const act = event.target?.closest?.('[data-act]')?.getAttribute('data-act');
    if (!act) {
      return;
    }
    session.act(act).then((markup) => {
      const view = root;
      view.innerHTML = markup;
    }, () => undefined);
  });
}

boot();
