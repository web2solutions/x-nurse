import { useEffect, useState, type ReactNode } from 'react';
import {
  Button, PageHeader, Panel, Progress, StatCard, Table, TBody, TD, TH, THead, TR,
} from '@x-nurse/ui';
import { LakeApi } from './api';
import {
  copy, familyName, fieldLabel, humanValue, labelOf, releaseTitle, runTitle,
} from './copy';
import { ListPager } from './list-controls';
import ListPage from './list-page';
import type {
  CatalogOverview, CatalogPage, CatalogRelease, CatalogRun, Route, Snapshot,
} from './types';

const api = new LakeApi();
const pageSize = 50;

function cell(value: unknown): string {
  if (typeof value === 'string' && value !== '') {
    const labeled = labelOf(value);
    if (labeled !== value) {
      return labeled;
    }
    const named = fieldLabel(value);
    if (named !== value) {
      return named;
    }
  }
  return humanValue(value);
}

function seedRows(body: string): Array<Record<string, unknown>> | null {
  try {
    const parsed: unknown = JSON.parse(body);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return null;
    }
    const rows = parsed.filter((item): item is Record<string, unknown> => (
      typeof item === 'object' && item !== null && !Array.isArray(item)
    ));
    return rows.length === parsed.length ? rows : null;
  } catch {
    return null;
  }
}

function BackButton({ onClick }: { onClick: () => void }) {
  return <Button variant="secondary" onClick={onClick}>{copy.back}</Button>;
}

function rowName(row: Record<string, unknown>): string {
  const keys = ['name_pt', 'name', 'name_en', 'title', 'alias'];
  const found = keys.map((key) => row[key]).find((value) => typeof value === 'string' && value !== '');
  if (typeof found === 'string') {
    return found;
  }
  return '';
}

function SourceLine({ label, value }: { label: string; value: string }) {
  return <p className="text-sm text-muted">{label} {value}</p>;
}

function namedRun(snap: Snapshot, id: string): string {
  const run = snap.runs.find((row) => row.id === id);
  if (run === undefined) {
    return copy.lakeBuild;
  }
  return runTitle(run.kind, run.started);
}

function orderedFamilies(families: CatalogOverview['families']): CatalogOverview['families'] {
  return [...families].sort((left, right) => {
    if (left.count === right.count) {
      return familyName(left.name).localeCompare(familyName(right.name), 'pt-BR');
    }
    return right.count - left.count;
  });
}

function FamilyTable({
  families, onOpen,
}: {
  families: CatalogOverview['families'];
  onOpen: (name: string) => void;
}) {
  return (
    <Table>
      <THead>
        <TR>
          <TH>{copy.family}</TH>
          <TH>{copy.rows}</TH>
          <TH>{copy.openFamily}</TH>
        </TR>
      </THead>
      <TBody>
        {orderedFamilies(families).map((family) => (
          <TR key={family.name}>
            <TD>{familyName(family.name)}</TD>
            <TD>{family.count}</TD>
            <TD>
              <Button onClick={() => onOpen(family.name)}>{familyName(family.name)}</Button>
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

function RecordView({ record }: { record: Record<string, unknown> }) {
  return (
    <Table>
      <THead>
        <TR>
          <TH>{copy.field}</TH>
          <TH>{copy.value}</TH>
        </TR>
      </THead>
      <TBody>
        {Object.entries(record).map(([key, value]) => (
          <TR key={key}>
            <TD>{fieldLabel(key)}</TD>
            <TD>{cell(value)}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

function PageTable({
  page, fact, onOpen,
}: {
  page: CatalogPage;
  fact: boolean;
  onOpen: (index: number) => void;
}) {
  if (page.total === 0) {
    return <p>{copy.emptyFamily}</p>;
  }
  return (
    <Table>
      <THead>
        <TR>
          {fact ? (
            <>
              <TH>{copy.identity}</TH>
              <TH>{copy.name}</TH>
              <TH>{copy.field}</TH>
              <TH>{copy.value}</TH>
              <TH>{copy.source}</TH>
              <TH>{copy.span}</TH>
              <TH>{copy.state}</TH>
            </>
          ) : (
            <>
              <TH>{copy.identity}</TH>
              <TH>{copy.name}</TH>
            </>
          )}
          <TH>{copy.openRow}</TH>
        </TR>
      </THead>
      <TBody>
        {page.rows.map((row, index) => {
          const absolute = page.offset + index;
          return (
            <TR key={absolute}>
              {fact ? (
                <>
                  <TD>{cell(row.id ?? row.food_id)}</TD>
                  <TD>{cell(row.record_name)}</TD>
                  <TD>{fieldLabel(String(row.field ?? ''))}</TD>
                  <TD>{cell(row.value)}</TD>
                  <TD>{cell(row.source)}</TD>
                  <TD>{cell(row.span)}</TD>
                  <TD>{labelOf(String(row.state ?? ''))}</TD>
                </>
              ) : (
                <>
                  <TD>{cell(row.id)}</TD>
                  <TD>{rowName(row)}</TD>
                </>
              )}
              <TD>
                <Button variant="link" onClick={() => onOpen(absolute)}>{copy.openRow}</Button>
              </TD>
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
}

function PagedGapPanel<T>({
  title, rows, columns, rowKey, cells,
}: {
  title: string;
  rows: readonly T[];
  columns: readonly string[];
  rowKey: (row: T) => string;
  cells: (row: T) => ReactNode;
}) {
  const [page, setPage] = useState(0);
  const slice = new ListPage(rows, page).slice();
  if (rows.length === 0) {
    return (
      <Panel title={title}>
        <p>{copy.emptyList}</p>
      </Panel>
    );
  }
  return (
    <Panel title={title}>
      <Table>
        <THead>
          <TR>
            {columns.map((column) => (
              <TH key={column}>{column}</TH>
            ))}
          </TR>
        </THead>
        <TBody>
          {slice.rows.map((row) => (
            <TR key={rowKey(row)}>{cells(row)}</TR>
          ))}
        </TBody>
      </Table>
      <ListPager slice={slice} onPage={setPage} />
    </Panel>
  );
}

function Pager({
  page, onPage,
}: {
  page: CatalogPage;
  onPage: (offset: number) => void;
}) {
  if (page.total <= pageSize) {
    return null;
  }
  return (
    <div className="flex gap-2">
      <Button
        variant="secondary"
        disabled={page.offset === 0}
        onClick={() => onPage(Math.max(0, page.offset - pageSize))}
      >
        {copy.previousPage}
      </Button>
      <Button
        variant="secondary"
        disabled={page.offset + page.rows.length >= page.total}
        onClick={() => onPage(page.offset + pageSize)}
      >
        {copy.nextPage}
      </Button>
    </div>
  );
}

export function CatalogView({
  route, snap, go,
}: {
  route: Route;
  snap: Snapshot;
  go: (path: string) => void;
}) {
  const [error, setError] = useState('');
  const [overview, setOverview] = useState<CatalogOverview | null>(null);
  const [run, setRun] = useState<CatalogRun | null>(null);
  const [release, setRelease] = useState<CatalogRelease | null>(null);
  const [page, setPage] = useState<CatalogPage | null>(null);
  const [record, setRecord] = useState<Record<string, unknown> | null>(null);
  const [seedBody, setSeedBody] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    setOffset(0);
  }, [route]);

  useEffect(() => {
    let cancelled = false;
    const fail = (caught: unknown) => {
      if (cancelled) {
        return;
      }
      const message = caught instanceof Error ? caught.message : '';
      setError(message.includes('customer zone') ? copy.customerZone : message);
    };
    setError('');
    setOverview(null);
    setRun(null);
    setRelease(null);
    setPage(null);
    setRecord(null);
    setSeedBody('');
    setSourceName('');
    const load = async () => {
      if (route.name === 'catalog') {
        const next = await api.catalog();
        if (!cancelled) setOverview(next);
        return;
      }
      if (route.name === 'catalog-run') {
        const next = await api.catalogRun(route.id);
        if (!cancelled) setRun(next);
        return;
      }
      if (route.name === 'catalog-release') {
        const next = await api.catalogRelease(route.id);
        if (!cancelled) setRelease(next);
        return;
      }
      if (route.name === 'catalog-seed') {
        const next = await api.catalogSeed(route.id, route.seed);
        if (!cancelled) setSeedBody(next.body);
        return;
      }
      if (route.name === 'catalog-export') {
        if (route.row !== undefined) {
          const [next, overviewNow] = await Promise.all([
            api.catalogRow(`/api/catalog/export/${route.family}/${route.row}`),
            api.catalog(),
          ]);
          if (!cancelled) {
            setRecord(next);
            setSourceName(overviewNow.export);
          }
          return;
        }
        const next = await api.catalogPage(`/api/catalog/export/${route.family}?offset=${offset}&limit=${pageSize}`);
        if (!cancelled) setPage(next);
        return;
      }
      if (route.name === 'catalog-bronze') {
        if (route.row !== undefined) {
          const next = await api.catalogRow(`/api/catalog/run/${route.id}/bronze/${route.family}/${route.row}`);
          if (!cancelled) setRecord(next);
          return;
        }
        const next = await api.catalogPage(`/api/catalog/run/${route.id}/bronze/${route.family}?offset=${offset}&limit=${pageSize}`);
        if (!cancelled) setPage(next);
        return;
      }
      if (route.name === 'catalog-silver') {
        if (route.row !== undefined) {
          const next = await api.catalogRow(`/api/catalog/run/${route.id}/silver/${route.row}`);
          if (!cancelled) setRecord(next);
          return;
        }
        const next = await api.catalogPage(`/api/catalog/run/${route.id}/silver?offset=${offset}&limit=${pageSize}`);
        if (!cancelled) setPage(next);
        return;
      }
      if (route.name === 'catalog-quality') {
        if (route.row !== undefined) {
          const next = await api.catalogRow(`/api/catalog/run/${route.id}/quality/${route.row}`);
          if (!cancelled) setRecord(next);
          return;
        }
        const next = await api.catalogPage(`/api/catalog/run/${route.id}/quality?offset=${offset}&limit=${pageSize}`);
        if (!cancelled) setPage(next);
        return;
      }
      if (route.name === 'catalog-gold') {
        if (route.row !== undefined) {
          const next = await api.catalogRow(`/api/catalog/release/${route.id}/gold/${route.row}`);
          if (!cancelled) setRecord(next);
          return;
        }
        const next = await api.catalogPage(`/api/catalog/release/${route.id}/gold?offset=${offset}&limit=${pageSize}`);
        if (!cancelled) setPage(next);
      }
    };
    void load().catch(fail);
    return () => {
      cancelled = true;
    };
  }, [route, offset]);

  if (error !== '') {
    return <p role="alert">{error}</p>;
  }

  if (route.name === 'catalog') {
    if (overview === null) {
      return (
        <>
          <PageHeader title={copy.data} description={copy.readingExport} />
        </>
      );
    }
    const withRows = overview.families.filter((family) => family.count > 0).length;
    const empty = overview.families.length - withRows;
    return (
      <div className="grid gap-4">
        <PageHeader title={copy.data} description={copy.dataLead} />
        <SourceLine label={copy.readingExport} value={overview.export === '' ? copy.exportMissing : overview.export} />
        <div className="grid gap-3 md:grid-cols-2">
          <StatCard label={copy.familiesWithRows} value={String(withRows)} tone="success" />
          <StatCard label={copy.familiesEmpty} value={String(empty)} tone="accent" />
        </div>
        <Panel title={copy.catalogChart}>
          <div className="grid gap-3">
            {overview.families.length === 0 ? <p>{copy.emptyChart}</p> : (
              <>
                <p className="text-sm">{copy.familiesWithRows}: {withRows}</p>
                <Progress
                  value={Math.round((withRows / overview.families.length) * 100)}
                  tone="success"
                  label={copy.familiesWithRows}
                />
                <p className="text-sm">{copy.familiesEmpty}: {empty}</p>
                <Progress
                  value={Math.round((empty / overview.families.length) * 100)}
                  tone="accent"
                  label={copy.familiesEmpty}
                />
              </>
            )}
          </div>
        </Panel>
        <Panel title={copy.exportName}>
          <FamilyTable families={overview.families} onOpen={(name) => go(`/dados/export/${name}`)} />
        </Panel>
        <PagedGapPanel
          title={copy.giGaps}
          rows={snap.gi_gaps}
          columns={[copy.food, copy.field, copy.gapReason]}
          rowKey={(gap) => `${gap.food}-${gap.field}-${gap.reason}`}
          cells={(gap) => (
            <>
              <TD>{gap.food}</TD>
              <TD>{fieldLabel(gap.field)}</TD>
              <TD>{labelOf(gap.reason)}</TD>
            </>
          )}
        />
        <PagedGapPanel
          title={copy.languageGaps}
          rows={snap.translate_gaps}
          columns={[copy.family, copy.record, copy.field, copy.sourceLang, copy.targetLang]}
          rowKey={(gap) => `${gap.family}-${gap.record}-${gap.field}-${gap.target_lang}`}
          cells={(gap) => (
            <>
              <TD>{familyName(gap.family)}</TD>
              <TD>{gap.record}</TD>
              <TD>{fieldLabel(gap.field)}</TD>
              <TD>{labelOf(gap.source_lang)}</TD>
              <TD>{labelOf(gap.target_lang)}</TD>
            </>
          )}
        />
        <PagedGapPanel
          title={copy.otherGaps}
          rows={snap.catalog_gaps.filter((gap) => gap.field !== 'glycemic_index')}
          columns={[copy.domain, copy.record, copy.field, copy.state]}
          rowKey={(gap) => `${gap.domain}-${gap.record}-${gap.field}-${gap.state}`}
          cells={(gap) => (
            <>
              <TD>{gap.domain}</TD>
              <TD>{gap.record}</TD>
              <TD>{fieldLabel(gap.field)}</TD>
              <TD>{labelOf(gap.state)}</TD>
            </>
          )}
        />
        <Panel title={copy.runsPanel}>
          {overview.runs.length === 0 ? <p>{copy.noCompleteRun}</p> : (
            <ul className="grid gap-2">
              {overview.runs.map((id) => {
                const title = namedRun(snap, id);
                return (
                  <li key={id}>
                    <Button variant="link" onClick={() => go(`/dados/run/${id}`)}>{title}</Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <Panel title={copy.gold}>
          {overview.releases.length === 0 ? <p>{copy.noRelease}</p> : (
            <ul className="grid gap-2">
              {overview.releases.map((item, index) => (
                <li key={item.id}>
                  <Button variant="link" onClick={() => go(`/dados/release/${item.id}`)}>
                    {releaseTitle(item.written, index)}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    );
  }

  if (route.name === 'catalog-run') {
    if (run === null) {
      return <PageHeader title={copy.data} />;
    }
    return (
      <div className="grid gap-4">
        <PageHeader title={copy.data} description={copy.dataLead} />
        <BackButton onClick={() => go('/dados')} />
        <SourceLine label={copy.readingRun} value={namedRun(snap, run.id)} />
        <Panel title={copy.action}>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => go(`/dados/run/${run.id}/silver`)}>{copy.silver}</Button>
            <Button variant="secondary" onClick={() => go(`/dados/run/${run.id}/quality`)}>{copy.quality}</Button>
          </div>
        </Panel>
        <Panel title={copy.bronze}>
          <FamilyTable families={run.families} onOpen={(name) => go(`/dados/run/${run.id}/bronze/${name}`)} />
        </Panel>
      </div>
    );
  }

  if (route.name === 'catalog-release') {
    if (release === null) {
      return <PageHeader title={copy.data} />;
    }
    return (
      <div className="grid gap-4">
        <PageHeader title={copy.data} description={copy.dataLead} />
        <BackButton onClick={() => go('/dados')} />
        <SourceLine label={copy.readingRelease} value={releaseTitle(release.written, 0)} />
        <Panel title={copy.gold}>
          <Button variant="secondary" onClick={() => go(`/dados/release/${release.id}/gold`)}>{copy.gold}</Button>
        </Panel>
        <Panel title={copy.seeds}>
          <ul className="grid gap-2">
            {release.seeds.map((name) => (
              <li key={name}>
                <Button variant="link" onClick={() => go(`/dados/release/${release.id}/seed/${encodeURIComponent(name)}`)}>{name}</Button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    );
  }

  if (route.name === 'catalog-seed') {
    const rows = seedRows(seedBody);
    return (
      <div className="grid gap-4">
        <PageHeader title={copy.record} />
        <BackButton onClick={() => go(`/dados/release/${route.id}`)} />
        <SourceLine label={copy.readingRelease} value={copy.lakeRelease} />
        <Panel title={route.seed}>
          {rows === null ? <pre className="overflow-auto text-sm">{seedBody}</pre> : (
            <Table>
              <THead>
                <TR>
                  {Object.keys(rows[0] ?? {}).map((key) => (
                    <TH key={key}>{fieldLabel(key)}</TH>
                  ))}
                </TR>
              </THead>
              <TBody>
                {rows.map((row, index) => (
                  <TR key={index}>
                    {Object.keys(rows[0] ?? {}).map((key) => (
                      <TD key={key}>{humanValue(row[key])}</TD>
                    ))}
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Panel>
      </div>
    );
  }

  let sourceLabel: string = copy.readingRun;
  if (route.name === 'catalog-export') {
    sourceLabel = copy.readingExport;
  } else if (route.name === 'catalog-gold') {
    sourceLabel = copy.readingRelease;
  }
  let sourceValue = '';
  if (route.name === 'catalog-export') {
    sourceValue = page?.source ?? sourceName;
  } else if (route.name === 'catalog-gold') {
    sourceValue = copy.lakeRelease;
  } else if ('id' in route) {
    sourceValue = namedRun(snap, route.id);
  }
  let family = '';
  if (route.name === 'catalog-export' || route.name === 'catalog-bronze') {
    family = route.family;
  } else if (route.name === 'catalog-silver') {
    family = copy.silver;
  } else if (route.name === 'catalog-quality') {
    family = copy.quality;
  } else if (route.name === 'catalog-gold') {
    family = copy.gold;
  }
  const fact = route.name === 'catalog-silver' || route.name === 'catalog-gold' || route.name === 'catalog-quality';
  const openRow = (index: number) => {
    if (route.name === 'catalog-export') go(`/dados/export/${route.family}/${index}`);
    if (route.name === 'catalog-bronze') go(`/dados/run/${route.id}/bronze/${route.family}/${index}`);
    if (route.name === 'catalog-silver') go(`/dados/run/${route.id}/silver/${index}`);
    if (route.name === 'catalog-quality') go(`/dados/run/${route.id}/quality/${index}`);
    if (route.name === 'catalog-gold') go(`/dados/release/${route.id}/gold/${index}`);
  };

  const backFromRecord = () => {
    if (route.name === 'catalog-export') go(`/dados/export/${route.family}`);
    if (route.name === 'catalog-bronze') go(`/dados/run/${route.id}/bronze/${route.family}`);
    if (route.name === 'catalog-silver') go(`/dados/run/${route.id}/silver`);
    if (route.name === 'catalog-quality') go(`/dados/run/${route.id}/quality`);
    if (route.name === 'catalog-gold') go(`/dados/release/${route.id}/gold`);
  };
  const backFromList = () => {
    if (route.name === 'catalog-export') go('/dados');
    if (route.name === 'catalog-bronze' || route.name === 'catalog-silver' || route.name === 'catalog-quality') {
      go(`/dados/run/${route.id}`);
    }
    if (route.name === 'catalog-gold') go(`/dados/release/${route.id}`);
  };

  if (record !== null) {
    return (
      <div className="grid gap-4">
        <PageHeader title={copy.record} />
        <BackButton onClick={backFromRecord} />
        <SourceLine label={sourceLabel} value={sourceValue} />
        <Panel title={familyName(family) === family ? family : familyName(family)}>
          <RecordView record={record} />
        </Panel>
      </div>
    );
  }

  if (page === null) {
    return <PageHeader title={copy.data} description={sourceLabel} />;
  }

  return (
    <div className="grid gap-4">
      <PageHeader
        title={familyName(family) === family ? family : familyName(family)}
        description={route.name === 'catalog-export' ? copy.familyExportLead : copy.dataLead}
      />
      <BackButton onClick={backFromList} />
      <SourceLine label={sourceLabel} value={route.name === 'catalog-export' ? page.source : sourceValue} />
      <Panel title={familyName(family) === family ? family : familyName(family)}>
        <PageTable page={page} fact={fact} onOpen={openRow} />
        <Pager page={page} onPage={setOffset} />
      </Panel>
    </div>
  );
}
