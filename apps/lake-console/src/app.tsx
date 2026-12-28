import {
  type ReactNode, useEffect, useMemo, useState,
} from 'react';
import {
  Activity, Database, FileSearch, FolderKanban, Layers, Rows3, Search, ShieldCheck,
} from 'lucide-react';
import {
  AuthLayout, Avatar, Button, ConfirmDialog, Input, Label, Logo,
  OperatorShell, PageHeader, Panel, Progress, StatCard, StatusBadge,
  Table, TBody, TD, TH, THead, TR, Textarea,
  type LinkComponent, type StatusTone,
} from '@x-nurse/ui';
import { LakeApi } from './api';
import { CatalogView } from './catalog';
import {
  copy, errorOf, familyName, fieldLabel, findingFamily, findingProposal, findingRecord,
  findingSource, labelOf, runTitle,
} from './copy';
import FindingRules from './finding-rules';
import { FilterButtons, ListPager, SearchField } from './list-controls';
import ListPage from './list-page';
import { RowsView } from './rows';
import SourceHostGroups, { type SourceHostRow } from './source-groups';
import type {
  CatalogGap, CrawlProgress, Finding, FindingGroup, NamedGap, Route, Snapshot,
  TranslateGap, TranslateProgress,
} from './types';
import type { ListPageSlice } from './list-page';

const api = new LakeApi();

type JobAsk = {
  title: string;
  fields: Record<string, string>;
};

const emptyCrawl: CrawlProgress = {
  food: '',
  foods_done: 0,
  foods_queued: 0,
  pages: 0,
  findings: 0,
  gaps: 0,
};

const emptyTranslate: TranslateProgress = {
  record: '',
  records_done: 0,
  records_queued: 0,
  findings: 0,
  gaps: 0,
};

function readRoute(): Route {
  const path = window.location.pathname;
  if (path.startsWith('/findings/')) {
    return { name: 'finding', id: path.slice('/findings/'.length) };
  }
  if (path.startsWith('/foods/')) {
    return { name: 'food', id: path.slice('/foods/'.length) };
  }
  if (path === '/runs') return { name: 'runs' };
  if (path === '/findings') return { name: 'findings' };
  if (path === '/linhas') return { name: 'rows' };
  if (path === '/sources') return { name: 'sources' };
  if (path === '/jobs') return { name: 'jobs' };
  if (path === '/evidence') return { name: 'evidence' };
  if (path === '/dados') return { name: 'catalog' };
  if (path.startsWith('/dados/')) {
    const parts = path.slice('/dados/'.length).split('/').map((part) => decodeURIComponent(part));
    const [zone, first, second, third] = parts;
    if (zone === 'export' && first !== undefined && second !== undefined) {
      return { name: 'catalog-export', family: first, row: second };
    }
    if (zone === 'export' && first !== undefined) {
      return { name: 'catalog-export', family: first };
    }
    if (zone === 'run' && first !== undefined && second === 'bronze' && third !== undefined && parts[4] !== undefined) {
      return {
        name: 'catalog-bronze', id: first, family: third, row: parts[4],
      };
    }
    if (zone === 'run' && first !== undefined && second === 'bronze' && third !== undefined) {
      return { name: 'catalog-bronze', id: first, family: third };
    }
    if (zone === 'run' && first !== undefined && second === 'silver' && third !== undefined) {
      return { name: 'catalog-silver', id: first, row: third };
    }
    if (zone === 'run' && first !== undefined && second === 'silver') {
      return { name: 'catalog-silver', id: first };
    }
    if (zone === 'run' && first !== undefined && second === 'quality' && third !== undefined) {
      return { name: 'catalog-quality', id: first, row: third };
    }
    if (zone === 'run' && first !== undefined && second === 'quality') {
      return { name: 'catalog-quality', id: first };
    }
    if (zone === 'run' && first !== undefined) {
      return { name: 'catalog-run', id: first };
    }
    if (zone === 'release' && first !== undefined && second === 'gold' && third !== undefined) {
      return { name: 'catalog-gold', id: first, row: third };
    }
    if (zone === 'release' && first !== undefined && second === 'gold') {
      return { name: 'catalog-gold', id: first };
    }
    if (zone === 'release' && first !== undefined && second === 'seed' && third !== undefined) {
      return { name: 'catalog-seed', id: first, seed: third };
    }
    if (zone === 'release' && first !== undefined) {
      return { name: 'catalog-release', id: first };
    }
    return { name: 'catalog' };
  }
  return { name: 'panel' };
}

function go(path: string, setRoute: (route: Route) => void): void {
  window.history.pushState({}, '', path);
  setRoute(readRoute());
}

function emptyFinding(finding: Finding): Finding {
  return {
    ...finding,
    family: finding.family ?? 'gi',
    record: finding.record ?? finding.food ?? '',
    record_id: finding.record_id ?? finding.food_id ?? '',
    source_url: finding.source_url ?? '',
    source_host: finding.source_host ?? '',
    source_lang: finding.source_lang ?? '',
    target_lang: finding.target_lang ?? '',
    source_text: finding.source_text ?? '',
    proposed: finding.proposed ?? '',
    catalog_gi: finding.catalog_gi ?? '',
    out_of_range: finding.out_of_range ?? FindingRules.giOutOfRange(finding),
    repeat: finding.repeat ?? FindingRules.translationRepeat(finding.proposed ?? ''),
  };
}

function normalizeSnap(next: Snapshot): Snapshot {
  return {
    ...next,
    export: next.export ?? '',
    releases: next.releases ?? [],
    collect_inputs: next.collect_inputs ?? [],
    evidence: next.evidence ?? [],
    jobs: next.jobs ?? [],
    runs: (next.runs ?? []).map((run) => ({ ...run, started: run.started ?? '' })),
    findings: (next.findings ?? []).map(emptyFinding),
    finding_groups: next.finding_groups ?? [],
    orphan_jobs: next.orphan_jobs ?? [],
    encyclopedia_pending: next.encyclopedia_pending ?? 0,
    encyclopedia_sources: next.encyclopedia_sources ?? 0,
    foods: (next.foods ?? []).map((food) => ({
      ...food,
      name: food.name ?? '',
      glycemic_index: food.glycemic_index ?? '',
    })),
    gaps: (next.gaps ?? []).map((gap) => ({ ...gap, run: gap.run ?? '' })),
    catalog_gaps: next.catalog_gaps ?? [],
    gi_gaps: next.gi_gaps ?? [],
    translate_gaps: next.translate_gaps ?? [],
    translate_gap_count: next.translate_gap_count ?? 0,
    crawl_sources: (next.crawl_sources ?? []).map((source) => ({
      ...source,
      not_food: source.not_food ?? false,
    })),
    crawl_web: next.crawl_web ?? false,
    crawl_local: next.crawl_local ?? false,
    sources: (next.sources ?? []).map((source) => ({
      ...source,
      host: source.host ?? '',
      url: source.url ?? '',
    })),
    crawl: next.crawl ?? emptyCrawl,
    crawl_job: next.crawl_job ?? '',
    crawl_kind: next.crawl_kind ?? '',
    translate: next.translate ?? emptyTranslate,
    translate_job: next.translate_job ?? '',
    translator_ready: next.translator_ready ?? false,
    translate_run_gaps: next.translate_run_gaps ?? [],
    counts: next.counts ?? {},
  };
}

function findingTone(state: string): StatusTone {
  if (state === 'approved') return 'success';
  if (state === 'rejected') return 'danger';
  return 'warning';
}

function jobTone(status: string): StatusTone {
  if (status === 'failed') return 'danger';
  if (status === 'done') return 'success';
  return 'info';
}

function pageTitle(route: Route): string {
  if (route.name === 'panel') return copy.panel;
  if (route.name === 'runs') return copy.runs;
  if (route.name === 'findings' || route.name === 'finding') return copy.findings;
  if (route.name === 'rows') return copy.rows;
  if (route.name === 'sources') return copy.sources;
  if (route.name === 'jobs') return copy.jobs;
  if (route.name === 'evidence') return copy.evidence;
  if (route.name === 'food') return copy.food;
  return copy.data;
}

function completeBuild(snap: Snapshot): string {
  return snap.runs.find((row) => row.kind === 'run' && row.complete)?.id ?? '';
}

function crawlStartReason(snap: Snapshot): string {
  if (snap.export === '') return copy.noExport;
  if (snap.crawl_job !== '') return copy.crawlBusy;
  if (snap.translate_job !== '') return copy.enhancementBusy;
  if (snap.crawl_local) return copy.localMode;
  if (!snap.crawl_web) return copy.webMissing;
  return '';
}

function dataSearchReason(snap: Snapshot): string {
  const reason = crawlStartReason(snap);
  if (reason !== '') {
    return reason;
  }
  if (snap.crawl_sources.length === 0) {
    return copy.noAddedSources;
  }
  if (snap.encyclopedia_sources > 0) {
    return copy.refusedSourcesRemain;
  }
  return '';
}

function pageSlice<T>(rows: T[], page: number, total: number): ListPageSlice<T> {
  const pages = total === 0 ? 1 : Math.ceil(total / 50);
  const current = Math.min(Math.max(page, 0), pages - 1);
  const from = total === 0 ? 0 : current * 50 + 1;
  const to = current * 50 + rows.length;
  return {
    rows, page: current, pages, shown: rows.length, total, from, to,
  };
}

function translateStartReason(snap: Snapshot): string {
  if (snap.export === '') return copy.noExport;
  if (snap.translate_job !== '') return copy.translateBusy;
  if (snap.crawl_job !== '') return copy.enhancementBusy;
  if (!snap.translator_ready) return copy.qwenUnavailable;
  return '';
}

function SourceGroups<Row extends SourceHostRow>({
  rows, columns, rowKey, cells,
}: {
  rows: readonly Row[];
  columns: readonly string[];
  rowKey: (row: Row) => string;
  cells: (row: Row) => ReactNode;
}) {
  const groups = new SourceHostGroups(rows).groups();
  return (
    <Table>
      <THead>
        <TR>
          {columns.map((column) => (
            <TH key={column}>{column}</TH>
          ))}
        </TR>
      </THead>
      <TBody>
        {groups.flatMap((group) => [
          <TR key={`host-${group.host}`}>
            <TH colSpan={columns.length} scope="colgroup">
              {group.host}
              {', '}
              {SourceHostGroups.pageCount(group.rows.length)}
            </TH>
          </TR>,
          ...group.rows.map((row) => (
            <TR key={rowKey(row)}>
              {cells(row)}
            </TR>
          )),
        ])}
      </TBody>
    </Table>
  );
}

function ActionButton({
  label, reason, disabled, variant, onClick,
}: {
  label: string;
  reason: string;
  disabled: boolean;
  variant?: 'destructive' | 'secondary';
  onClick: () => void;
}) {
  return (
    <div className="grid gap-1">
      <Button variant={variant} disabled={disabled} onClick={onClick}>{label}</Button>
      {disabled && reason !== '' ? <p className="text-sm text-muted">{reason}</p> : null}
    </div>
  );
}

function workingLabel(snap: Snapshot): string {
  if (snap.crawl_kind === 'source-search') {
    return copy.liveSourceSearch;
  }
  if (snap.crawl_job !== '') {
    return copy.liveCrawl;
  }
  if (snap.translate_job !== '') {
    return copy.liveTranslate;
  }
  return copy.idle;
}

function CrawlProgressBlock({ snap }: { snap: Snapshot }) {
  const crawlWorking = snap.crawl_job !== '';
  const translateWorking = snap.translate_job !== '';
  return (
    <div className="grid gap-3">
      <p>{workingLabel(snap)}</p>
      {crawlWorking ? (
        <>
          <p>{snap.crawl_kind === 'source-search' ? copy.lakeSourceSearch : copy.crawlWorking}</p>
          <div className="grid gap-3 md:grid-cols-3">
            <StatCard label={copy.currentFood} value={snap.crawl.food === '' ? '—' : snap.crawl.food} tone="primary" />
            <StatCard label={copy.foodsDone} value={String(snap.crawl.foods_done)} tone="primary" />
            <StatCard label={copy.foodsQueued} value={String(snap.crawl.foods_queued)} tone="accent" />
            <StatCard label={copy.pagesRead} value={String(snap.crawl.pages)} tone="primary" />
            <StatCard label={copy.findingsWritten} value={String(snap.crawl.findings)} tone="success" />
            <StatCard label={copy.gapsRecorded} value={String(snap.crawl.gaps)} tone="accent" />
          </div>
          {snap.crawl.foods_queued === 0 ? <p>{copy.emptyChart}</p> : (
            <Progress
              value={Math.round((snap.crawl.foods_done / snap.crawl.foods_queued) * 100)}
              tone="primary"
              label={copy.crawlChart}
            />
          )}
        </>
      ) : (
        <p>{copy.crawlIdle}</p>
      )}
      {translateWorking ? (
        <>
          <p>{copy.translateWorking}</p>
          <div className="grid gap-3 md:grid-cols-3">
            <StatCard label={copy.currentRecord} value={snap.translate.record === '' ? '—' : snap.translate.record} tone="primary" />
            <StatCard label={copy.recordsDone} value={String(snap.translate.records_done)} tone="primary" />
            <StatCard label={copy.recordsQueued} value={String(snap.translate.records_queued)} tone="accent" />
            <StatCard label={copy.findingsWritten} value={String(snap.translate.findings)} tone="success" />
            <StatCard label={copy.gapsRecorded} value={String(snap.translate.gaps)} tone="accent" />
          </div>
          {snap.translate.records_queued === 0 ? <p>{copy.emptyChart}</p> : (
            <Progress
              value={Math.round(
                (snap.translate.records_done / snap.translate.records_queued) * 100,
              )}
              tone="primary"
              label={copy.translateChart}
            />
          )}
        </>
      ) : (
        <p>{copy.translateIdle}</p>
      )}
    </div>
  );
}

function ServiceBars({
  snap, askJob,
}: {
  snap: Snapshot;
  askJob: (ask: JobAsk) => void;
}) {
  const crawlWorking = snap.crawl_job !== '';
  const translateWorking = snap.translate_job !== '';
  const crawlReason = crawlStartReason(snap);
  const dataReason = dataSearchReason(snap);
  const translateReason = translateStartReason(snap);
  return (
    <Panel title={copy.crawlPanel}>
      <div className="grid gap-3">
        <CrawlProgressBlock snap={snap} />
        <p className="text-sm">{copy.languageGapCount}: {snap.translate_gap_count}</p>
        <p className="text-sm">{snap.translator_ready ? copy.qwenReady : copy.qwenMissing}</p>
        <div className="flex flex-wrap gap-4">
          <ActionButton
            label={copy.startSourceSearch}
            reason={crawlReason}
            disabled={crawlReason !== ''}
            onClick={() => askJob({ title: copy.startSourceSearch, fields: { action: 'crawl-sources' } })}
          />
          <ActionButton
            label={copy.startCrawl}
            reason={dataReason}
            disabled={dataReason !== ''}
            onClick={() => askJob({ title: copy.startCrawl, fields: { action: 'crawl' } })}
          />
          <ActionButton
            label={copy.stopCrawl}
            reason={copy.crawlIdle}
            disabled={!crawlWorking}
            variant="destructive"
            onClick={() => askJob({ title: copy.stopCrawl, fields: { action: 'stop' } })}
          />
          <ActionButton
            label={copy.startTranslate}
            reason={translateReason}
            disabled={translateReason !== ''}
            onClick={() => askJob({ title: copy.startTranslate, fields: { action: 'translate' } })}
          />
          <ActionButton
            label={copy.stopTranslate}
            reason={copy.translateIdle}
            disabled={!translateWorking}
            variant="destructive"
            onClick={() => askJob({ title: copy.stopTranslate, fields: { action: 'stop' } })}
          />
        </div>
      </div>
    </Panel>
  );
}

function Shell({
  route, snap, error, setRoute, askJob, children,
}: {
  route: Route;
  snap: Snapshot;
  error: string;
  setRoute: (route: Route) => void;
  askJob: (ask: JobAsk) => void;
  children: ReactNode;
}) {
  const current = window.location.pathname;
  const Link: LinkComponent = ({
    href, className, children: label, ...rest
  }) => (
    <a
      href={href}
      className={className}
      {...rest}
      onClick={(event) => {
        event.preventDefault();
        go(href, setRoute);
      }}
    >
      {label}
    </a>
  );
  const badge = workingLabel(snap);
  return (
    <OperatorShell
      current={current}
      Link={Link}
      brand={<Logo suffix="lake" />}
      trail={<Logo className="[&>span]:sr-only" />}
      nav={[
        {
          title: copy.nav,
          items: [
            { href: '/', label: copy.panel, icon: <Activity /> },
            { href: '/runs', label: copy.runs, icon: <FolderKanban /> },
            { href: '/findings', label: copy.findings, icon: <FileSearch /> },
            { href: '/linhas', label: copy.rows, icon: <Rows3 /> },
            { href: '/sources', label: copy.sources, icon: <Search /> },
            { href: '/jobs', label: copy.jobs, icon: <Layers /> },
            { href: '/evidence', label: copy.evidence, icon: <ShieldCheck /> },
            { href: '/dados', label: copy.data, icon: <Database /> },
          ],
        },
      ]}
      topbar={(
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="text-subtle">{copy.brand}</span>
          <span className="text-subtle" aria-hidden>/</span>
          <span className="truncate font-medium">{pageTitle(route)}</span>
        </div>
      )}
      account={(
        <>
          <StatusBadge tone={snap.crawl_job !== '' || snap.translate_job !== '' ? 'warning' : 'neutral'}>
            {badge}
          </StatusBadge>
          <div className="flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-1 pr-3">
            <Avatar name={snap.operator} className="size-6 text-[10px]" />
            <span className="text-xs text-foreground">{snap.operator}</span>
          </div>
        </>
      )}
    >
      <div id="main" className="grid gap-4">
        {error ? <p role="alert" className="text-sm text-danger">{errorOf(error)}</p> : null}
        <ServiceBars snap={snap} askJob={askJob} />
        {children}
      </div>
    </OperatorShell>
  );
}

function startJob(
  csrf: string,
  fields: Record<string, string>,
  onSnap: (snap: Snapshot) => void,
  setError: (error: string) => void,
): void {
  void api.startJob(csrf, fields).then(async () => {
    const next = await api.snapshot();
    if (next !== null) {
      onSnap(normalizeSnap(next));
    }
    setError('');
  }).catch((caught: unknown) => {
    setError(caught instanceof Error ? caught.message : copy.jobRefused);
  });
}

function Indicator({
  label, value, tone,
}: {
  label: string;
  value: string;
  tone: 'primary' | 'accent' | 'success' | 'danger';
}) {
  return <StatCard label={label} value={value} tone={tone} />;
}

function ChartBar({
  label, value, total, tone,
}: {
  label: string;
  value: number;
  total: number;
  tone: 'primary' | 'accent' | 'danger' | 'success';
}) {
  const pct = total === 0 ? 0 : Math.round((value / total) * 100);
  return (
    <div className="grid gap-1">
      <p className="text-sm">{label}: {value}</p>
      <Progress value={pct} tone={tone} label={label} />
    </div>
  );
}

function GapTables({ snap, setError }: { snap: Snapshot; setError: (error: string) => void }) {
  const [giPage, setGiPage] = useState(0);
  const [langPage, setLangPage] = useState(0);
  const [otherPage, setOtherPage] = useState(0);
  const [giRows, setGiRows] = useState<NamedGap[]>(snap.gi_gaps);
  const [giTotal, setGiTotal] = useState(
    snap.counts.gi_gaps ?? snap.gi_gaps.length,
  );
  const [langRows, setLangRows] = useState<TranslateGap[]>(snap.translate_gaps);
  const [langTotal, setLangTotal] = useState(
    snap.counts.translate_gaps ?? snap.translate_gap_count,
  );
  const [otherRows, setOtherRows] = useState<CatalogGap[]>(
    snap.catalog_gaps.filter((gap) => gap.field !== 'glycemic_index'),
  );
  const [otherTotal, setOtherTotal] = useState(
    snap.counts.catalog_gaps ?? snap.catalog_gaps.length,
  );
  useEffect(() => {
    void api.gapsOf<NamedGap>('gi', { offset: String(giPage * 50), limit: '50' }).then((result) => {
      setGiRows(result.rows);
      setGiTotal(result.total);
    }).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : copy.emptyList);
    });
  }, [giPage, setError, snap.gi_gaps, snap.counts.gi_gaps]);
  useEffect(() => {
    void api.gapsOf<TranslateGap>('language', { offset: String(langPage * 50), limit: '50' }).then((result) => {
      setLangRows(result.rows);
      setLangTotal(result.total);
    }).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : copy.emptyList);
    });
  }, [langPage, setError, snap.translate_gaps, snap.counts.translate_gaps]);
  useEffect(() => {
    void api.gapsOf<CatalogGap>('catalog', { offset: String(otherPage * 50), limit: '50' }).then((result) => {
      setOtherRows(result.rows);
      setOtherTotal(result.total);
    }).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : copy.emptyList);
    });
  }, [otherPage, setError, snap.catalog_gaps, snap.counts.catalog_gaps]);
  const gi = pageSlice(giRows, giPage, giTotal);
  const lang = pageSlice(langRows, langPage, langTotal);
  const rest = pageSlice(otherRows, otherPage, otherTotal);
  return (
    <>
      <Panel title={copy.giGaps}>
        {giTotal === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.food}</TH>
                  <TH>{copy.field}</TH>
                  <TH>{copy.gapReason}</TH>
                </TR>
              </THead>
              <TBody>
                {gi.rows.map((gap) => (
                  <TR key={`${gap.food}-${gap.field}-${gap.reason}`}>
                    <TD>{gap.food}</TD>
                    <TD>{fieldLabel(gap.field)}</TD>
                    <TD>{labelOf(gap.reason)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <ListPager slice={gi} onPage={setGiPage} />
          </>
        )}
      </Panel>
      <Panel title={copy.languageGaps}>
        {langTotal === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.family}</TH>
                  <TH>{copy.record}</TH>
                  <TH>{copy.field}</TH>
                  <TH>{copy.sourceLang}</TH>
                  <TH>{copy.targetLang}</TH>
                </TR>
              </THead>
              <TBody>
                {lang.rows.map((gap) => (
                  <TR key={`${gap.family}-${gap.record}-${gap.field}-${gap.target_lang}`}>
                    <TD>{familyName(gap.family)}</TD>
                    <TD>{gap.record}</TD>
                    <TD>{fieldLabel(gap.field)}</TD>
                    <TD>{labelOf(gap.source_lang)}</TD>
                    <TD>{labelOf(gap.target_lang)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <ListPager slice={lang} onPage={setLangPage} />
          </>
        )}
      </Panel>
      <Panel title={copy.otherGaps}>
        {otherTotal === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.domain}</TH>
                  <TH>{copy.record}</TH>
                  <TH>{copy.field}</TH>
                  <TH>{copy.state}</TH>
                </TR>
              </THead>
              <TBody>
                {rest.rows.map((gap) => (
                  <TR key={`${gap.domain}-${gap.record}-${gap.field}-${gap.state}`}>
                    <TD>{gap.domain}</TD>
                    <TD>{gap.record}</TD>
                    <TD>{fieldLabel(gap.field)}</TD>
                    <TD>{labelOf(gap.state)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <ListPager slice={rest} onPage={setOtherPage} />
          </>
        )}
      </Panel>
    </>
  );
}

function RunActions({
  run, askJob,
}: {
  run: Snapshot['runs'][number];
  askJob: (ask: JobAsk) => void;
}) {
  if (run.kind === 'run') {
    return (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => askJob({ title: copy.verify, fields: { action: 'verify', run: run.id } })}>{copy.verify}</Button>
        <Button size="sm" variant="secondary" onClick={() => askJob({ title: copy.promote, fields: { action: 'promote', run: run.id } })}>{copy.promote}</Button>
      </div>
    );
  }
  if ((run.kind === 'crawl' || run.kind === 'translate') && run.findings > 0) {
    return (
      <Button size="sm" variant="secondary" onClick={() => askJob({ title: copy.judge, fields: { action: 'judge', run: run.id } })}>{copy.judge}</Button>
    );
  }
  return null;
}

function PanelView({
  snap, askJob, setRoute, setError,
}: {
  snap: Snapshot;
  askJob: (ask: JobAsk) => void;
  setRoute: (route: Route) => void;
  setError: (error: string) => void;
}) {
  const exportReady = snap.export !== '';
  const pendingCount = snap.counts.pending ?? 0;
  const approvedCount = snap.counts.approved ?? 0;
  const rejectedCount = snap.counts.rejected ?? 0;
  const giGapCount = snap.counts.gi_gaps ?? snap.gi_gaps.length;
  const crawlWorking = snap.crawl_job !== '';
  const translateWorking = snap.translate_job !== '';
  const latestCrawl = snap.jobs.find((job) => job.action === 'crawl');
  const latestTranslate = snap.jobs.find((job) => job.action === 'translate');
  const failedCrawl = latestCrawl !== undefined && latestCrawl.status === 'failed' ? latestCrawl : undefined;
  const failedTranslate = latestTranslate !== undefined && latestTranslate.status === 'failed' ? latestTranslate : undefined;
  const findingTotal = snap.counts.findings ?? snap.findings.length;
  const [pendingPage, setPendingPage] = useState(0);
  const [pendingRows, setPendingRows] = useState<Finding[]>([]);
  const [pendingTotal, setPendingTotal] = useState(pendingCount);
  useEffect(() => {
    void api.findings({
      offset: String(pendingPage * 50), limit: '50', state: 'pending',
    }).then((result) => {
      setPendingRows(result.rows.map(emptyFinding));
      setPendingTotal(result.total);
    }).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : copy.emptyList);
    });
  }, [pendingPage, setError, snap.findings, pendingCount]);
  const pendingSlice = pageSlice(pendingRows, pendingPage, pendingTotal);
  return (
    <div className="grid gap-4">
      <PageHeader title={copy.panel} description={copy.panelLead} />
      <div className="grid gap-3 md:grid-cols-4">
        <Indicator label={copy.pending} value={String(pendingCount)} tone="accent" />
        <Indicator label={copy.approved} value={String(approvedCount)} tone="success" />
        <Indicator label={copy.rejected} value={String(rejectedCount)} tone="danger" />
        <Indicator label={copy.giGaps} value={String(giGapCount)} tone="primary" />
        <Indicator label={copy.languageGaps} value={String(snap.translate_gap_count)} tone="primary" />
        <StatCard
          label={copy.crawlerState}
          value={crawlWorking ? copy.crawlerLiveShort : copy.crawlerIdleShort}
          tone={crawlWorking ? 'accent' : 'primary'}
        />
        <StatCard
          label={copy.translateState}
          value={translateWorking ? copy.crawlerLiveShort : copy.crawlerIdleShort}
          tone={translateWorking ? 'accent' : 'primary'}
        />
      </div>
      <Panel title={copy.findingsChart}>
        <div className="grid gap-3">
          {findingTotal === 0 ? <p>{copy.emptyChart}</p> : (
            <>
              <ChartBar label={copy.pending} value={pendingCount} total={findingTotal} tone="accent" />
              <ChartBar label={copy.approved} value={approvedCount} total={findingTotal} tone="success" />
              <ChartBar label={copy.rejected} value={rejectedCount} total={findingTotal} tone="danger" />
            </>
          )}
        </div>
      </Panel>
      {crawlWorking ? (
        <Panel title={copy.crawlChart}>
          <CrawlProgressBlock snap={snap} />
        </Panel>
      ) : null}
      <Panel title={copy.searchSources}>
        {snap.crawl_sources.length === 0 ? <p>{copy.noSearchSources}</p> : (
          <Table>
            <THead>
              <TR>
                <TH>{copy.host}</TH>
                <TH>{copy.rows}</TH>
              </TR>
            </THead>
            <TBody>
              {new SourceHostGroups(snap.crawl_sources).groups().map((group) => (
                <TR key={group.host}>
                  <TD>{group.host}</TD>
                  <TD>{SourceHostGroups.pageCount(group.rows.length)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Panel>
      {translateWorking ? (
        <Panel title={copy.translateChart}>
          {snap.translate.records_queued === 0 ? <p>{copy.emptyChart}</p> : (
            <ChartBar label={copy.recordsDone} value={snap.translate.records_done} total={snap.translate.records_queued} tone="primary" />
          )}
        </Panel>
      ) : null}
      <Panel title={exportReady ? copy.exportLoaded : copy.exportMissing}>
        <div className="grid gap-3">
          <p className="text-sm text-muted">{exportReady ? snap.export : copy.exportMissing}</p>
          {failedCrawl !== undefined && !crawlWorking ? (
            <p role="alert">{copy.failedCrawl}: {errorOf(failedCrawl.error)}</p>
          ) : null}
          {failedTranslate !== undefined && !translateWorking ? (
            <p role="alert">{copy.failedTranslate}: {errorOf(failedTranslate.error)}</p>
          ) : null}
          <ActionButton
            label={copy.build}
            reason={copy.noExport}
            disabled={!exportReady}
            variant="secondary"
            onClick={() => askJob({ title: copy.build, fields: { action: 'build' } })}
          />
        </div>
      </Panel>
      <GapTables snap={snap} setError={setError} />
      <Panel title={copy.pendingFindings}>
        {pendingTotal === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.family}</TH>
                  <TH>{copy.record}</TH>
                  <TH>{copy.proposal}</TH>
                  <TH>{copy.source}</TH>
                  <TH>{copy.flag}</TH>
                </TR>
              </THead>
              <TBody>
                {pendingSlice.rows.map((finding) => (
                  <TR key={finding.finding_id}>
                    <TD>{findingFamily(finding.family)}</TD>
                    <TD>
                      <Button variant="link" onClick={() => go(`/findings/${finding.finding_id}`, setRoute)}>
                        {findingRecord(finding)}
                      </Button>
                    </TD>
                    <TD>{findingProposal(finding)}</TD>
                    <TD>{findingSource(finding)}</TD>
                    <TD>{finding.flag === '' ? copy.notJudged : labelOf(finding.flag)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <ListPager slice={pendingSlice} onPage={setPendingPage} />
          </>
        )}
      </Panel>
    </div>
  );
}

function RunsView({
  snap, askJob,
}: {
  snap: Snapshot;
  askJob: (ask: JobAsk) => void;
}) {
  const [runPage, setRunPage] = useState(0);
  const [gapPage, setGapPage] = useState(0);
  const [translatePage, setTranslatePage] = useState(0);
  const [gapRows, setGapRows] = useState(snap.gaps);
  const [gapTotal, setGapTotal] = useState(snap.counts.gaps ?? snap.gaps.length);
  const runs = new ListPage(snap.runs, runPage).slice();
  const translateGaps = new ListPage(snap.translate_run_gaps, translatePage).slice();
  useEffect(() => {
    void api.gaps({ offset: String(gapPage * 50), limit: '50' }).then((result) => {
      setGapRows(result.rows);
      setGapTotal(result.total);
    }).catch(() => {
      setGapRows([]);
      setGapTotal(0);
    });
  }, [gapPage, snap.gaps]);
  const gaps = pageSlice(gapRows, gapPage, gapTotal);
  return (
    <div className="grid gap-4">
      <PageHeader title={copy.runs} description={copy.runsLead} />
      <Panel title={copy.runsPanel}>
        {snap.runs.length === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.run}</TH>
                  <TH>{copy.kind}</TH>
                  <TH>{copy.state}</TH>
                  <TH>{copy.findings}</TH>
                  <TH>{copy.gaps}</TH>
                  <TH>{copy.action}</TH>
                </TR>
              </THead>
              <TBody>
                {runs.rows.map((run) => (
                  <TR key={run.id}>
                    <TD>{runTitle(run.kind, run.started)}</TD>
                    <TD>{labelOf(run.kind)}</TD>
                    <TD>{run.complete ? copy.complete : copy.incomplete}</TD>
                    <TD>{run.findings}</TD>
                    <TD>{run.gaps}</TD>
                    <TD><RunActions run={run} askJob={askJob} /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <ListPager slice={runs} onPage={setRunPage} />
          </>
        )}
      </Panel>
      <Panel title={copy.crawlGaps}>
        {gapTotal === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.run}</TH>
                  <TH>{copy.food}</TH>
                  <TH>{copy.field}</TH>
                  <TH>{copy.gapReason}</TH>
                </TR>
              </THead>
              <TBody>
                {gaps.rows.map((gap) => {
                  const run = snap.runs.find((row) => row.id === gap.run);
                  return (
                    <TR key={`${gap.run}-${gap.food_id}-${gap.field}-${gap.reason}`}>
                      <TD>
                        {run === undefined ? copy.lakeCrawl : runTitle(run.kind, run.started)}
                      </TD>
                      <TD>{gap.food_id}</TD>
                      <TD>{fieldLabel(gap.field)}</TD>
                      <TD>{labelOf(gap.reason)}</TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
            <ListPager slice={gaps} onPage={setGapPage} />
          </>
        )}
      </Panel>
      <Panel title={copy.translateGapsRun}>
        {snap.translate_run_gaps.length === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.family}</TH>
                  <TH>{copy.record}</TH>
                  <TH>{copy.field}</TH>
                  <TH>{copy.gapReason}</TH>
                </TR>
              </THead>
              <TBody>
                {translateGaps.rows.map((gap) => (
                  <TR key={`${gap.family}-${gap.record}-${gap.field}-${gap.reason}`}>
                    <TD>{familyName(gap.family)}</TD>
                    <TD>{gap.record}</TD>
                    <TD>{fieldLabel(gap.field)}</TD>
                    <TD>{labelOf(gap.reason)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <ListPager slice={translateGaps} onPage={setTranslatePage} />
          </>
        )}
      </Panel>
    </div>
  );
}

function FindingsView({
  snap, csrf, onSnap, setError, setRoute,
}: {
  snap: Snapshot;
  csrf: string;
  onSnap: (snap: Snapshot) => void;
  setError: (error: string) => void;
  setRoute: (route: Route) => void;
}) {
  const [query, setQuery] = useState('');
  const [state, setState] = useState('all');
  const [family, setFamily] = useState('all');
  const [page, setPage] = useState(0);
  const [groups, setGroups] = useState<FindingGroup[]>(snap.finding_groups);
  const [groupTotal, setGroupTotal] = useState(
    snap.counts.finding_groups ?? snap.finding_groups.length,
  );
  const [language, setLanguage] = useState<Finding[]>([]);
  const [languageTotal, setLanguageTotal] = useState(0);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectCount, setRejectCount] = useState(snap.encyclopedia_pending);
  useEffect(() => {
    const offset = String(page * 50);
    if (family !== 'language') {
      void api.findingGroups({
        offset, limit: '50', q: query, state,
      }).then((result) => {
        setGroups(result.rows);
        setGroupTotal(result.total);
      }).catch((caught: unknown) => {
        setError(caught instanceof Error ? caught.message : copy.emptyList);
      });
    }
    if (family !== 'gi') {
      void api.findings({
        offset, limit: '50', q: query, state, family: 'language',
      }).then((result) => {
        setLanguage(result.rows.map(emptyFinding));
        setLanguageTotal(result.total);
      }).catch((caught: unknown) => {
        setError(caught instanceof Error ? caught.message : copy.emptyList);
      });
    }
  }, [family, page, query, setError, snap.findings, state]);
  const groupSlice = pageSlice(groups, page, groupTotal);
  const languageSlice = pageSlice(language, page, languageTotal);
  return (
    <div className="grid gap-4">
      <PageHeader title={copy.findings} description={copy.findingsLead} />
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
      <Panel title={copy.findingsPanel}>
        <div className="grid gap-3">
          <SearchField id="finding-search" label={copy.searchFindings} value={query} onChange={(value) => { setQuery(value); setPage(0); }} />
          <FilterButtons
            label={copy.filterState}
            value={state}
            options={[
              { id: 'all', label: copy.filterAll },
              { id: 'pending', label: labelOf('pending') },
              { id: 'approved', label: labelOf('approved') },
              { id: 'rejected', label: labelOf('rejected') },
            ]}
            onChange={(value) => { setState(value); setPage(0); }}
          />
          <FilterButtons
            label={copy.filterFamily}
            value={family}
            options={[
              { id: 'all', label: copy.filterAll },
              { id: 'gi', label: copy.giFamily },
              { id: 'language', label: copy.languageFamily },
            ]}
            onChange={(value) => { setFamily(value); setPage(0); }}
          />
        </div>
        {family !== 'language' && groups.length === 0 ? <p>{copy.emptyList}</p> : null}
        {family !== 'language' && groups.length > 0 ? (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.food}</TH>
                  <TH>{copy.findingsCount}</TH>
                  <TH>{copy.rank}</TH>
                  <TH>{copy.state}</TH>
                  <TH>{copy.flag}</TH>
                </TR>
              </THead>
              <TBody>
                {groupSlice.rows.map((group) => (
                  <TR key={group.food_id || group.food}>
                    <TD>
                      <Button variant="link" onClick={() => go(`/foods/${group.food_id}`, setRoute)}>
                        {group.food === '' ? group.food_id : group.food}
                      </Button>
                    </TD>
                    <TD>{group.count}</TD>
                    <TD>{labelOf(group.rank)}</TD>
                    <TD>
                      <StatusBadge tone={findingTone(group.state)}>
                        {labelOf(group.state)}
                      </StatusBadge>
                    </TD>
                    <TD>{group.flag === '' ? copy.notJudged : labelOf(group.flag)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <ListPager slice={groupSlice} onPage={setPage} />
          </>
        ) : null}
        {family === 'language' && language.length === 0 ? <p>{copy.emptyList}</p> : null}
        {family !== 'gi' && language.length > 0 ? (
          <>
            <Table>
                <THead>
                  <TR>
                    <TH>{copy.family}</TH>
                    <TH>{copy.record}</TH>
                    <TH>{copy.proposal}</TH>
                    <TH>{copy.source}</TH>
                    <TH>{copy.state}</TH>
                    <TH>{copy.flag}</TH>
                  </TR>
                </THead>
                <TBody>
                  {languageSlice.rows.map((finding) => (
                    <TR key={finding.finding_id}>
                      <TD>{findingFamily(finding.family)}</TD>
                      <TD>
                        <Button variant="link" onClick={() => go(`/findings/${finding.finding_id}`, setRoute)}>
                          {findingRecord(finding)}
                        </Button>
                      </TD>
                      <TD>{findingProposal(finding)}</TD>
                      <TD>{findingSource(finding)}</TD>
                      <TD>
                        <StatusBadge tone={findingTone(finding.state)}>
                          {labelOf(finding.state)}
                        </StatusBadge>
                      </TD>
                      <TD>{finding.flag === '' ? copy.notJudged : labelOf(finding.flag)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
              <ListPager slice={languageSlice} onPage={setPage} />
            </>
        ) : null}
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
            onSnap(normalizeSnap(next));
            setError('');
          }).catch((caught: unknown) => {
            setError(caught instanceof Error ? caught.message : copy.decisionRefused);
          });
        }}
      />
    </div>
  );
}

function FindingView({
  finding, snap, csrf, onSnap, setError, setRoute,
}: {
  finding: Finding | undefined;
  snap: Snapshot;
  csrf: string;
  onSnap: (snap: Snapshot) => void;
  setError: (error: string) => void;
  setRoute: (route: Route) => void;
}) {
  const [reason, setReason] = useState('');
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  if (finding === undefined) {
    return <p>{copy.notFound}</p>;
  }
  const decide = (action: 'approve' | 'reject') => {
    void api.decide(finding.finding_id, action, csrf, reason).then((next) => {
      onSnap(normalizeSnap(next));
      setError('');
      go('/findings', setRoute);
    }).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : copy.decisionRefused);
    });
  };
  const translate = Boolean(finding.target_lang);
  const pending = snap.findings.filter((row) => row.state === 'pending');
  const pendingIndex = pending.findIndex((row) => row.finding_id === finding.finding_id);
  const previous = pendingIndex > 0 ? pending[pendingIndex - 1] : undefined;
  const next = pendingIndex >= 0 && pendingIndex < pending.length - 1
    ? pending[pendingIndex + 1]
    : undefined;
  return (
    <div className="grid max-w-2xl gap-4">
      <PageHeader
        title={copy.finding}
        description={translate ? copy.findingTranslateLead : copy.findingLead}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={previous === undefined}
          onClick={() => {
            if (previous !== undefined) {
              go(`/findings/${previous.finding_id}`, setRoute);
            }
          }}
        >
          {copy.previousFinding}
        </Button>
        <Button
          variant="secondary"
          disabled={next === undefined}
          onClick={() => {
            if (next !== undefined) {
              go(`/findings/${next.finding_id}`, setRoute);
            }
          }}
        >
          {copy.nextFinding}
        </Button>
      </div>
      <Panel title={findingRecord(finding)}>
        <div className="grid gap-2 text-sm">
          {translate ? (
            <>
              <p>{copy.family}: {copy.languageFamily}</p>
              <p>{copy.record}: {findingRecord(finding)}</p>
              <p>{copy.field}: {fieldLabel(finding.field)}</p>
              <p>{copy.sourceLang}: {labelOf(finding.source_lang)}</p>
              <p>{copy.targetLang}: {labelOf(finding.target_lang)}</p>
              <p>{copy.sourceText}: {finding.source_text}</p>
              <p>{copy.proposal}: {finding.proposed}</p>
              {finding.repeat ? <p role="alert">{copy.repeatMark}</p> : null}
            </>
          ) : (
            <>
              <p>
                {copy.food}:{' '}
                <Button variant="link" onClick={() => go(`/foods/${finding.food_id}`, setRoute)}>{finding.food}</Button>
              </p>
              <p>{copy.preparation}: {finding.preparation}</p>
              <p>{copy.value}: {finding.value}</p>
              {finding.out_of_range ? <p role="alert">{copy.outOfRange}</p> : null}
              <p>{copy.span}: {finding.span}</p>
              <p>{copy.rank}: {labelOf(finding.rank)}</p>
              <p>{copy.relevance}: {labelOf(finding.relevance)}</p>
              <p>
                {copy.source}:{' '}
                {finding.source_url === '' ? '' : (
                  <a href={finding.source_url}>{finding.source_url}</a>
                )}
              </p>
              <p>{copy.host}: {finding.source_host}</p>
              <p>{copy.catalogGi}: {finding.catalog_gi === '' ? copy.emptyValue : finding.catalog_gi}</p>
              <p>{copy.sourceFood}: {finding.source_food === undefined || finding.source_food === '' ? copy.emptyValue : finding.source_food}</p>
              <p>{copy.catalogValue}: {finding.catalog_value === undefined || finding.catalog_value === '' ? copy.emptyValue : finding.catalog_value}</p>
              <p>{copy.confront}: {finding.confront === undefined || finding.confront === '' ? copy.emptyValue : labelOf(finding.confront)}</p>
              <p>{copy.derivedValue}: {finding.derived_value === undefined || finding.derived_value === '' ? copy.emptyValue : finding.derived_value}</p>
              <p>{copy.band}: {finding.band === undefined || finding.band === '' ? copy.emptyValue : labelOf(finding.band)}</p>
              <p>{copy.indexClass}: {finding.index_class === undefined || finding.index_class === '' ? copy.emptyValue : finding.index_class}</p>
              <p>{copy.portionGrams}: {finding.portion_grams === undefined || finding.portion_grams === '' ? copy.emptyValue : finding.portion_grams}</p>
              <p>{copy.availableCho}: {finding.available_cho === undefined || finding.available_cho === '' ? copy.emptyValue : finding.available_cho}</p>
              <p>{copy.glycemicLoad}: {finding.glycemic_load === undefined || finding.glycemic_load === '' ? copy.emptyValue : finding.glycemic_load}</p>
              {finding.glycemic_load !== undefined && finding.glycemic_load !== '' && finding.available_cho !== undefined && finding.available_cho !== '' ? (
                <p>{finding.reason === 'load-mismatch' ? copy.loadDiffers : copy.loadAgrees}</p>
              ) : null}
            </>
          )}
          <p>{copy.flag}: {finding.flag === '' ? copy.notJudged : `${labelOf(finding.flag)} ${labelOf(finding.reason)}`}</p>
          <p>{copy.state}: {labelOf(finding.state)}</p>
        </div>
      </Panel>
      {finding.state === 'pending' ? (
        <Panel title={copy.action}>
          <div className="grid gap-4">
            {finding.reason === 'encyclopedia' || finding.flag === 'encyclopedia' ? (
              <p role="alert">{copy.encyclopediaApproveRefused}</p>
            ) : (
              <Button onClick={() => setApproveOpen(true)}>{copy.approve}</Button>
            )}
            <div className="grid gap-2">
              <Label htmlFor="reason">{copy.reason}</Label>
              <Textarea id="reason" value={reason} onChange={(event) => setReason(event.target.value)} />
            </div>
            <Button variant="destructive" onClick={() => setRejectOpen(true)}>{copy.reject}</Button>
          </div>
        </Panel>
      ) : null}
      <ConfirmDialog
        open={approveOpen}
        title={copy.approveTitle}
        confirmLabel={copy.approve}
        lang="pt"
        onCancel={() => setApproveOpen(false)}
        onConfirm={() => {
          setApproveOpen(false);
          decide('approve');
        }}
      />
      <ConfirmDialog
        open={rejectOpen}
        title={copy.rejectTitle}
        confirmLabel={copy.reject}
        destructive
        lang="pt"
        onCancel={() => setRejectOpen(false)}
        onConfirm={() => {
          setRejectOpen(false);
          decide('reject');
        }}
      />
    </div>
  );
}

function SourcesView({
  snap, csrf, onSnap, setError,
}: {
  snap: Snapshot;
  csrf: string;
  onSnap: (snap: Snapshot) => void;
  setError: (error: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [searchPage, setSearchPage] = useState(0);
  const [findingPage, setFindingPage] = useState(0);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purgeCount, setPurgeCount] = useState(snap.encyclopedia_sources);
  const needle = query.trim().toLowerCase();
  const searchRows = snap.crawl_sources.filter((source) => needle === '' || source.url.toLowerCase().includes(needle));
  const findingRows = snap.sources.filter((source) => (
    (source.url !== '' || source.host !== '') && (needle === '' || source.url.toLowerCase().includes(needle))
  ));
  const searchSlice = new ListPage(searchRows, searchPage).slice();
  const findingSlice = new ListPage(findingRows, findingPage).slice();
  return (
    <div className="grid gap-4">
      <PageHeader title={copy.sources} description={copy.sourcesLead} />
      <Panel title={copy.purgeEncyclopedia}>
        <p>{copy.purgeEncyclopediaLead}</p>
        <p>{copy.encyclopediaPurgeCount}: {snap.encyclopedia_sources}</p>
        <Button
          variant="destructive"
          disabled={snap.encyclopedia_sources === 0}
          onClick={() => {
            void api.encyclopediaCount('purge').then((count) => {
              setPurgeCount(count);
              setPurgeOpen(true);
            }).catch((caught: unknown) => {
              setError(caught instanceof Error ? caught.message : copy.jobRefused);
            });
          }}
        >
          {copy.purgeEncyclopedia}
        </Button>
      </Panel>
      <SearchField
        id="source-search"
        label={copy.searchUrl}
        value={query}
        onChange={(value) => {
          setQuery(value);
          setSearchPage(0);
          setFindingPage(0);
        }}
      />
      <Panel title={copy.searchSources}>
        {searchRows.length === 0 ? <p>{copy.noSearchSources}</p> : (
          <>
            <SourceGroups
              rows={searchSlice.rows}
              columns={[copy.url, copy.state]}
              rowKey={(source) => `${source.host}-${source.url}`}
              cells={(source) => (
                <>
                  <TD>{source.url}</TD>
                  <TD>{source.not_food ? copy.notFood : ''}</TD>
                </>
              )}
            />
            <ListPager slice={searchSlice} onPage={setSearchPage} />
          </>
        )}
      </Panel>
      <Panel title={copy.sourcesPanel}>
        {findingRows.length === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <SourceGroups
              rows={findingSlice.rows}
              columns={[copy.url, copy.findings, copy.key]}
              rowKey={(source) => source.key}
              cells={(source) => (
                <>
                  <TD>{source.url}</TD>
                  <TD>{source.count}</TD>
                  <TD>{source.key}</TD>
                </>
              )}
            />
            <ListPager slice={findingSlice} onPage={setFindingPage} />
          </>
        )}
      </Panel>
      <ConfirmDialog
        open={purgeOpen}
        title={`${copy.purgeEncyclopediaTitle}: ${purgeCount}`}
        confirmLabel={copy.purgeEncyclopedia}
        destructive
        lang="pt"
        onCancel={() => setPurgeOpen(false)}
        onConfirm={() => {
          setPurgeOpen(false);
          void api.encyclopediaWrite('purge', csrf).then((next) => {
            onSnap(normalizeSnap(next));
            setError('');
          }).catch((caught: unknown) => {
            setError(caught instanceof Error ? caught.message : copy.jobRefused);
          });
        }}
      />
    </div>
  );
}

function FoodView({
  snap, id, askJob, setRoute,
}: {
  snap: Snapshot;
  id: string;
  askJob: (ask: JobAsk) => void;
  setRoute: (route: Route) => void;
}) {
  const food = snap.foods.find((row) => row.id === id) ?? {
    id, name: '', confirmed: false, glycemic_index: '',
  };
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<Finding[]>([]);
  const [total, setTotal] = useState(0);
  const run = completeBuild(snap);
  const name = food.name === '' ? id : food.name;
  useEffect(() => {
    void api.findings({
      food: id, family: 'gi', offset: String(page * 50), limit: '50',
    }).then((result) => {
      setItems(result.rows.map(emptyFinding));
      setTotal(result.total);
    }).catch(() => {
      setItems([]);
      setTotal(0);
    });
  }, [id, page, snap.findings]);
  const slice = pageSlice(items, page, total);
  return (
    <div className="grid gap-4">
      <PageHeader title={`${copy.food} ${name}`} description={copy.foodLead} />
      {food.confirmed ? <p>{copy.confirmed}</p> : null}
      <Panel title={copy.action}>
        <div className="flex flex-wrap gap-4">
          <ActionButton
            label={copy.search}
            reason={copy.noCompleteBuild}
            disabled={run === ''}
            variant="secondary"
            onClick={() => askJob({ title: `${copy.search} ${name}`, fields: { action: 'search', run, query: id } })}
          />
          <ActionButton
            label={copy.lookup}
            reason={copy.noCompleteBuild}
            disabled={run === ''}
            variant="secondary"
            onClick={() => askJob({
              title: `${copy.lookup} ${name}`,
              fields: {
                action: 'lookup', run, product: id, field: 'glycemic_index',
              },
            })}
          />
        </div>
      </Panel>
      <Panel title={copy.findings}>
        {items.length === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.value}</TH>
                  <TH>{copy.rank}</TH>
                  <TH>{copy.state}</TH>
                  <TH>{copy.relevance}</TH>
                  <TH>{copy.source}</TH>
                </TR>
              </THead>
              <TBody>
                {slice.rows.map((finding) => (
                  <TR key={finding.finding_id}>
                    <TD>
                      <Button variant="link" onClick={() => go(`/findings/${finding.finding_id}`, setRoute)}>
                        {finding.value}
                      </Button>
                      {finding.out_of_range ? ` ${copy.outOfRange}` : ''}
                    </TD>
                    <TD>{labelOf(finding.rank)}</TD>
                    <TD>
                      <StatusBadge tone={findingTone(finding.state)}>
                        {labelOf(finding.state)}
                      </StatusBadge>
                    </TD>
                    <TD>{labelOf(finding.relevance)}</TD>
                    <TD>{finding.source_url}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <ListPager slice={slice} onPage={setPage} />
          </>
        )}
      </Panel>
    </div>
  );
}

function JobsView({
  snap, askJob, setRoute,
}: {
  snap: Snapshot;
  askJob: (ask: JobAsk) => void;
  setRoute: (route: Route) => void;
}) {
  const exportReady = snap.export !== '';
  const buildRun = completeBuild(snap);
  const collectInputs = snap.collect_inputs ?? [];
  const releases = snap.releases ?? [];
  const [foodQuery, setFoodQuery] = useState('');
  const [foodPage, setFoodPage] = useState(0);
  const [jobPage, setJobPage] = useState(0);
  const [runPage, setRunPage] = useState(0);
  const foods = snap.foods.filter((food) => {
    const name = food.name === '' ? food.id : food.name;
    return foodQuery.trim() === '' || name.toLowerCase().includes(foodQuery.trim().toLowerCase());
  });
  const foodSlice = new ListPage(foods, foodPage).slice();
  const jobSlice = new ListPage(snap.jobs, jobPage).slice();
  const runSlice = new ListPage(snap.runs, runPage).slice();
  return (
    <div className="grid gap-4">
      <PageHeader title={copy.jobs} description={copy.jobsLead} />
      <Panel title={exportReady ? copy.exportLoaded : copy.exportMissing}>
        <div className="flex flex-wrap gap-2">
          <p className="w-full text-sm text-muted">{exportReady ? snap.export : copy.exportMissing}</p>
          <ActionButton
            label={copy.build}
            reason={copy.noExport}
            disabled={!exportReady}
            variant="secondary"
            onClick={() => askJob({ title: copy.build, fields: { action: 'build' } })}
          />
        </div>
      </Panel>
      <Panel title={copy.runsPanel}>
        {snap.runs.length === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.run}</TH>
                  <TH>{copy.kind}</TH>
                  <TH>{copy.action}</TH>
                </TR>
              </THead>
              <TBody>
                {runSlice.rows.map((run) => (
                  <TR key={run.id}>
                    <TD>{runTitle(run.kind, run.started)}</TD>
                    <TD>{labelOf(run.kind)}</TD>
                    <TD><RunActions run={run} askJob={askJob} /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <ListPager slice={runSlice} onPage={setRunPage} />
          </>
        )}
      </Panel>
      <Panel title={copy.foodsPanel}>
        <SearchField
          id="food-search"
          label={copy.searchFoods}
          value={foodQuery}
          onChange={(value) => {
            setFoodQuery(value);
            setFoodPage(0);
          }}
        />
        {foods.length === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.food}</TH>
                  <TH>{copy.action}</TH>
                </TR>
              </THead>
              <TBody>
                {foodSlice.rows.map((food) => {
                  const name = food.name === '' ? food.id : food.name;
                  return (
                    <TR key={food.id}>
                      <TD>
                        <Button variant="link" onClick={() => go(`/foods/${food.id}`, setRoute)}>{name}</Button>
                      </TD>
                      <TD>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={buildRun === ''}
                            onClick={() => askJob({ title: `${copy.search} ${name}`, fields: { action: 'search', run: buildRun, query: food.id } })}
                          >
                            {copy.search}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={buildRun === ''}
                            onClick={() => askJob({
                              title: `${copy.lookup} ${name}`,
                              fields: {
                                action: 'lookup',
                                run: buildRun,
                                product: food.id,
                                field: 'glycemic_index',
                              },
                            })}
                          >
                            {copy.lookup}
                          </Button>
                        </div>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
            <ListPager slice={foodSlice} onPage={setFoodPage} />
          </>
        )}
        {buildRun === '' ? <p className="text-sm text-muted">{copy.noCompleteBuild}</p> : null}
      </Panel>
      <Panel title={copy.collect}>
        {collectInputs.length === 0 ? (
          <div className="grid gap-2">
            <p className="text-sm text-muted">{copy.collectMissing}</p>
            <Button variant="secondary" disabled>{copy.collect}</Button>
          </div>
        ) : (
          <ul className="grid gap-2">
            {collectInputs.map((input) => (
              <li key={input} className="flex flex-wrap items-center gap-2">
                <span className="text-sm">{copy.collect}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => askJob({ title: copy.collect, fields: { action: 'collect', input } })}
                >
                  {copy.collect}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={copy.restore}>
        {releases.length === 0 ? (
          <div className="grid gap-2">
            <p className="text-sm text-muted">{copy.restoreMissing}</p>
            <Button variant="secondary" disabled>{copy.restore}</Button>
          </div>
        ) : (
          <ul className="grid gap-2">
            {releases.map((release, index) => (
              <li key={release} className="flex flex-wrap items-center gap-2">
                <span className="text-sm">{copy.lakeRelease} {index + 1}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => askJob({ title: copy.restore, fields: { action: 'restore', copy: release } })}
                >
                  {copy.restore}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={copy.orphanWorkers}>
        <p>{copy.orphanWorkerLead}</p>
        {snap.orphan_jobs.length === 0 ? <p>{copy.noOrphanWorkers}</p> : (
          <Table>
            <THead>
              <TR>
                <TH>{copy.job}</TH>
                <TH>{copy.action}</TH>
                <TH>{copy.status}</TH>
              </TR>
            </THead>
            <TBody>
              {snap.orphan_jobs.map((job) => (
                <TR key={job.id}>
                  <TD>{job.id}</TD>
                  <TD>{labelOf(job.action)}</TD>
                  <TD>{labelOf(job.status)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Panel>
      <Panel title={copy.jobsPanel}>
        {snap.jobs.length === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.action}</TH>
                  <TH>{copy.status}</TH>
                  <TH>{copy.started}</TH>
                  <TH>{copy.finished}</TH>
                  <TH>{copy.failure}</TH>
                </TR>
              </THead>
              <TBody>
                {jobSlice.rows.map((job) => (
                  <TR key={job.id}>
                    <TD>{labelOf(job.action)}</TD>
                    <TD>
                      <StatusBadge tone={jobTone(job.status)}>
                        {labelOf(job.status)}
                      </StatusBadge>
                    </TD>
                    <TD>{job.started === '' ? copy.emptyValue : new Date(job.started).toLocaleString('pt-BR')}</TD>
                    <TD>{job.finished === '' ? copy.emptyValue : new Date(job.finished).toLocaleString('pt-BR')}</TD>
                    <TD>{job.error === '' ? '' : errorOf(job.error)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <ListPager slice={jobSlice} onPage={setJobPage} />
          </>
        )}
      </Panel>
    </div>
  );
}

function EvidenceView({
  snap, setRoute,
}: {
  snap: Snapshot;
  setRoute: (route: Route) => void;
}) {
  const [page, setPage] = useState(0);
  const slice = new ListPage(snap.evidence, page).slice();
  return (
    <div className="grid gap-4">
      <PageHeader title={copy.evidence} description={copy.evidenceLead} />
      <Panel title={copy.evidencePanel}>
        {snap.evidence.length === 0 ? <p>{copy.emptyList}</p> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{copy.family}</TH>
                  <TH>{copy.record}</TH>
                  <TH>{copy.proposal}</TH>
                  <TH>{copy.source}</TH>
                  <TH>{copy.span}</TH>
                  <TH>{copy.operator}</TH>
                  <TH>{copy.decidedAt}</TH>
                  <TH>{copy.openFinding}</TH>
                </TR>
              </THead>
              <TBody>
                {slice.rows.map((row) => {
                  const family = String(row.family ?? 'gi');
                  const record = String(row.record ?? row.food ?? '');
                  const proposal = String(row.proposed || row.value || '');
                  const id = String(row.finding_id ?? '');
                  return (
                    <TR key={id}>
                      <TD>{findingFamily(family)}</TD>
                      <TD>{record}</TD>
                      <TD>{proposal}</TD>
                      <TD>{String(row.source_url ?? '')}</TD>
                      <TD>{String(row.span ?? '')}</TD>
                      <TD>{String(row.operator ?? '')}</TD>
                      <TD>{String(row.at ?? '')}</TD>
                      <TD>
                        <Button variant="link" onClick={() => go(`/findings/${id}`, setRoute)}>
                          {copy.openFinding}
                        </Button>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
            <ListPager slice={slice} onPage={setPage} />
          </>
        )}
      </Panel>
    </div>
  );
}

function SessionView({ error, onSignIn }: { error: string; onSignIn: (secret: string) => void }) {
  const [secret, setSecret] = useState('');
  return (
    <AuthLayout
      brand={<Logo suffix="lake" />}
      aside={<p className="max-w-sm text-sm text-muted">{copy.signInLead}</p>}
    >
      <main id="main" className="grid gap-4">
        <PageHeader title={copy.signIn} description={copy.signInLead} />
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <div className="grid gap-3">
          <Label htmlFor="secret">{copy.secret}</Label>
          <Input
            id="secret"
            name="secret"
            type="password"
            autoComplete="current-password"
            required
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
          />
          <Button onClick={() => onSignIn(secret)}>{copy.open}</Button>
        </div>
      </main>
    </AuthLayout>
  );
}

export function App() {
  const [signed, setSigned] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [csrf, setCsrf] = useState('');
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');
  const [route, setRoute] = useState<Route>(readRoute);
  const [jobAsk, setJobAsk] = useState<JobAsk | null>(null);

  useEffect(() => {
    const onPop = () => setRoute(readRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    void api.snapshot().then((next) => {
      if (next === null) {
        setSigned(false);
        setRestoring(false);
        return;
      }
      setSnap(normalizeSnap(next));
      setCsrf(next.csrf);
      setSigned(true);
      setRestoring(false);
    }).catch(() => {
      setSigned(false);
      setRestoring(false);
    });
  }, []);

  useEffect(() => {
    if (!signed) {
      return undefined;
    }
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${proto}://${window.location.host}/ws`);
    socket.addEventListener('message', (event) => {
      const next = JSON.parse(String(event.data)) as Snapshot;
      setSnap(normalizeSnap(next));
      setCsrf(next.csrf);
    });
    return () => socket.close();
  }, [signed]);

  const [loadedFinding, setLoadedFinding] = useState<Finding | undefined>(undefined);
  const finding = useMemo(() => {
    if (snap === null || route.name !== 'finding') {
      return undefined;
    }
    return snap.findings.find((row) => row.finding_id === route.id) ?? loadedFinding;
  }, [loadedFinding, route, snap]);
  useEffect(() => {
    if (route.name !== 'finding') {
      setLoadedFinding(undefined);
      return undefined;
    }
    const fromSnap = snap?.findings.find((row) => row.finding_id === route.id);
    if (fromSnap !== undefined) {
      setLoadedFinding(fromSnap);
      return undefined;
    }
    let cancelled = false;
    void api.finding(route.id).then((row) => {
      if (!cancelled) {
        setLoadedFinding(emptyFinding(row));
      }
    }).catch(() => {
      if (!cancelled) {
        setLoadedFinding(undefined);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [route, snap]);

  if (restoring) {
    return (
      <main id="main" className="grid gap-4 p-6">
        <p>{copy.restoring}</p>
      </main>
    );
  }

  if (!signed || snap === null) {
    return (
      <SessionView
        error={error}
        onSignIn={(secret) => {
          void api.session(secret).then(async (token) => {
            setCsrf(token);
            const next = await api.snapshot();
            if (next === null) {
              setError(copy.sessionRequired);
              return;
            }
            setSnap(normalizeSnap(next));
            setSigned(true);
            setError('');
          }).catch(() => setError(copy.secretRefused));
        }}
      />
    );
  }

  const askJob = (ask: JobAsk) => setJobAsk(ask);

  let body: ReactNode = (
    <PanelView snap={snap} askJob={askJob} setRoute={setRoute} setError={setError} />
  );
  if (route.name === 'runs') {
    body = <RunsView snap={snap} askJob={askJob} />;
  }
  if (route.name === 'rows') {
    body = <RowsView setError={setError} />;
  }
  if (route.name === 'findings') {
    body = (
      <FindingsView
        snap={snap}
        csrf={csrf}
        onSnap={setSnap}
        setError={setError}
        setRoute={setRoute}
      />
    );
  }
  if (route.name === 'finding') {
    body = (
      <FindingView
        finding={finding}
        snap={snap}
        csrf={csrf}
        onSnap={setSnap}
        setError={setError}
        setRoute={setRoute}
      />
    );
  }
  if (route.name === 'sources') {
    body = (
      <SourcesView
        snap={snap}
        csrf={csrf}
        onSnap={setSnap}
        setError={setError}
      />
    );
  }
  if (route.name === 'food') {
    body = (
      <FoodView
        snap={snap}
        id={route.id}
        askJob={askJob}
        setRoute={setRoute}
      />
    );
  }
  if (route.name === 'jobs') body = <JobsView snap={snap} askJob={askJob} setRoute={setRoute} />;
  if (route.name === 'evidence') body = <EvidenceView snap={snap} setRoute={setRoute} />;
  if (route.name.startsWith('catalog')) {
    body = <CatalogView route={route} snap={snap} go={(path) => go(path, setRoute)} />;
  }

  return (
    <Shell route={route} snap={snap} error={error} setRoute={setRoute} askJob={askJob}>
      {body}
      <ConfirmDialog
        open={jobAsk !== null}
        title={jobAsk?.title ?? copy.jobs}
        confirmLabel={jobAsk?.title ?? copy.jobs}
        lang="pt"
        onCancel={() => setJobAsk(null)}
        onConfirm={() => {
          if (jobAsk === null) return;
          if (jobAsk.fields.action === 'stop') {
            void api.stopCrawl(csrf).then((next) => {
              setSnap(normalizeSnap(next));
              setError('');
            }).catch((caught: unknown) => {
              setError(caught instanceof Error ? caught.message : copy.jobRefused);
            });
          } else {
            startJob(csrf, jobAsk.fields, setSnap, setError);
          }
          setJobAsk(null);
        }}
      />
    </Shell>
  );
}
