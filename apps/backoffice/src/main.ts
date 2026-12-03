import { openOffice } from './office';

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
};

export const appRootId = 'app';

export function boot(): void {
  const root = (globalThis as Host).document?.getElementById(appRootId);
  if (!root) {
    return;
  }
  const office = openOffice();
  root.innerHTML = office.html();
  root.addEventListener?.('click', (event) => {
    const act = event.target?.closest?.('[data-act]')?.getAttribute('data-act');
    if (!act) {
      return;
    }
    office.act(act).then((markup) => {
      const view = root;
      view.innerHTML = markup;
    }, () => undefined);
  });
}

boot();
