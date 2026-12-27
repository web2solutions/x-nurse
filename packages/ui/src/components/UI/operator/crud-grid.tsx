'use client';

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronRight } from 'lucide-react';
import TableView, { type TableSort } from '../../../table-view';
import { cn } from '../../../cn';
import type { Column } from './workspace';

const hidden = { md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell' };

/**
 * Backoffice CRUD grid (009/FR-019). Columns are the caller's specialized fields. Expanding a
 * row opens the caller's panel under that row, with the view and the edit of that record.
 */
export function CrudGrid<Row>({
  caption, columns, rows, rowKey, expandedKey, onExpandedChange, detail, empty, pageSize = 25,
  testId, rowTestId,
}: {
  caption: string;
  columns: Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  expandedKey: string | null;
  onExpandedChange: (key: string | null) => void;
  detail: (row: Row) => ReactNode;
  empty: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode };
  pageSize?: number;
  testId?: string;
  rowTestId?: (row: Row) => string;
}) {
  const [sort, setSort] = useState<TableSort | null>(null);
  const [page, setPage] = useState(1);
  const view = useMemo(() => new TableView(rows, (row, key) => (
    columns.find((column) => column.key === key)?.sortValue?.(row)
  )), [rows, columns]);
  const shown = view.page(sort, page, pageSize);
  const toggleSort = (key: string) => {
    setSort((current) => TableView.nextSort(current, key));
    setPage(1);
  };
  const span = columns.length + 1;
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card" data-testid={testId}>
      <div
        role="region"
        aria-label={caption}
        tabIndex={0}
        className="max-h-[calc(100dvh-15rem)] min-h-40 overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      >
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-10 bg-elevated/95 text-left text-[11px] uppercase tracking-wider text-subtle backdrop-blur">
            <tr>
              <th scope="col" className="h-10 w-10 px-2"><span className="sr-only">Abrir</span></th>
              {columns.map((column) => {
                const active = sort?.key === column.key ? sort.direction : undefined;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    {...(active ? { 'aria-sort': active } : {})}
                    className={cn(
                      'h-10 whitespace-nowrap px-2 font-medium',
                      column.align === 'end' && 'text-right',
                      column.hideBelow && hidden[column.hideBelow],
                      column.className,
                    )}
                  >
                    {column.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(column.key)}
                        className="inline-flex items-center gap-1 rounded uppercase tracking-wider hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus"
                      >
                        {column.header}
                        {active === 'ascending' ? <ArrowUp className="size-3" aria-hidden /> : null}
                        {active === 'descending' ? <ArrowDown className="size-3" aria-hidden /> : null}
                        {active ? null : <ArrowUpDown className="size-3 opacity-40" aria-hidden />}
                      </button>
                    ) : column.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.rows.length === 0 ? (
              <tr>
                <td colSpan={span} className="px-6 py-12">
                  <div className="flex flex-col items-center text-center">
                    {empty.icon ? <span className="mb-3 rounded-full bg-elevated p-3 text-muted [&_svg]:size-5">{empty.icon}</span> : null}
                    <p className="font-medium text-foreground">{empty.title}</p>
                    {empty.description ? <p className="mt-1 max-w-sm text-sm text-muted">{empty.description}</p> : null}
                    {empty.action ? <div className="mt-4">{empty.action}</div> : null}
                  </div>
                </td>
              </tr>
            ) : shown.rows.map((row) => {
              const key = rowKey(row);
              const open = expandedKey === key;
              return (
                <Fragment key={key}>
                  <tr
                    {...(rowTestId ? { 'data-testid': rowTestId(row) } : {})}
                    className={cn('transition-colors hover:bg-primary/[0.06]', open && 'bg-primary/10')}
                  >
                    <td className="px-2">
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-label={open ? 'Fechar linha' : 'Abrir linha'}
                        className="rounded p-1 text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus"
                        onClick={() => onExpandedChange(open ? null : key)}
                      >
                        {open ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
                      </button>
                    </td>
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={cn(
                          'whitespace-nowrap px-2 py-2 align-middle',
                          column.align === 'end' && 'text-right',
                          column.hideBelow && hidden[column.hideBelow],
                          column.className,
                        )}
                      >
                        {column.cell(row)}
                      </td>
                    ))}
                  </tr>
                  {open ? (
                    <tr>
                      <td colSpan={span} className="bg-elevated/40 px-4 py-4">
                        {detail(row)}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {shown.pages > 1 ? (
        <div className="flex items-center justify-between border-t border-border px-3 py-2 text-xs text-muted">
          <span>{`${shown.first}–${shown.last} de ${shown.total}`}</span>
          <span className="flex gap-2">
            <button type="button" className="rounded border border-border px-2 py-1 disabled:opacity-40" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Anterior</button>
            <button type="button" className="rounded border border-border px-2 py-1 disabled:opacity-40" disabled={page >= shown.pages} onClick={() => setPage((current) => current + 1)}>Próxima</button>
          </span>
        </div>
      ) : null}
    </div>
  );
}
