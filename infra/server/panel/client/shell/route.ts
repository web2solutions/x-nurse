import { useSyncExternalStore } from 'react';
import type { PanelScreen } from '../../evidence.ts';

/**
 * 040/FR-024: the address holds the screen, the tab, and the filters, so a page opens again as it
 * was.
 */
const listen = (listener: () => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};
export const useHash = (): string => useSyncExternalStore(listen, () => window.location.hash);
export const paramsOf = (hash: string): URLSearchParams => new URLSearchParams(hash.split('?')[1] ?? '');

export function hrefOf(
  screen: PanelScreen,
  params: Readonly<Record<string, string | number | null | undefined>> = {},
): string {
  const found = new URLSearchParams(Object.entries(params).flatMap(([name, value]) => (
    value === null || value === undefined || value === '' ? [] : [[name, String(value)]])));
  return found.size === 0 ? `#${screen}` : `#${screen}?${found}`;
}

/** Whether a link leads to the place that is already open. */
export function isHere(href: string, hash: string): boolean {
  const [[one, own], [other, now]] = [href.split('?'), hash.split('?')] as [string[], string[]];
  const text = (query: string | undefined) => [...new URLSearchParams(query)].map(String).sort().join('&');
  return one === (other || '#geral') && text(own) === text(now);
}

/** One value of the address. An empty one leaves it. A filter makes no new entry in the history. */
export function usePart(name: string, first = ''): [string, (value: string) => void] {
  const hash = useHash();
  return [
    paramsOf(hash).get(name) ?? first,
    (value) => {
      const screen = window.location.hash.split('?')[0] || '#geral';
      const params = paramsOf(window.location.hash);
      if (value === first || value === '') params.delete(name);
      else params.set(name, value);
      window.history.replaceState(null, '', params.size === 0 ? screen : `${screen}?${params}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    },
  ];
}

export type Tab<Key extends string> = { key: Key; name: string; count?: number | undefined; tone?: 'warn' | 'bad' | undefined };

/** The tab of the screen. A name that does not exist opens the first one. */
export function useTab<Key extends string>(keys: readonly Key[]): Key {
  const asked = paramsOf(useHash()).get('aba');
  return keys.find((key) => key === asked) ?? keys[0]!;
}
