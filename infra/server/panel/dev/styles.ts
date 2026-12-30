/**
 * Loads the styles that serve.ts compiles, and loads them again when they change, without a new
 * page.
 */
let current: HTMLLinkElement | null = null;
const load = () => {
  const next = document.createElement('link');
  next.rel = 'stylesheet';
  next.href = `/painel.css?${Date.now()}`;
  const former = current;
  next.addEventListener('load', () => former?.remove());
  document.head.append(next);
  current = next;
};
load();
new EventSource('/estilos').addEventListener('message', load);

export {};
