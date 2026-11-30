import { screenFor } from './routes';

export type ScreenRoot = {
  innerHTML: string;
};

export function renderShell(path: string): string {
  const screen = screenFor(path);
  return `<ion-app><ion-router-outlet data-screen="${screen}"></ion-router-outlet></ion-app>`;
}

export function mount(root: ScreenRoot, path: string): void {
  const view = root;
  view.innerHTML = renderShell(path);
}
