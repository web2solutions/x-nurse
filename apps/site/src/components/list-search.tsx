'use client';

import { Search } from 'lucide-react';
import { openPage } from '../lib/address';

/** The search field of a list. Its text joins the rest of the selection in the address. */
export function ListSearch({
  id, label, placeholder, query, hrefOf,
}: {
  id: string; label: string; placeholder: string; query: string;
  hrefOf: (text: string) => string;
}) {
  return (
    <form
      role="search"
      className="relative"
      onSubmit={(event) => {
        event.preventDefault();
        openPage(hrefOf(String(new FormData(event.currentTarget).get('q') ?? '').trim()));
      }}
    >
      <label htmlFor={id} className="sr-only">{label}</label>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <input key={query} id={id} name="q" defaultValue={query} placeholder={placeholder} className="h-10 w-full rounded-lg border border-input bg-surface pl-9 pr-3 text-sm placeholder:text-muted" />
    </form>
  );
}
