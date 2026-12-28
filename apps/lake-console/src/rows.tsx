import { useEffect, useState } from 'react';
import {
  Button, ConfirmDialog, Label, PageHeader, Panel, Tabs,
  Table, TBody, TD, TH, THead, TR, Textarea,
} from '@x-nurse/ui';
import { LakeApi } from './api';
import {
  BulkBar, RowCheckbox, canApproveFinding, mergeSelection, toggleId,
} from './bulk-bar';
import {
  copy, errorOf, fieldLabel, labelOf,
} from './copy';
import { FilterButtons, ListPager, SearchField } from './list-controls';
import { pageSlice } from './list-page';
import { go, replacePath } from './routes';
import type {
  ConfrontRow, OriginTab, Route, RowsTabs, StoredRow,
} from './types';

const api = new LakeApi();

type Work = 'gi' | 'cho' | 'confront';

type RowTableProps = {
  rows: StoredRow[];
  selected: string[];
  allVisible: boolean;
  visibleKeys: string[];
  setSelected: (ids: string[]) => void;
  setApproveIds: (ids: string[]) => void;
  setRejectIds: (ids: string[]) => void;
  setError: (error: string) => void;
  setRoute: (route: Route) => void;
  sourceKey?: string;
};

function cell(value: string | undefined): string {
  if (value === undefined || value === '') {
    return copy.emptyValue;
  }
  return value;
}

function uniqueIds(ids: string[]): string[] {
  return [...new Set(ids.filter((id) => id !== ''))];
}

function pathForWork(work: Work): string {
  if (work === 'cho') {
    return '/linhas/cho';
  }
  if (work === 'confront') {
    return '/linhas/confronto';
  }
  return '/linhas/gi';
}

function originTabsOf(work: Work, tabs: RowsTabs): OriginTab[] {
  if (work === 'cho') {
    return tabs.cho;
  }
  if (work === 'confront') {
    return tabs.confront;
  }
  return tabs.gi;
}

function leadOf(work: Work): string {
  if (work === 'cho') {
    return copy.choRowsLead;
  }
  if (work === 'confront') {
    return copy.confrontLead;
  }
  return copy.giRowsLead;
}

function siblingIds(row: StoredRow): string[] {
  return uniqueIds(row.pending_ids ?? []);
}

function RowActions({
  pending, setApproveIds, setRejectIds, setError, setRoute, sourceKey, locator,
}: {
  pending: string[];
  setApproveIds: (ids: string[]) => void;
  setRejectIds: (ids: string[]) => void;
  setError: (error: string) => void;
  setRoute: (route: Route) => void;
  sourceKey?: string;
  locator: string;
}) {
  const base = sourceKey === undefined
    ? '/findings/alimentos'
    : `/findings/alimentos/${sourceKey}`;
  const query = locator === '' ? '' : `?locator=${encodeURIComponent(locator)}`;
  return (
    <div className="flex flex-wrap gap-2">
      {pending.length > 0 ? (
        <>
          <Button
            size="sm"
            onClick={() => {
              if (pending.length > 50) {
                setError(copy.tooManyIds);
                return;
              }
              setApproveIds(pending);
            }}
          >
            {copy.approveRowFindings}
          </Button>
          <Button size="sm" variant="destructive" onClick={() => setRejectIds(pending)}>
            {copy.rejectRowFindings}
          </Button>
        </>
      ) : <span className="text-sm text-muted">{copy.noPendingSiblings}</span>}
      <Button
        size="sm"
        variant="secondary"
        onClick={() => go(`${base}${query}`, setRoute)}
      >
        {copy.openRowFindings}
      </Button>
    </div>
  );
}

function GiTable({
  rows, selected, allVisible, visibleKeys, setSelected,
  setApproveIds, setRejectIds, setError, setRoute, sourceKey,
}: RowTableProps) {
  if (rows.length === 0) {
    return <p>{copy.emptySourceRows}</p>;
  }
  return (
    <Table>
      <THead>
        <TR>
          <TH>
            <RowCheckbox
              id="select-visible-gi"
              label={copy.selectVisible}
              checked={allVisible}
              onChange={(checked) => {
                setSelected(mergeSelection(selected, visibleKeys, checked));
              }}
            />
          </TH>
          <TH>{copy.sourceFood}</TH>
          <TH>{fieldLabel('scientific_name')}</TH>
          <TH>{fieldLabel('glycemic_index')}</TH>
          <TH>{copy.indexClass}</TH>
          <TH>{copy.portionGrams}</TH>
          <TH>{copy.availableCho}</TH>
          <TH>{copy.glycemicLoad}</TH>
          <TH>{copy.filterMatch}</TH>
          <TH>{copy.cultivarColumn}</TH>
          <TH>{copy.action}</TH>
        </TR>
      </THead>
      <TBody>
        {rows.map((row) => (
          <TR key={`${row.locator}-${row.span}-${row.source_food}`}>
            <TD>
              <RowCheckbox
                id={`select-row-${row.locator}-${row.span}`}
                label={`${copy.selectFinding} ${row.source_food}`}
                checked={selected.includes(row.locator)}
                onChange={(checked) => {
                  setSelected(toggleId(selected, row.locator, checked));
                }}
              />
            </TD>
            <TD>{row.source_food}</TD>
            <TD>{cell(row.scientific_name)}</TD>
            <TD>{cell(row.glycemic_index)}</TD>
            <TD>{cell(row.index_class)}</TD>
            <TD>{cell(row.portion_grams)}</TD>
            <TD>{cell(row.available_cho)}</TD>
            <TD>{cell(row.glycemic_load)}</TD>
            <TD>{row.matched ? copy.matched : copy.unmatched}</TD>
            <TD>{row.cultivar ? copy.yes : copy.no}</TD>
            <TD>
              <RowActions
                pending={siblingIds(row)}
                setApproveIds={setApproveIds}
                setRejectIds={setRejectIds}
                setError={setError}
                setRoute={setRoute}
                sourceKey={sourceKey}
                locator={row.locator}
              />
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

function ChoTable({
  rows, selected, allVisible, visibleKeys, setSelected,
  setApproveIds, setRejectIds, setError, setRoute, sourceKey,
}: RowTableProps) {
  if (rows.length === 0) {
    return <p>{copy.emptySourceRows}</p>;
  }
  return (
    <Table>
      <THead>
        <TR>
          <TH>
            <RowCheckbox
              id="select-visible-cho"
              label={copy.selectVisible}
              checked={allVisible}
              onChange={(checked) => {
                setSelected(mergeSelection(selected, visibleKeys, checked));
              }}
            />
          </TH>
          <TH>{copy.sourceFood}</TH>
          <TH>{copy.household}</TH>
          <TH>{copy.carbohydrate}</TH>
          <TH>{copy.calories}</TH>
          <TH>{copy.filterMatch}</TH>
          <TH>{copy.action}</TH>
        </TR>
      </THead>
      <TBody>
        {rows.map((row) => (
          <TR key={`${row.locator}-${row.span}-${row.source_food}`}>
            <TD>
              <RowCheckbox
                id={`select-cho-${row.locator}-${row.span}`}
                label={`${copy.selectFinding} ${row.source_food}`}
                checked={selected.includes(row.locator)}
                onChange={(checked) => {
                  setSelected(toggleId(selected, row.locator, checked));
                }}
              />
            </TD>
            <TD>{row.source_food}</TD>
            <TD>{cell(row.household)}</TD>
            <TD>{cell(row.carbohydrate)}</TD>
            <TD>{cell(row.calories)}</TD>
            <TD>{row.matched ? copy.matched : copy.unmatched}</TD>
            <TD>
              <RowActions
                pending={siblingIds(row)}
                setApproveIds={setApproveIds}
                setRejectIds={setRejectIds}
                setError={setError}
                setRoute={setRoute}
                sourceKey={sourceKey}
                locator={row.locator}
              />
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

function ConfrontTable({
  rows, selected, allVisible, visibleKeys, setSelected, setApproveIds, setRejectIds, setRoute,
}: {
  rows: ConfrontRow[];
  selected: string[];
  allVisible: boolean;
  visibleKeys: string[];
  setSelected: (ids: string[]) => void;
  setApproveIds: (ids: string[]) => void;
  setRejectIds: (ids: string[]) => void;
  setRoute: (route: Route) => void;
}) {
  if (rows.length === 0) {
    return <p>{copy.emptyList}</p>;
  }
  return (
    <Table>
      <THead>
        <TR>
          <TH>
            <RowCheckbox
              id="select-visible-confront"
              label={copy.selectVisible}
              checked={allVisible}
              onChange={(checked) => {
                setSelected(mergeSelection(selected, visibleKeys, checked));
              }}
            />
          </TH>
          <TH>{copy.food}</TH>
          <TH>{copy.field}</TH>
          <TH>{copy.value}</TH>
          <TH>{copy.catalogValue}</TH>
          <TH>{copy.derivedValue}</TH>
          <TH>{copy.confront}</TH>
          <TH>{copy.action}</TH>
        </TR>
      </THead>
      <TBody>
        {rows.map((row) => {
          const key = row.finding_id ?? `${row.locator}-${row.field}`;
          const pending = row.finding_id !== undefined && row.finding_id !== '';
          const foodName = row.food ?? row.source_food ?? row.food_id;
          const approvable = pending && canApproveFinding({
            state: 'pending',
            out_of_range: Boolean(row.out_of_range),
            confirmed: false,
            field: row.field,
            encyclopedia: row.encyclopedia,
            reason: '',
            flag: '',
          });
          return (
            <TR key={key}>
              <TD>
                {pending ? (
                  <RowCheckbox
                    id={`select-conf-${key}`}
                    label={`${copy.selectFinding} ${foodName}, ${fieldLabel(row.field)}`}
                    checked={selected.includes(row.finding_id ?? '')}
                    onChange={(checked) => {
                      const id = row.finding_id ?? '';
                      setSelected(toggleId(selected, id, checked));
                    }}
                  />
                ) : null}
              </TD>
              <TD>{foodName}</TD>
              <TD>{fieldLabel(row.field)}</TD>
              <TD>{cell(row.source_value)}</TD>
              <TD>{cell(row.export_value)}</TD>
              <TD>{cell(row.derived_value)}</TD>
              <TD>{labelOf(row.result)}</TD>
              <TD>
                <div className="flex flex-wrap gap-2">
                  {pending ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => go(`/findings/${row.finding_id}`, setRoute)}
                    >
                      {copy.openFinding}
                    </Button>
                  ) : null}
                  {approvable ? (
                    <Button size="sm" onClick={() => setApproveIds([row.finding_id ?? ''])}>
                      {copy.approve}
                    </Button>
                  ) : null}
                  {pending ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => setRejectIds([row.finding_id ?? ''])}
                    >
                      {copy.reject}
                    </Button>
                  ) : null}
                </div>
              </TD>
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
}

export function RowsView({
  setError, csrf, setRoute, work, sourceKey, pendingCount, onDecided,
}: {
  setError: (error: string) => void;
  csrf: string;
  setRoute: (route: Route) => void;
  work: Work;
  sourceKey?: string;
  pendingCount: number;
  onDecided: () => void;
}) {
  const [tabs, setTabs] = useState<RowsTabs>({ gi: [], cho: [], confront: [] });
  const [tabsState, setTabsState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [query, setQuery] = useState('');
  const [matched, setMatched] = useState('all');
  const [result, setResult] = useState('all');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<StoredRow[]>([]);
  const [rowTotal, setRowTotal] = useState(0);
  const [confront, setConfront] = useState<ConfrontRow[]>([]);
  const [confrontTotal, setConfrontTotal] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [approveIds, setApproveIds] = useState<string[]>([]);
  const [rejectIds, setRejectIds] = useState<string[]>([]);
  const [reason, setReason] = useState('');

  const originTabs = originTabsOf(work, tabs);
  const lead = leadOf(work);

  useEffect(() => {
    void api.rowsTabs().then((next) => {
      setTabs(next);
      setTabsState('ready');
    }).catch((caught: unknown) => {
      setTabsState('error');
      setError(caught instanceof Error ? errorOf(caught.message) : copy.emptyList);
    });
  }, [pendingCount, setError, work]);

  useEffect(() => {
    if (sourceKey === undefined && originTabs[0] !== undefined) {
      replacePath(`${pathForWork(work)}/${originTabs[0].key}`, setRoute);
    }
  }, [originTabs, setRoute, sourceKey, work]);

  useEffect(() => {
    if (sourceKey === undefined) {
      setRows([]);
      setRowTotal(0);
      setConfront([]);
      setConfrontTotal(0);
      return;
    }
    const offset = String(page * 50);
    if (work === 'confront') {
      const queryMap: Record<string, string> = {
        offset, limit: '50', q: query, result, source: sourceKey,
      };
      void api.confront(queryMap).then((paged) => {
        setConfront(paged.rows);
        setConfrontTotal(paged.total);
      }).catch((caught: unknown) => {
        setError(caught instanceof Error ? errorOf(caught.message) : copy.emptyList);
      });
      return;
    }
    const queryMap: Record<string, string> = {
      offset,
      limit: '50',
      q: query,
      matched: matched === 'all' ? '' : matched,
      kind: work === 'cho' ? 'cho-table' : 'gi-table',
      source: sourceKey,
    };
    void api.rows(queryMap).then((paged) => {
      setRows(paged.rows);
      setRowTotal(paged.total);
    }).catch((caught: unknown) => {
      setError(caught instanceof Error ? errorOf(caught.message) : copy.emptyList);
    });
  }, [matched, page, pendingCount, query, result, setError, sourceKey, work]);

  const rowSlice = pageSlice(rows, page, rowTotal);
  const confrontSlice = pageSlice(confront, page, confrontTotal);
  const visibleKeys = work === 'confront'
    ? confrontSlice.rows.map((row) => row.finding_id ?? `${row.locator}-${row.field}`)
    : rowSlice.rows.map((row) => row.locator);
  const allVisible = visibleKeys.length > 0 && visibleKeys.every((id) => selected.includes(id));

  const selectedFindingIds = (): string[] => {
    if (work === 'confront') {
      return uniqueIds(selected);
    }
    const fromPage = rowSlice.rows
      .filter((row) => selected.includes(row.locator))
      .flatMap((row) => row.pending_ids ?? []);
    const fromAll = rows
      .filter((row) => selected.includes(row.locator))
      .flatMap((row) => row.pending_ids ?? []);
    return uniqueIds([...fromPage, ...fromAll]);
  };

  const openBulkApprove = () => {
    const ids = selectedFindingIds();
    if (ids.length > 50) {
      setError(copy.tooManyIds);
      return;
    }
    setApproveIds(ids);
  };

  const openBulkReject = () => {
    const ids = selectedFindingIds();
    if (ids.length > 50) {
      setError(copy.tooManyIds);
      return;
    }
    setRejectIds(ids);
  };

  const runBulk = (action: 'approve' | 'reject', ids: string[], bulkReason: string) => {
    void api.bulk(csrf, action, ids, bulkReason).then((payload) => {
      setSelected([]);
      setApproveIds([]);
      setRejectIds([]);
      setReason('');
      const refused = payload.refused.length === 0
        ? ''
        : `${payload.done.length} ${copy.bulkDone}. ${payload.refused.length} ${copy.bulkRefused}.`;
      setError(refused);
      onDecided();
    }).catch((caught: unknown) => {
      setError(caught instanceof Error ? errorOf(caught.message) : copy.decisionRefused);
    });
  };

  const changeWork = (id: Work) => {
    setSelected([]);
    setPage(0);
    setQuery('');
    const nextTabs = originTabsOf(id, tabs);
    const key = nextTabs[0]?.key;
    if (key === undefined) {
      go(pathForWork(id), setRoute);
      return;
    }
    go(`${pathForWork(id)}/${key}`, setRoute);
  };

  return (
    <div className="grid gap-4">
      <PageHeader title={copy.rows} description={lead} />
      <Tabs
        label={copy.rowsWorkTabs}
        value={work}
        onChange={changeWork}
        tabs={[
          { id: 'gi', label: copy.giTableTab },
          { id: 'cho', label: copy.choTableTab },
          { id: 'confront', label: copy.confrontTab },
        ]}
      />
      {originTabs.length > 0 ? (
        <Tabs
          label={copy.originTabs}
          value={sourceKey ?? originTabs[0]?.key ?? ''}
          onChange={(id) => {
            setSelected([]);
            setPage(0);
            go(`${pathForWork(work)}/${id}`, setRoute);
          }}
          tabs={originTabs.map((tab) => ({ id: tab.key, label: `${tab.label} ${tab.pending_findings ?? tab.total}` }))}
        />
      ) : null}
      {tabsState === 'ready' && originTabs.length === 0 ? (
        <p>{copy.noPublicSources}</p>
      ) : null}
      <Panel title={lead}>
        <div className="grid gap-3">
          <SearchField
            id="row-search"
            label={copy.searchRows}
            value={query}
            onChange={(value) => { setQuery(value); setPage(0); setSelected([]); }}
          />
          {work !== 'confront' ? (
            <FilterButtons
              label={copy.filterMatch}
              value={matched}
              options={[
                { id: 'all', label: copy.filterAll },
                { id: 'yes', label: copy.matched },
                { id: 'no', label: copy.unmatched },
              ]}
              onChange={(value) => { setMatched(value); setPage(0); setSelected([]); }}
            />
          ) : (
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
              onChange={(value) => { setResult(value); setPage(0); setSelected([]); }}
            />
          )}
          <BulkBar
            count={selected.length}
            region={copy.rowsBulkRegion}
            approveLabel={copy.approveSelected}
            rejectLabel={copy.rejectSelected}
            onApprove={openBulkApprove}
            onReject={openBulkReject}
            onClear={() => setSelected([])}
          />
          {sourceKey === undefined ? (
            <p>{copy.originRequiredRows}</p>
          ) : null}
          {sourceKey !== undefined && work === 'gi' ? (
            <GiTable
              rows={rowSlice.rows}
              selected={selected}
              allVisible={allVisible}
              visibleKeys={visibleKeys}
              setSelected={setSelected}
              setApproveIds={setApproveIds}
              setRejectIds={setRejectIds}
              setError={setError}
              setRoute={setRoute}
              sourceKey={sourceKey}
            />
          ) : null}
          {sourceKey !== undefined && work === 'cho' ? (
            <ChoTable
              rows={rowSlice.rows}
              selected={selected}
              allVisible={allVisible}
              visibleKeys={visibleKeys}
              setSelected={setSelected}
              setApproveIds={setApproveIds}
              setRejectIds={setRejectIds}
              setError={setError}
              setRoute={setRoute}
              sourceKey={sourceKey}
            />
          ) : null}
          {sourceKey !== undefined && work === 'confront' ? (
            <ConfrontTable
              rows={confrontSlice.rows}
              selected={selected}
              allVisible={allVisible}
              visibleKeys={visibleKeys}
              setSelected={setSelected}
              setApproveIds={setApproveIds}
              setRejectIds={setRejectIds}
              setRoute={setRoute}
            />
          ) : null}
          {work === 'confront' ? (
            <ListPager slice={confrontSlice} onPage={setPage} />
          ) : (
            <ListPager slice={rowSlice} onPage={setPage} />
          )}
        </div>
      </Panel>
      <ConfirmDialog
        open={approveIds.length > 0}
        title={`${copy.approveRowTitle}: ${approveIds.length}`}
        confirmLabel={copy.approveSelected}
        lang="pt"
        onCancel={() => setApproveIds([])}
        onConfirm={() => runBulk('approve', approveIds, '')}
      />
      <ConfirmDialog
        open={rejectIds.length > 0}
        title={`${copy.rejectSelectedTitle}: ${rejectIds.length}`}
        confirmLabel={copy.rejectSelected}
        destructive
        lang="pt"
        onCancel={() => setRejectIds([])}
        onConfirm={() => {
          if (reason.trim() === '') {
            setError(copy.reasonRequired);
            return;
          }
          runBulk('reject', rejectIds, reason.trim());
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="row-bulk-reason">{copy.reason}</Label>
          <Textarea
            id="row-bulk-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}
