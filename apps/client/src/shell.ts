import { openHousehold, type Household } from './household';

export type ScreenRoot = {
  innerHTML: string;
};

export function renderShell(path: string): string {
  return openHousehold(path).html();
}

export function mount(root: ScreenRoot, path: string): Household {
  const session = openHousehold(path);
  const view = root;
  view.innerHTML = session.html();
  return session;
}
