import {
  useMemo, useState, type ReactNode,
} from 'react';
import {
  ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Download, ListFilter, Search, X,
} from 'lucide-react';
import { cn } from 'cn';
import {
  Button, Checkbox, Input, Popover, PopoverContent, PopoverTrigger, Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from '../../kit.ts';
import { useKept } from '../../parts.tsx';
import { usePart } from '../../shell/route.ts';
import { Nothing } from '../../shell/shells.tsx';
import { whole } from '../../words.ts';
import {
  AppliedFilters, searched, useFacets, type Applied,
} from './applied.tsx';

export type Column<Row> = {
  key: string;
  name: string;
  cell: (row: Row) => ReactNode;
  /** The value that orders the rows, and that goes to a file. */
  value?: (row: Row) => number | string | null;
  right?: boolean;
  /** The least window that shows it. */
  from?: 'sm' | 'md' | 'lg' | 'xl';
  /** Hidden until the owner asks for it. */
  off?: boolean;
  /** Long words go to a second line. */
  wrap?: boolean;
  className?: string;
  /** The button that opens the row is in this column. `false`: the column already has its own. */
  opens?: boolean;
};
export type Facet<Row> = { key: string; name: string; of: (row: Row) => string; words?: (value: string) => string };

const least = {
  sm: 'max-sm:hidden', md: 'max-md:hidden', lg: 'max-lg:hidden', xl: 'max-xl:hidden',
} as const;
const sizes = [25, 50, 100] as const;

/** The choices of one filter, each with how many rows it has. */
export function FacetMenu({
  name, options, chosen, onChange, single = false,
}: {
  name: string; options: readonly {
    value: string;
    name: ReactNode;
    count?: number | undefined
  }[]; chosen: readonly string[]; onChange: (chosen: string[]) => void;
  /** The server takes one choice, so another one replaces it. */
  single?: boolean;
}) {
  const [first] = options.filter(({ value }) => chosen.includes(value));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className={cn('max-w-64', chosen.length > 0 ? 'border-ring bg-primary/15' : 'border-dashed')}>
          <ListFilter aria-hidden="true" /><span className="truncate">{name}{chosen.length === 1 ? <>: <span className="font-semibold">{first?.name ?? chosen[0]}</span></> : null}</span>{chosen.length > 1 ? <span className="rounded bg-muted px-1 text-xs">{chosen.length}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-80 w-60 gap-0.5 overflow-auto p-1.5">
        {options.map(({ value, name: words, count }) => {
          const on = chosen.includes(value);
          return (
            <label key={value} className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] text-foreground hover:bg-accent">
              <Checkbox
                checked={on}
                className={single ? 'rounded-full' : undefined}
                onCheckedChange={() => {
                  if (on) onChange(chosen.filter((each) => each !== value));
                  else onChange(single ? [value] : [...chosen, value]);
                }}
              />
              <span className="min-w-0 flex-1 truncate">{words}</span>
              {count === undefined ? null : <span className="text-xs text-muted-foreground tabular-nums">{whole(count)}</span>}
            </label>
          );
        })}
        {chosen.length > 0 ? <Button variant="ghost" size="sm" onClick={() => onChange([])}>Limpar</Button> : null}
      </PopoverContent>
    </Popover>
  );
}

export function SearchField({
  label, value, onChange, className,
}: { label: string; value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <span className={cn('relative min-w-40 flex-1 sm:max-w-72', className)}>
      <Search aria-hidden="true" className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" aria-label={label} placeholder={label} value={value} onChange={({ target }) => onChange(target.value)} className={cn('h-8 pr-8 pl-8 text-[13px] [&::-webkit-search-cancel-button]:hidden', value !== '' && 'border-ring')} />
      {value === '' ? null : <Button type="button" variant="ghost" size="icon-xs" aria-label="Limpar a busca" className="absolute top-1/2 right-1 -translate-y-1/2" onClick={() => onChange('')}><X aria-hidden="true" /></Button>}
    </span>
  );
}

export function Pager({
  words, first, last, onBack, onNext, children,
}: {
  words: ReactNode; first: boolean; last: boolean; onBack: () => void; onNext: () => void; children?: ReactNode;
}) {
  return (
    <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-t px-4 py-1.5 text-xs text-muted-foreground">
      <span aria-live="polite" className="mr-auto tabular-nums">{words}</span>
      {children}
      <Button variant="outline" size="icon-sm" aria-label="Página anterior" disabled={first} onClick={onBack}><ChevronLeft aria-hidden="true" /></Button>
      <Button variant="outline" size="icon-sm" aria-label="Próxima página" disabled={last} onClick={onNext}><ChevronRight aria-hidden="true" /></Button>
    </div>
  );
}

function save(name: string, lines: readonly (readonly (string | number | null)[])[]): void {
  // A cell that starts as a formula would run in a spreadsheet.
  const cell = (value: string | number | null) => `"${String(value ?? '').replace(/^[=+\-@]/u, "'$&").replaceAll('"', '""')}"`;
  const address = URL.createObjectURL(new Blob([`\uFEFF${lines.map((line) => line.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: address, download: `${name}.csv` }).click();
  URL.revokeObjectURL(address);
}

/**
 * 040/FR-029: any list of the panel. It finds, filters, orders, and chooses many rows, and it never makes the screen
 * longer. A list that the server divides in pages gives its own `pager`.
 */
export function DataTable<Row>({
  name, label, rows, columns, keyOf, facets = [], find, search, onOpen, chosen, onChoose, actions,
  order, pager, tools, empty, prefix, applied = [], onClear,
}: {
  /** Names the file, and what this browser remembers. */
  name: string;
  label: string;
  rows: readonly Row[];
  columns: readonly Column<Row>[];
  keyOf: (row: Row) => string;
  facets?: readonly Facet<Row>[];
  /** The words of a row that the search looks at. */
  find?: (row: Row) => string;
  search?: string;
  onOpen?: (row: Row) => void;
  chosen?: readonly string[];
  onChoose?: (keys: string[]) => void;
  /** What to do with the chosen rows. */
  actions?: (keys: readonly string[]) => ReactNode;
  order?: { key: string; down: boolean };
  pager?: ReactNode;
  tools?: ReactNode;
  empty: ReactNode;
  /** Before the filters. */
  prefix?: ReactNode;
  /** The filters that the server applied, which the list does not know. */
  applied?: readonly Applied[];
  /** Takes off the ones of the server at once. */
  onClear?: () => void;
}) {
  const [asked, setText] = usePart('procura');
  // Without a search of its own, the words are of the list that asks the server.
  const text = find ? asked : '';
  const [filters, setPicked] = useFacets();
  const picked = Object.fromEntries(facets.map(({ key }) => [key, filters[key] ?? []]));
  const [sort, setSort] = useState(order ?? null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useKept<number>('rows', 25);
  const [hidden, setHidden] = useKept<string[]>(`columns-${name}`, columns.filter(({ off }) => off).map(({ key }) => key));
  const wanted = text.trim().toLowerCase();
  const matching = useMemo(() => rows.filter((row) => (
    (wanted === '' || find?.(row).toLowerCase().includes(wanted))
    && facets.every(({ key, of }) => !picked[key]?.length || picked[key].includes(of(row)))
  )), [rows, wanted, JSON.stringify(picked)]);
  const ordered = useMemo(() => {
    const value = columns.find(({ key }) => key === sort?.key)?.value;
    if (!value || !sort) return matching;
    return [...matching].sort((one, other) => {
      const [left, right] = [value(one), value(other)];
      if (left === null || right === null) return Number(left === null) - Number(right === null);
      const way = typeof left === 'string' ? left.localeCompare(String(right), 'pt-BR', { numeric: true }) : left - Number(right);
      return sort.down ? -way : way;
    });
  }, [matching, sort]);
  const pages = Math.max(1, Math.ceil(ordered.length / size));
  const at = Math.min(page, pages - 1);
  const shown = pager ? ordered : ordered.slice(at * size, (at + 1) * size);
  const visible = columns.filter(({ key }) => !hidden.includes(key));
  const every = shown.length > 0 && shown.every((row) => chosen?.includes(keyOf(row)));
  const some = chosen && chosen.length > 0;
  // One press has to leave at least one filter off, so each is named (040/FR-033).
  const own = [
    ...searched(text, () => { setText(''); setPage(0); }),
    ...facets.flatMap(({ key, name: words, words: say }) => (picked[key] ?? []).map((value): Applied => ({
      name: words,
      value: say?.(value) ?? value,
      onClear: () => { setPicked(key, (picked[key] ?? []).filter((each) => each !== value)); setPage(0); },
    }))),
  ];
  const clear = () => {
    if (text !== '') setText('');
    facets.forEach(({ key }) => { if (picked[key]?.length) setPicked(key, []); });
    if (onClear) onClear();
    else applied.forEach((each) => each.onClear());
    setPage(0);
  };
  // A row opens with a press anywhere, and with the keyboard by the button of this column.
  const opener = onOpen && !columns.some(({ opens }) => opens === false)
    ? (visible.find(({ opens }) => opens) ?? visible[0])?.key : null;
  const toggle = (keys: readonly string[], on: boolean) => onChoose?.(on
    ? [...new Set([...(chosen ?? []), ...keys])] : (chosen ?? []).filter((key) => !keys.includes(key)));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 py-2" role="search" aria-label={`Filtros de ${label}`}>
        {prefix}
        {find ? <SearchField label={search ?? 'Procurar'} value={text} onChange={(value) => { setText(value); setPage(0); }} /> : null}
        {facets.map(({
          key, name: words, of, words: say,
        }) => {
          const counts = new Map<string, number>();
          rows.forEach((row) => counts.set(of(row), (counts.get(of(row)) ?? 0) + 1));
          // A choice that no row has now stays in the menu, to be taken off.
          picked[key]?.forEach((value) => counts.set(value, counts.get(value) ?? 0));
          return (
            <FacetMenu
              key={key}
              name={words}
              options={[...counts].sort((one, other) => other[1] - one[1])
                .map(([value, count]) => ({ value, name: say?.(value) ?? value, count }))}
              chosen={picked[key] ?? []}
              onChange={(next) => { setPicked(key, next); setPage(0); }}
            />
          );
        })}
        <div className="ml-auto flex items-center gap-1.5">
          {tools}
          <Popover>
            <PopoverTrigger asChild><Button variant="outline" size="icon-sm" aria-label="Colunas"><Columns3 aria-hidden="true" /></Button></PopoverTrigger>
            <PopoverContent align="end" className="w-52 gap-0.5 p-1.5">
              {columns.map(({ key, name: words }) => (
                <label key={key} className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] text-foreground hover:bg-accent">
                  <Checkbox
                    checked={!hidden.includes(key)}
                    disabled={visible.length === 1 && !hidden.includes(key)}
                    onCheckedChange={() => setHidden(hidden.includes(key)
                      ? hidden.filter((each) => each !== key) : [...hidden, key])}
                  />{words}
                </label>
              ))}
            </PopoverContent>
          </Popover>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Baixar em planilha"
            disabled={ordered.length === 0}
            onClick={() => {
              const kept = visible.filter(({ value }) => value);
              save(name, [
                kept.map((column) => column.name),
                ...ordered.map((row) => kept.map(({ value }) => value!(row))),
              ]);
            }}
          >
            <Download aria-hidden="true" />
          </Button>
        </div>
      </div>
      <AppliedFilters
        applied={[...applied, ...own]}
        onClear={clear}
        note={own.length > 0 ? `${whole(ordered.length)} de ${whole(rows.length)}` : undefined}
      />
      {some && actions ? (
        <div className="mx-4 mb-2 flex shrink-0 flex-wrap items-center gap-2 rounded-lg bg-primary/15 px-3 py-1.5 text-[13px] ring-1 ring-ring/40">
          <strong className="mr-auto">{chosen.length === 1 ? '1 escolhido' : `${whole(chosen.length)} escolhidos`}</strong>
          {actions(chosen)}
          <Button variant="ghost" size="sm" onClick={() => onChoose?.([])}>Soltar</Button>
        </div>
      ) : null}
      <div role="region" aria-label={label} tabIndex={0} className="min-h-0 flex-1 overflow-auto border-t">
        {shown.length === 0 && rows.length > 0 ? <Nothing icon={<ListFilter />} title="Nada com estes filtros"><Button variant="outline" size="sm" onClick={clear}>Limpar tudo</Button></Nothing> : null}
        {shown.length === 0 && rows.length === 0 ? empty : null}
        {shown.length === 0 ? null : (
          <Table>
            <TableHeader>
              <TableRow>
                {onChoose ? <TableHead className="w-10 pl-4"><Checkbox aria-label="Escolher todos desta página" checked={every} onCheckedChange={() => toggle(shown.map(keyOf), !every)} /></TableHead> : null}
                {visible.map(({
                  key, name: words, value, right, from,
                }) => (
                  <TableHead key={key} aria-sort={(sort?.key === key && (sort.down ? 'descending' : 'ascending')) || undefined} className={cn('h-9 text-xs whitespace-nowrap first:pl-4 last:pr-4', right && 'text-right', from && least[from])}>
                    {value && !pager ? (
                      <Button variant="ghost" size="xs" className="-mx-2 text-muted-foreground" onClick={() => setSort({ key, down: sort?.key === key ? !sort.down : true })}>
                        {words}{sort?.key === key && sort.down ? <ArrowDown aria-hidden="true" /> : null}{sort?.key === key && !sort.down ? <ArrowUp aria-hidden="true" /> : null}
                      </Button>
                    ) : words}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((row) => {
                const key = keyOf(row);
                return (
                  <TableRow
                    key={key}
                    data-state={chosen?.includes(key) ? 'selected' : undefined}
                    className={cn('h-10', onOpen && 'cursor-pointer')}
                    onClick={(event) => {
                      if (onOpen && !(event.target as HTMLElement).closest('a, button, [role="checkbox"], [role="menuitem"]')) onOpen(row);
                    }}
                  >
                    {onChoose ? <TableCell className="pl-4 align-middle"><Checkbox aria-label={`Escolher ${key}`} checked={chosen?.includes(key) ?? false} onCheckedChange={(on) => toggle([key], on === true)} /></TableCell> : null}
                    {visible.map((column) => (
                      <TableCell key={column.key} data-column={column.key} className={cn('py-1.5 align-middle text-[13px] first:pl-4 last:pr-4', column.wrap ? 'whitespace-normal' : 'whitespace-nowrap', column.right && 'text-right', column.from && least[column.from], column.className)}>
                        {column.key === opener ? <button type="button" className="block max-w-full cursor-pointer text-left hover:underline" onClick={() => onOpen?.(row)}>{column.cell(row)}</button> : column.cell(row)}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>
      {pager ?? (
        <Pager
          words={ordered.length === 0 ? 'Nada aqui' : `${whole(at * size + 1)} a ${whole(Math.min(ordered.length, (at + 1) * size))} de ${whole(ordered.length)}`}
          first={at === 0}
          last={at + 1 >= pages}
          onBack={() => setPage(at - 1)}
          onNext={() => setPage(at + 1)}
        >
          <span className="flex items-center gap-1 max-sm:hidden" role="group" aria-label="Linhas por página">
            {sizes.map((each) => <Button key={each} variant={each === size ? 'secondary' : 'ghost'} size="xs" aria-pressed={each === size} onClick={() => { setSize(each); setPage(0); }}>{each}</Button>)}
          </span>
        </Pager>
      )}
    </div>
  );
}

/** A value beside its share of the largest one. */
export function BarCell({ share, tone = 'calm', children }: { share: number; tone?: 'calm' | 'warn' | 'bad'; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-muted max-md:hidden">
        <span className={cn('block h-full rounded-full', { calm: 'bg-chart-1', warn: 'bg-warn', bad: 'bg-bad' }[tone])} style={{ width: `${Math.max(2, Math.min(100, share))}%` }} />
      </span>
      <span className="tabular-nums">{children}</span>
    </span>
  );
}
