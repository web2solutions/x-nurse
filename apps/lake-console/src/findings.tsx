import { useEffect, useState } from 'react';
import {
  Button, ConfirmDialog, Label, PageHeader, Panel, StatusBadge, Tabs,
  Table, TBody, TD, TH, THead, TR, Textarea, type StatusTone,
} from '@x-nurse/ui';
import { LakeApi } from './api';
import {
  BulkBar, RowCheckbox, canApproveFinding, mergeSelection, toggleId,
} from './bulk-bar';
import {
  copy, errorOf, familyName, fieldLabel, findingProposal, findingRecord, labelOf,
} from './copy';
import FindingRules from './finding-rules';
import { FilterButtons, ListPager, SearchField } from './list-controls';
import { pageSlice } from './list-page';
import { go, replacePath } from './routes';
import type {
  Finding, FindingsTabs, Route, Snapshot,
} from './types';

const api = new LakeApi();

function emptyFinding(finding: Finding): Finding {
  return {
    ...finding,
    family: finding.family ?? 'gi',
    record: finding.record ?? finding.food ?? '',
    record_id: finding.record_id ?? finding.food_id ?? '',
    source_url: finding.source_url ?? '',
    source_host: finding.source_host ?? '',
    source_key: finding.source_key ?? '',
    source_lang: finding.source_lang ?? '',
    target_lang: finding.target_lang ?? '',
    source_text: finding.source_text ?? '',
    proposed: finding.proposed ?? '',
    catalog_gi: finding.catalog_gi ?? '',
    out_of_range: finding.out_of_range ?? FindingRules.giOutOfRange(finding),
    repeat: finding.repeat ?? FindingRules.translationRepeat(finding.proposed ?? ''),
    encyclopedia: finding.encyclopedia ?? finding.class === 'refuse',
  };
}

function findingTone(state: string): StatusTone {
  if (state === 'approved') return 'success';
  if (state === 'rejected') return 'danger';
  return 'warning';
}

function bulkMessage(done: number, refused: number): string {
  return `${done} ${copy.bulkDone}. ${refused} ${copy.bulkRefused}.`;
}

export function FindingsView({
  snap, csrf, onSnap, setError, setRoute, work, sourceKey, catalogFamily, locator,
}: {
  snap: Snapshot;
  csrf: string;
  onSnap: (snap: Snapshot) => void;
  setError: (error: string) => void;
  setRoute: (route: Route) => void;
  work: 'foods' | 'language';
  sourceKey?: string;
  catalogFamily?: string;
  locator?: string;
}) {
  const [tabs, setTabs] = useState<FindingsTabs>({ foods: [], language: [] });
  const [tabsState, setTabsState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [query, setQuery] = useState('');
  const [state, setState] = useState('all');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<Finding[]>([]);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectCount, setRejectCount] = useState(snap.encyclopedia_pending);
  const [approveIds, setApproveIds] = useState<string[]>([]);
  const [rejectIds, setRejectIds] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const foodsPending = tabs.foods.reduce((sum, tab) => sum + tab.pending, 0);
  const languagePending = tabs.language.reduce((sum, tab) => sum + tab.pending, 0);

  useEffect(() => {
    void api.findingsTabs().then((next) => {
      setTabs(next);
      setTabsState('ready');
    }).catch((caught: unknown) => {
      setTabsState('error');
      setError(caught instanceof Error ? errorOf(caught.message) : copy.emptyList);
    });
  }, [setError, snap.counts.pending, snap.encyclopedia_pending]);

  useEffect(() => {
    if (work === 'foods' && sourceKey === undefined && tabs.foods[0] !== undefined) {
      replacePath(`/findings/alimentos/${tabs.foods[0].key}`, setRoute);
    }
    if (work === 'language' && catalogFamily === undefined && tabs.language[0] !== undefined) {
      replacePath(`/findings/traducao/${tabs.language[0].family}`, setRoute);
    }
  }, [catalogFamily, setRoute, sourceKey, tabs, work]);

  useEffect(() => {
    if (work === 'foods' && sourceKey === undefined && locator === undefined) {
      setRows([]);
      setTotal(0);
      return;
    }
    if (work === 'language' && catalogFamily === undefined) {
      setRows([]);
      setTotal(0);
      return;
    }
    const offset = String(page * 50);
    const queryMap: Record<string, string> = {
      offset, limit: '50', q: query, state,
    };
    if (work === 'foods') {
      queryMap.kind = 'gi';
      if (sourceKey !== undefined) {
        queryMap.source = sourceKey;
      }
      if (locator !== undefined) {
        queryMap.locator = locator;
      }
    } else {
      queryMap.kind = 'language';
      if (catalogFamily !== undefined) {
        queryMap.catalog_family = catalogFamily;
      }
    }
    void api.findings(queryMap).then((result) => {
      setRows(result.rows.map(emptyFinding));
      setTotal(result.total);
    }).catch((caught: unknown) => {
      setError(caught instanceof Error ? errorOf(caught.message) : copy.emptyList);
    });
  }, [
    catalogFamily, locator, page, query, setError, snap.counts.pending,
    sourceKey, state, work,
  ]);

  const slice = pageSlice(rows, page, total);
  const visibleIds = slice.rows.map((row) => row.finding_id);
  const allVisible = visibleIds.length > 0 && visibleIds.every((id) => selected.includes(id));

  const runBulk = (action: 'approve' | 'reject', ids: string[], bulkReason: string) => {
    void api.bulk(csrf, action, ids, bulkReason).then((result) => {
      setSelected([]);
      setApproveIds([]);
      setRejectIds([]);
      setReason('');
      setError(result.refused.length === 0 ? '' : bulkMessage(result.done.length, result.refused.length));
      return api.snapshot();
    }).then((next) => {
      if (next !== null) {
        onSnap(next);
      }
    }).catch((caught: unknown) => {
      setError(caught instanceof Error ? errorOf(caught.message) : copy.decisionRefused);
    });
  };

  const scoped = work === 'foods'
    ? sourceKey !== undefined || locator !== undefined
    : catalogFamily !== undefined;
  let empty: string = copy.originRequired;
  if (scoped && work === 'foods') {
    empty = copy.emptySourceFindings;
  } else if (scoped) {
    empty = copy.emptyFamilyFindings;
  }
  const lead = work === 'foods' ? copy.foodsLead : copy.translateLead;

  return (
    <div className="grid gap-4">
      <PageHeader title={copy.findings} description={lead} />
      <Tabs
        label={copy.findingsWorkTabs}
        value={work}
        onChange={(id) => {
          setSelected([]);
          setPage(0);
          setQuery('');
          if (id === 'foods') {
            const key = tabs.foods[0]?.key;
            go(key === undefined ? '/findings/alimentos' : `/findings/alimentos/${key}`, setRoute);
            return;
          }
          const family = tabs.language[0]?.family;
          go(family === undefined ? '/findings/traducao' : `/findings/traducao/${family}`, setRoute);
        }}
        tabs={[
          { id: 'foods', label: `${copy.foodsTab} ${foodsPending}` },
          { id: 'language', label: `${copy.translateTab} ${languagePending}` },
        ]}
      />
      {work === 'foods' && tabs.foods.length > 0 ? (
        <Tabs
          label={copy.originTabs}
          value={sourceKey ?? tabs.foods[0]?.key ?? ''}
          onChange={(id) => {
            setSelected([]);
            setPage(0);
            go(`/findings/alimentos/${id}`, setRoute);
          }}
          tabs={tabs.foods.map((tab) => ({
            id: tab.key,
            label: `${tab.label} ${tab.pending}`,
          }))}
        />
      ) : null}
      {work === 'foods' && tabsState === 'ready' && tabs.foods.length === 0 ? (
        <p>{copy.noPublicSources}</p>
      ) : null}
      {work === 'language' && tabs.language.length > 0 ? (
        <Tabs
          label={copy.catalogFamilyTabs}
          value={catalogFamily ?? tabs.language[0]?.family ?? ''}
          onChange={(id) => {
            setSelected([]);
            setPage(0);
            go(`/findings/traducao/${id}`, setRoute);
          }}
          tabs={tabs.language.map((tab) => ({
            id: tab.family,
            label: `${familyName(tab.family)} ${tab.pending}`,
          }))}
        />
      ) : null}
      {work === 'language' && tabsState === 'ready' && tabs.language.length === 0 ? (
        <p>{copy.noCatalogFamilies}</p>
      ) : null}
      {work === 'foods' ? (
        <Panel title={copy.rejectEncyclopedia}>
          <p>{copy.rejectEncyclopediaLead}</p>
          <p>{copy.encyclopediaRejectCount}: {snap.encyclopedia_pending}</p>
          <Button
            variant="destructive"
            disabled={snap.encyclopedia_pending === 0}
            onClick={() => {
              void api.encyclopediaCount('reject').then((count) => {
                setRejectCount(count);
                setRejectOpen(true);
              }).catch((caught: unknown) => {
                setError(caught instanceof Error ? caught.message : copy.decisionRefused);
              });
            }}
          >
            {copy.rejectEncyclopedia}
          </Button>
        </Panel>
      ) : null}
      <Panel title={copy.findingsPanel}>
        <div className="grid gap-3">
          <SearchField id="finding-search" label={copy.searchFindings} value={query} onChange={(value) => { setQuery(value); setPage(0); setSelected([]); }} />
          <FilterButtons
            label={copy.filterState}
            value={state}
            options={[
              { id: 'all', label: copy.filterAll },
              { id: 'pending', label: labelOf('pending') },
              { id: 'approved', label: labelOf('approved') },
              { id: 'rejected', label: labelOf('rejected') },
            ]}
            onChange={(value) => { setState(value); setPage(0); setSelected([]); }}
          />
          <BulkBar
            count={selected.length}
            region={copy.findingsBulkRegion}
            approveLabel={copy.approveSelected}
            rejectLabel={copy.rejectSelected}
            onApprove={() => setApproveIds(selected)}
            onReject={() => setRejectIds(selected)}
            onClear={() => setSelected([])}
          />
          {rows.length === 0 ? <p>{query !== '' || state !== 'all' ? copy.noFilterMatch : empty}</p> : (
            <Table>
              <THead>
                <TR>
                  <TH>
                    <RowCheckbox
                      id="select-visible-findings"
                      label={copy.selectVisible}
                      checked={allVisible}
                      onChange={(checked) => {
                        setSelected(mergeSelection(selected, visibleIds, checked));
                      }}
                    />
                  </TH>
                  <TH>{work === 'foods' ? copy.food : copy.record}</TH>
                  <TH>{copy.field}</TH>
                  {work === 'language' ? <TH>{copy.sourceLang}</TH> : null}
                  {work === 'language' ? <TH>{copy.targetLang}</TH> : null}
                  {work === 'language' ? <TH>{copy.sourceText}</TH> : null}
                  <TH>{copy.proposal}</TH>
                  {work === 'language' ? <TH>{copy.repeatColumn}</TH> : <TH>{copy.confront}</TH>}
                  <TH>{copy.flag}</TH>
                  <TH>{copy.state}</TH>
                  <TH>{copy.action}</TH>
                </TR>
              </THead>
              <TBody>
                {slice.rows.map((finding) => (
                  <TR key={finding.finding_id}>
                    <TD>
                      <RowCheckbox
                        id={`select-${finding.finding_id}`}
                        label={`${copy.selectFinding} ${findingRecord(finding)}, ${fieldLabel(finding.field)}`}
                        checked={selected.includes(finding.finding_id)}
                        onChange={(checked) => {
                          setSelected(toggleId(selected, finding.finding_id, checked));
                        }}
                      />
                    </TD>
                    <TD>
                      <Button variant="link" onClick={() => go(`/findings/${finding.finding_id}`, setRoute)}>
                        {findingRecord(finding)}
                      </Button>
                    </TD>
                    <TD>{fieldLabel(finding.field)}</TD>
                    {work === 'language' ? <TD>{labelOf(finding.source_lang)}</TD> : null}
                    {work === 'language' ? <TD>{labelOf(finding.target_lang)}</TD> : null}
                    {work === 'language' ? <TD>{finding.source_text}</TD> : null}
                    <TD>{findingProposal(finding)}</TD>
                    {work === 'language' ? (
                      <TD>{finding.repeat ? copy.repeatMark : copy.emptyValue}</TD>
                    ) : (
                      <TD>{finding.confront === undefined || finding.confront === '' ? copy.emptyValue : labelOf(finding.confront)}</TD>
                    )}
                    <TD>{finding.flag === '' ? copy.notJudged : labelOf(finding.flag)}</TD>
                    <TD>
                      <StatusBadge tone={findingTone(finding.state)}>
                        {labelOf(finding.state)}
                      </StatusBadge>
                    </TD>
                    <TD>
                      <div className="flex flex-wrap gap-2">
                        {canApproveFinding(finding) ? (
                          <Button size="sm" onClick={() => setApproveIds([finding.finding_id])}>{copy.approve}</Button>
                        ) : null}
                        {finding.state === 'pending' ? (
                          <Button size="sm" variant="destructive" onClick={() => setRejectIds([finding.finding_id])}>{copy.reject}</Button>
                        ) : null}
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          <ListPager slice={slice} onPage={setPage} />
        </div>
      </Panel>
      <ConfirmDialog
        open={rejectOpen}
        title={`${copy.rejectEncyclopediaTitle}: ${rejectCount}`}
        confirmLabel={copy.rejectEncyclopedia}
        destructive
        lang="pt"
        onCancel={() => setRejectOpen(false)}
        onConfirm={() => {
          setRejectOpen(false);
          void api.encyclopediaWrite('reject', csrf).then((next) => {
            onSnap(next);
            setError('');
          }).catch((caught: unknown) => {
            setError(caught instanceof Error ? caught.message : copy.decisionRefused);
          });
        }}
      />
      <ConfirmDialog
        open={approveIds.length > 0}
        title={`${copy.approveSelectedTitle}: ${approveIds.length}`}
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
          <Label htmlFor="bulk-reason">{copy.reason}</Label>
          <Textarea id="bulk-reason" value={reason} onChange={(event) => setReason(event.target.value)} />
        </div>
      </ConfirmDialog>
    </div>
  );
}
