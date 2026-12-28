import { useEffect, useState } from 'react';
import {
  PageHeader, Panel, Table, TBody, TD, TH, THead, TR,
} from '@x-nurse/ui';
import { LakeApi } from './api';
import { copy, fieldLabel, labelOf } from './copy';
import { FilterButtons, ListPager, SearchField } from './list-controls';
import type { ConfrontRow, StoredRow } from './types';
import type { ListPageSlice } from './list-page';

const api = new LakeApi();

function pageSlice<T>(rows: T[], page: number, total: number): ListPageSlice<T> {
  const pages = total === 0 ? 1 : Math.ceil(total / 50);
  const current = Math.min(Math.max(page, 0), pages - 1);
  const from = total === 0 ? 0 : current * 50 + 1;
  const to = current * 50 + rows.length;
  return {
    rows, page: current, pages, shown: rows.length, total, from, to,
  };
}

function cell(value: string | undefined): string {
  if (value === undefined || value === '') {
    return copy.emptyValue;
  }
  return value;
}

export function RowsView({ setError }: { setError: (error: string) => void }) {
  const [query, setQuery] = useState('');
  const [matched, setMatched] = useState('all');
  const [result, setResult] = useState('all');
  const [rowPage, setRowPage] = useState(0);
  const [confrontPage, setConfrontPage] = useState(0);
  const [rows, setRows] = useState<StoredRow[]>([]);
  const [rowTotal, setRowTotal] = useState(0);
  const [confront, setConfront] = useState<ConfrontRow[]>([]);
  const [confrontTotal, setConfrontTotal] = useState(0);

  useEffect(() => {
    const matchQuery = matched === 'all' ? '' : matched;
    void api.rows({
      offset: String(rowPage * 50), limit: '50', q: query, matched: matchQuery,
    }).then((page) => {
      setRows(page.rows);
      setRowTotal(page.total);
    }).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : copy.emptyList);
    });
  }, [matched, query, rowPage, setError]);

  useEffect(() => {
    void api.confront({
      offset: String(confrontPage * 50), limit: '50', q: query, result,
    }).then((page) => {
      setConfront(page.rows);
      setConfrontTotal(page.total);
    }).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : copy.emptyList);
    });
  }, [confrontPage, query, result, setError]);

  const rowSlice = pageSlice(rows, rowPage, rowTotal);
  const confrontSlice = pageSlice(confront, confrontPage, confrontTotal);

  return (
    <div className="grid gap-4">
      <PageHeader title={copy.rows} description={copy.rowsLead} />
      <Panel title={copy.rowsLead}>
        <div className="grid gap-3">
          <SearchField id="row-search" label={copy.searchRows} value={query} onChange={(value) => { setQuery(value); setRowPage(0); setConfrontPage(0); }} />
          <FilterButtons
            label={copy.filterMatch}
            value={matched}
            options={[
              { id: 'all', label: copy.filterAll },
              { id: 'yes', label: copy.matched },
              { id: 'no', label: copy.unmatched },
            ]}
            onChange={(value) => { setMatched(value); setRowPage(0); }}
          />
          {rows.length === 0 ? <p>{copy.emptyList}</p> : (
            <Table>
              <THead>
                <TR>
                  <TH>{copy.sourceFood}</TH>
                  <TH>{copy.field}</TH>
                  <TH>{copy.portionGrams}</TH>
                  <TH>{copy.availableCho}</TH>
                  <TH>{copy.glycemicLoad}</TH>
                  <TH>{copy.filterMatch}</TH>
                </TR>
              </THead>
              <TBody>
                {rows.map((row) => (
                  <TR key={`${row.source_food}-${row.glycemic_index ?? ''}-${row.household ?? ''}-${row.portion_grams ?? ''}`}>
                    <TD>{row.source_food}</TD>
                    <TD>{cell(row.glycemic_index ?? row.carbohydrate)}</TD>
                    <TD>{cell(row.portion_grams)}</TD>
                    <TD>{cell(row.available_cho ?? row.carbohydrate)}</TD>
                    <TD>{cell(row.glycemic_load ?? row.calories)}</TD>
                    <TD>{row.matched ? copy.matched : copy.unmatched}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          <ListPager slice={rowSlice} onPage={setRowPage} />
        </div>
      </Panel>
      <Panel title={copy.confront}>
        <p>{copy.confrontLead}</p>
        <div className="grid gap-3">
          <FilterButtons
            label={copy.filterResult}
            value={result}
            options={[
              { id: 'all', label: copy.filterAll },
              { id: 'gap', label: labelOf('gap') },
              { id: 'agree', label: labelOf('agree') },
              { id: 'conflict', label: labelOf('conflict') },
              { id: 'confirmed', label: labelOf('confirmed') },
            ]}
            onChange={(value) => { setResult(value); setConfrontPage(0); }}
          />
          {confront.length === 0 ? <p>{copy.emptyList}</p> : (
            <Table>
              <THead>
                <TR>
                  <TH>{copy.food}</TH>
                  <TH>{copy.field}</TH>
                  <TH>{copy.value}</TH>
                  <TH>{copy.catalogValue}</TH>
                  <TH>{copy.derivedValue}</TH>
                  <TH>{copy.confront}</TH>
                </TR>
              </THead>
              <TBody>
                {confront.map((row) => (
                  <TR key={`${row.food_id}-${row.field}-${row.source_value}`}>
                    <TD>{row.food_id}</TD>
                    <TD>{fieldLabel(row.field)}</TD>
                    <TD>{cell(row.source_value)}</TD>
                    <TD>{cell(row.export_value)}</TD>
                    <TD>{cell(row.derived_value)}</TD>
                    <TD>{labelOf(row.result)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          <ListPager slice={confrontSlice} onPage={setConfrontPage} />
        </div>
      </Panel>
    </div>
  );
}
