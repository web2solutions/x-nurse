import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CrudGrid, type Column } from '@x-nurse/ui';

/** Count strip of a desk. Each count opens the filtered list. */
export function DeskCounts({ items }: { items: readonly { href: string; label: string }[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2" data-testid="desk-counts">
      {items.map((item) => (
        <Link
          key={item.href}
          to={item.href}
          className="rounded-lg border border-border bg-card px-3 py-2 text-sm"
        >
          {item.label}
        </Link>
      ))}
    </div>
  );
}

/** The same rich grid on a catalog desk and on a dashboard list. */
export function DeskGrid<Row>({
  caption, columns, rows, rowKey, detail, empty, pageSize = 25, testId,
}: {
  caption: string;
  columns: Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  detail: (row: Row) => ReactNode;
  empty: string;
  pageSize?: number;
  testId?: string;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <CrudGrid
      caption={caption}
      columns={columns}
      rows={rows}
      rowKey={rowKey}
      expandedKey={expanded}
      onExpandedChange={setExpanded}
      detail={detail}
      empty={{ title: empty }}
      pageSize={pageSize}
      {...(testId ? { testId } : {})}
    />
  );
}
