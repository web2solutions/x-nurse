'use client';

import {
  useMemo, useSyncExternalStore,
} from 'react';
import ListSelection from './list-selection';

/**
 * The address of the page, read in the browser (039/FR-005). A page is one file for every visitor,
 * so what comes after `?` is known only here: the first paint shows the whole list, and the
 * selection of the address follows at once.
 */
const changed = 'x-address';

const subscribe = (listener: () => void) => {
  window.addEventListener('popstate', listener);
  window.addEventListener('hashchange', listener);
  window.addEventListener(changed, listener);
  return () => {
    window.removeEventListener('popstate', listener);
    window.removeEventListener('hashchange', listener);
    window.removeEventListener(changed, listener);
  };
};

/** The parameters of the address; the first value of a name that comes twice. */
export function useAddress(): Record<string, string> {
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => '');
  return useMemo(() => ListSelection.query(search), [search]);
}

/** The path in the browser. One file can answer several paths, such as a comparison. */
export function useAddressPath(generated: string): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname, () => generated);
}

/** What follows the path: the same page in the other language keeps it (032/FR-004). */
export function useAddressSuffix(): string {
  return useSyncExternalStore(subscribe, () => `${window.location.search}${window.location.hash}`, () => '');
}

/** The same page with another selection. Anything else is another file, for the browser to open. */
const isSelection = (target: URL): boolean => (
  target.origin === window.location.origin
  && target.pathname === window.location.pathname
  && target.hash === ''
);

/** Changes the selection of this page, or opens another page. */
export function openPage(href: string): void {
  const target = new URL(href, window.location.href);
  if (!isSelection(target)) {
    window.location.assign(target.href);
    return;
  }
  if (target.search !== window.location.search) {
    window.history.pushState(window.history.state, '', `${target.pathname}${target.search}`);
  }
  window.dispatchEvent(new Event(changed));
}

/** True when a click on `href` was answered here, without a new page. */
export function selects(href: string): boolean {
  if (!isSelection(new URL(href, window.location.href))) return false;
  openPage(href);
  return true;
}
