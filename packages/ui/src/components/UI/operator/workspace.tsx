'use client';

import { useUiSay } from '../../../ui-locale';

import {
  type FormEvent, type ReactNode, useId, useMemo, useState,
} from 'react';
import {
  ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ShieldOff, X,
} from 'lucide-react';
import { cn } from '../../../cn';
import InterfaceCopy, { type InterfaceLocale } from '../../../interface-copy';
import TableView, { type TableSort } from '../../../table-view';
import { Badge, Button, Input } from '../../primitives';
import { Dialog } from '../dialog';
import useFocusTrap from '../use-focus-trap';

function locale() {
  return InterfaceCopy.locale(typeof document === 'undefined' ? 'pt' : document.documentElement.lang);
}

/** One row of filters that wraps on narrow screens; Enter in any field applies them. */
export function FilterBar({
  children, onApply, label,
}: {
  children: ReactNode;
  onApply?: () => void;
  label: string;
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onApply?.();
  };
  return (
    <form
      role="search"
      aria-label={label}
      onSubmit={submit}
      className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border border-border bg-card/60 p-3"
    >
      {children}
    </form>
  );
}

/** A labelled control inside the filter bar. */
export function FilterField({
  label, children, grow,
}: {
  label: string;
  children: (id: string) => ReactNode;
  grow?: boolean;
}) {
  const say = useUiSay();
  const id = useId();
  return (
    <div className={cn('flex min-w-36 flex-col gap-1', grow && 'min-w-56 flex-1')}>
      <label htmlFor={id} className="text-xs font-medium text-muted">{label}</label>
      {children(id)}
    </div>
  );
}

export type Column<Row> = {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  /** Present when the column can be sorted on the client. */
  sortValue?: (row: Row) => string | number | boolean | Date | null | undefined;
  align?: 'start' | 'end';
  className?: string;
  /** Hidden below this width to keep the table readable on narrow screens. */
  hideBelow?: 'md' | 'lg' | 'xl';
};

const hidden = { md: "hidden md:table-cell", lg: 'hidden lg:table-cell', xl: "hidden xl:table-cell" };

/**
 * Dense table of decision 0020: sticky header, client sort and paging (or the caller's server
 * paging), a designed empty state, and a selectable row that opens the detail drawer. The table
 * scrolls inside its own frame, so the page never scrolls sideways.
 */
export function DataTable<Row>({
  caption, columns, rows, rowKey, onRowSelect, selectedKey, empty, pageSize = 25,
  serverPage, footer, testId, rowTestId,
}: {
  caption: string;
  columns: Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  onRowSelect?: (row: Row) => void;
  selectedKey?: string | null;
  empty: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode };
  pageSize?: number;
  /** When the server pages, the table shows its rows as they are and the caller's pager. */
  serverPage?: ReactNode;
  footer?: ReactNode;
  testId?: string;
  rowTestId?: (row: Row) => string;
}) {
  const copy = locale();
  const [sort, setSort] = useState<TableSort | null>(null);
  const [page, setPage] = useState(1);
  const view = useMemo(() => new TableView(rows, (row, key) => (
    columns.find((column) => column.key === key)?.sortValue?.(row)
  )), [rows, columns]);
  const shown = serverPage
    ? {
      rows: [...rows], page: 1, pages: 1, total: rows.length, first: rows.length ? 1 : 0, last: rows.length,
    }
    : view.page(sort, page, pageSize);
  const toggle = (key: string) => {
    setSort((current) => TableView.nextSort(current, key));
    setPage(1);
  };
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card" data-testid={testId}>
      <div
        role="region"
        aria-label={caption}
        tabIndex={0}
        className="max-h-[calc(100dvh-15rem)] min-h-40 overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary [-webkit-overflow-scrolling:touch]"
      >
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-10 bg-elevated/95 text-left text-[11px] uppercase tracking-wider text-subtle backdrop-blur">
            <tr>
              {columns.map((column) => {
                const active = sort?.key === column.key ? sort.direction : undefined;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    {...(active ? { 'aria-sort': active } : {})}
                    className={cn(
                      'h-10 whitespace-nowrap px-3 font-medium',
                      column.align === 'end' && 'text-right',
                      column.hideBelow && hidden[column.hideBelow],
                      column.className,
                    )}
                  >
                    {column.sortValue && !serverPage ? (
                      <button
                        type="button"
                        onClick={() => toggle(column.key)}
                        className="inline-flex items-center gap-1 rounded uppercase tracking-wider hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus"
                        title={`${InterfaceCopy.text(copy, 'sortBy')} ${column.header}`}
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
                <td colSpan={columns.length} className="px-6 py-12">
                  <div className="flex flex-col items-center text-center" data-testid={testId ? `${testId}-empty` : undefined}>
                    {empty.icon ? <span className="mb-3 rounded-full bg-elevated p-3 text-muted [&_svg]:size-5">{empty.icon}</span> : null}
                    <p className="font-medium text-foreground">{empty.title}</p>
                    {empty.description ? <p className="mt-1 max-w-sm text-sm text-muted">{empty.description}</p> : null}
                    {empty.action ? <div className="mt-4">{empty.action}</div> : null}
                  </div>
                </td>
              </tr>
            ) : shown.rows.map((row) => {
              const key = rowKey(row);
              const selected = selectedKey === key;
              return (
                <tr
                  key={key}
                  {...(rowTestId ? { 'data-testid': rowTestId(row) } : {})}
                  {...(selected ? { 'aria-selected': true } : {})}
                  className={cn(
                    'transition-colors hover:bg-primary/[0.06]',
                    selected && 'bg-primary/10',
                    onRowSelect && 'cursor-pointer',
                  )}
                  onClick={onRowSelect ? (event) => {
                    // Links and buttons in a row keep their own action.
                    if ((event.target as HTMLElement).closest('a, button, input, select, label')) {
                      return;
                    }
                    onRowSelect(row);
                  } : undefined}
                >
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={cn(
                        'h-11 px-3 py-2 align-middle',
                        column.align === 'end' && 'text-right',
                        column.hideBelow && hidden[column.hideBelow],
                        column.className,
                      )}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-3 py-2 text-xs text-muted">
        {serverPage ?? (
          <>
            <span data-testid={testId ? `${testId}-range` : undefined}>
              {shown.total === 0 ? '0' : `${shown.first}–${shown.last}`} {InterfaceCopy.text(copy, 'rowsShown')} {shown.total}
            </span>
            {shown.pages > 1 ? (
              <Pager
                page={shown.page}
                pages={shown.pages}
                onPage={setPage}
              />
            ) : null}
          </>
        )}
        {footer}
      </div>
    </div>
  );
}

/** Previous and next with the page position; disabled at the ends. */
export function Pager({
  page, pages, onPage, busy,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  busy?: boolean;
}) {
  const copy = locale();
  return (
    <div className="flex items-center gap-2">
      <span className="tabular-nums">
        {InterfaceCopy.text(copy, 'page')} {page} {InterfaceCopy.text(copy, 'of')} {pages}
      </span>
      <Button variant="outline" size="sm" disabled={busy || page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronLeft aria-hidden />
        {InterfaceCopy.text(copy, 'previous')}
      </Button>
      <Button variant="outline" size="sm" disabled={busy || page >= pages} onClick={() => onPage(page + 1)}>
        {InterfaceCopy.text(copy, 'next')}
        <ChevronRight aria-hidden />
      </Button>
    </div>
  );
}

/**
 * Side panel with one record's facts and actions; the list stays in place behind it. Escape and
 * the close button return focus to the row that opened it.
 */
export function DetailDrawer({
  open, onClose, title, subtitle, children, actions, testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  testId?: string;
}) {
  const titleId = useId();
  const panelRef = useFocusTrap<HTMLElement>(open, onClose);
  if (!open) {
    return null;
  }
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50 backdrop-blur-[1px]">
      <button type="button" aria-hidden tabIndex={-1} className="flex-1 cursor-default" onClick={onClose} />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid={testId}
        className="flex h-full w-full max-w-md flex-col border-l border-border bg-surface shadow-2xl outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="truncate text-base font-semibold">{title}</h2>
            {subtitle ? <div className="mt-0.5 text-xs text-muted">{subtitle}</div> : null}
          </div>
          <Button variant="ghost" size="icon" aria-label={InterfaceCopy.text(locale(), 'close')} onClick={onClose}><X /></Button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {actions ? <div className="flex flex-wrap gap-2 border-t border-border px-5 py-3">{actions}</div> : null}
      </aside>
    </div>
  );
}

/** Label and value pairs inside a drawer or panel. */
export function Facts({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-2.5 text-sm">
      {items.map((item) => (
        <div key={item.label} className="contents">
          <dt className="text-muted">{item.label}</dt>
          <dd className="min-w-0 break-words">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A titled block of a workspace page. */
export function Panel({
  title, description, actions, children, className, testId,
}: {
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section className={cn('rounded-xl border border-border bg-card', className)} data-testid={testId}>
      {title ? (
        <div className="flex flex-wrap items-start justify-between gap-2 px-5 pb-3 pt-4">
          <div>
            <h2 className="text-sm font-semibold">{title}</h2>
            {description ? <p className="mt-0.5 text-xs text-muted">{description}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      <div className={title ? 'px-5 pb-5' : 'p-5'}>{children}</div>
    </section>
  );
}

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const toneVariant = {
  neutral: 'secondary', info: 'info', success: 'success', warning: 'warning', danger: 'danger',
} as const;

/** One color per state family; the text always names the state, so color is never alone. */
export function StatusBadge({ tone, children, testId }: { tone: StatusTone; children: ReactNode; testId?: string }) {
  return <Badge variant={toneVariant[tone]} data-testid={testId}>{children}</Badge>;
}

/** Confirmation before a data change (003/FR-022). */
export function ConfirmDialog({
  open, title, description, confirmLabel, onConfirm, onCancel, busy, destructive, lang, children,
}: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  destructive?: boolean;
  /** The language of this dialog, when it is not the one of the page. */
  lang?: InterfaceLocale;
  children?: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      {...(lang ? { lang } : {})}
      {...(description ? { description } : {})}
      footer={(
        <>
          <Button variant="ghost" onClick={onCancel}>{InterfaceCopy.text(lang ?? locale(), 'cancel')}</Button>
          <Button variant={destructive ? 'destructive' : 'default'} disabled={busy} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      )}
    >
      {children ?? null}
    </Dialog>
  );
}

/**
 * Destructive confirmation of 003/FR-022: the button stays disabled until the operator types the
 * target's exact name or e-mail. Reopening a completed action requires a fresh confirmation.
 */
export function TypeToConfirmDialog({
  open, title, description, target, confirmLabel, onConfirm, onCancel, busy, children,
}: {
  open: boolean;
  title: string;
  description?: string;
  target: string;
  confirmLabel: string;
  onConfirm: (typed: string) => void;
  onCancel: () => void;
  busy?: boolean;
  children?: ReactNode;
}) {
  const id = useId();
  const [typed, setTyped] = useState('');
  const matches = typed.length > 0 && typed === target;
  const confirm = () => {
    setTyped('');
    onConfirm(typed);
  };
  const close = () => {
    setTyped('');
    onCancel();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      {...(description ? { description } : {})}
      footer={(
        <>
          <Button variant="ghost" onClick={close}>{InterfaceCopy.text(locale(), 'cancel')}</Button>
          <Button variant="destructive" disabled={!matches || busy} onClick={confirm}>{confirmLabel}</Button>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        {children}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="text-sm font-medium">
            {InterfaceCopy.text(locale(), 'typeToConfirm')}: <span className="font-mono text-warning">{target}</span>
          </label>
          <Input id={id} value={typed} autoComplete="off" spellCheck={false} onChange={(event) => setTyped(event.target.value)} />
        </div>
      </div>
    </Dialog>
  );
}

/** Shown on a route outside the operator's roles; the API refuses the call as well. */
export function DeniedPanel({ action }: { action?: ReactNode }) {
  const copy = locale();
  return (
    <div className="mx-auto mt-16 flex max-w-md flex-col items-center text-center" data-testid="area-denied">
      <span className="mb-4 rounded-full bg-warning/10 p-3 text-warning"><ShieldOff className="size-6" aria-hidden /></span>
      <h1 className="text-lg font-semibold">{InterfaceCopy.text(copy, 'deniedTitle')}</h1>
      <p className="mt-2 text-sm text-muted">{InterfaceCopy.text(copy, 'deniedBody')}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
