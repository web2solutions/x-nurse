import type { ReactNode } from 'react';
import { ListFilter, X } from 'lucide-react';
import { Button } from '../../kit.ts';
import { paramsOf, useHash } from '../../shell/route.ts';

/** One filter that is on: its name, its value in words, and the way to take it off. */
export type Applied = { name: string; value: string; onClear: () => void };

/** The filter of a search, when it has words. */
export const searched = (text: string, onClear: () => void): Applied[] => (
  text.trim() === '' ? [] : [{ name: 'Busca', value: `“${text.trim()}”`, onClear }]);

/**
 * 040/FR-033: every filter that is on, in words, each with its own way out, and one that takes off all of them. Every
 * list of the panel shows this same line, and only while a filter is on.
 */
export function AppliedFilters({ applied, onClear, note }: {
  applied: readonly Applied[];
  /** Takes off all at once. Without it, one after the other. */
  onClear?: () => void;
  note?: ReactNode;
}) {
  if (applied.length === 0) return null;
  return (
    <div role="group" aria-label="Filtros aplicados" className="flex shrink-0 flex-wrap items-center gap-1.5 border-t bg-primary/8 px-4 py-1.5 text-xs">
      <span className="flex items-center gap-1.5 text-muted-foreground"><ListFilter aria-hidden="true" className="size-3.5" />Filtrado por</span>
      {applied.map(({ name, value, onClear: clear }) => (
        <Button key={`${name}${value}`} variant="secondary" size="xs" className="max-w-72 ring-1 ring-ring/40" aria-label={`Tirar o filtro ${name}: ${value}`} title={`Tirar o filtro ${name}: ${value}`} onClick={clear}>
          <span className="truncate"><span className="text-muted-foreground">{name}: </span>{value}</span><X aria-hidden="true" />
        </Button>
      ))}
      <Button variant="ghost" size="xs" onClick={onClear ?? (() => applied.forEach(({ onClear: clear }) => clear()))}>Limpar tudo</Button>
      {note ? <span aria-live="polite" className="ml-auto text-muted-foreground tabular-nums">{note}</span> : null}
    </div>
  );
}

const replace = (change: (params: URLSearchParams) => void) => {
  const screen = window.location.hash.split('?')[0] || '#geral';
  const params = paramsOf(window.location.hash);
  change(params);
  window.history.replaceState(null, '', params.size === 0 ? screen : `${screen}?${params}`);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};
/** The choices of a table, in the address: they are there after a window closes, or the page loads again. */
export function useFacets(): [Readonly<Record<string, string[]>>, (key: string, values: readonly string[]) => void] {
  const picked: Record<string, string[]> = {};
  paramsOf(useHash()).getAll('filtro').forEach((each) => {
    const [, key, value] = /^([\w-]+):(.*)$/su.exec(each) ?? [];
    if (key !== undefined && value !== undefined) picked[key] = [...(picked[key] ?? []), value];
  });
  return [picked, (key, values) => replace((params) => {
    const others = params.getAll('filtro').filter((each) => !each.startsWith(`${key}:`));
    params.delete('filtro');
    [...others, ...values.map((value) => `${key}:${value}`)].forEach((each) => params.append('filtro', each));
  })];
}
