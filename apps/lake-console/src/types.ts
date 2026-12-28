export type Finding = {
  finding_id: string;
  food_id: string;
  field: string;
  value: string;
  span: string;
  source: string;
  rank: string;
  food: string;
  preparation: string;
  relevance: string;
  state: string;
  flag: string;
  reason: string;
  confirmed: boolean;
  family: string;
  record: string;
  record_id: string;
  source_url: string;
  source_host: string;
  source_lang: string;
  target_lang: string;
  source_text: string;
  proposed: string;
  catalog_gi: string;
  out_of_range: boolean;
  repeat: boolean;
  band?: string;
  index_class?: string;
  load_class?: string;
  portion_grams?: string;
  available_cho?: string;
  glycemic_load?: string;
  scientific_name?: string;
  household?: string;
  catalog_value?: string;
  confront?: string;
  derived_value?: string;
  cultivar?: boolean;
  source_food?: string;
  source_key?: string;
  class?: string;
  locator?: string;
  previous_id?: string;
  next_id?: string;
  encyclopedia?: boolean;
};

export type RunRow = {
  id: string;
  kind: string;
  complete: boolean;
  findings: number;
  gaps: number;
  pending: number;
  started: string;
};

export type CrawlProgress = {
  food: string;
  foods_done: number;
  foods_queued: number;
  pages: number;
  findings: number;
  gaps: number;
};

export type TranslateProgress = {
  record: string;
  records_done: number;
  records_queued: number;
  findings: number;
  gaps: number;
};

export type GapRow = {
  food_id: string;
  field: string;
  reason: string;
  run: string;
};

export type CatalogGap = {
  domain: string;
  record: string;
  field: string;
  state: string;
};

export type NamedGap = {
  food: string;
  field: string;
  reason: string;
};

export type TranslateGap = {
  family: string;
  record: string;
  field: string;
  source_lang: string;
  target_lang: string;
  source_text: string;
  record_id: string;
};

export type TranslateRunGap = {
  family: string;
  record: string;
  field: string;
  reason: string;
};

export type CrawlSource = {
  host: string;
  url: string;
  not_food: boolean;
};

export type SourceRow = {
  key: string;
  count: number;
  host: string;
  url: string;
};

export type FoodRow = {
  id: string;
  name: string;
  confirmed: boolean;
  glycemic_index: string;
};

export type JobRow = {
  id: string;
  action: string;
  status: string;
  pid: number;
  started: string;
  finished: string;
  error: string;
};

export type FindingGroup = {
  food_id: string;
  food: string;
  count: number;
  rank: string;
  state: string;
  flag: string;
};

export type ListPageResult<T> = {
  rows: T[];
  total: number;
  offset: number;
  limit: number;
};

export type Snapshot = {
  csrf: string;
  operator: string;
  runs: RunRow[];
  findings: Finding[];
  finding_groups: FindingGroup[];
  gaps: GapRow[];
  sources: SourceRow[];
  foods: FoodRow[];
  jobs: JobRow[];
  orphan_jobs: JobRow[];
  encyclopedia_pending: number;
  encyclopedia_sources: number;
  evidence: Array<Record<string, unknown>>;
  counts: Record<string, number>;
  live: boolean;
  export: string;
  releases: string[];
  collect_inputs: string[];
  crawl: CrawlProgress;
  crawl_job: string;
  crawl_kind: string;
  catalog_gaps: CatalogGap[];
  gi_gaps: NamedGap[];
  translate_gaps: TranslateGap[];
  translate_gap_count: number;
  crawl_sources: CrawlSource[];
  crawl_web: boolean;
  crawl_local: boolean;
  translate: TranslateProgress;
  translate_job: string;
  translator_ready: boolean;
  translate_run_gaps: TranslateRunGap[];
};

export type StoredRow = {
  kind: string;
  locator: string;
  source_key: string;
  source_host: string;
  pending_ids: string[];
  source_food: string;
  scientific_name?: string;
  glycemic_index?: string;
  index_class?: string;
  portion_grams?: string;
  available_cho?: string;
  glycemic_load?: string;
  household?: string;
  carbohydrate?: string;
  calories?: string;
  food_id?: string;
  matched: boolean;
  cultivar?: boolean;
  span?: string;
};

export type ConfrontRow = {
  food_id: string;
  field: string;
  source_value: string;
  export_value: string;
  derived_value?: string;
  result: string;
  locator: string;
  source_food?: string;
  food?: string;
  source_key?: string;
  source_host?: string;
  finding_id?: string;
  out_of_range?: boolean;
  encyclopedia?: boolean;
};

export type OriginTab = {
  key: string;
  label: string;
  pending: number;
  total: number;
  unmatched?: number;
  pending_findings?: number;
  gap?: number;
  conflict?: number;
  agree?: number;
  confirmed?: number;
};

export type FamilyTab = {
  family: string;
  pending: number;
  total: number;
};

export type FindingsTabs = {
  foods: OriginTab[];
  language: FamilyTab[];
};

export type RowsTabs = {
  gi: OriginTab[];
  cho: OriginTab[];
  confront: OriginTab[];
};

export type BulkResult = {
  done: string[];
  refused: Array<{ id: string; code: string }>;
  missing: string[];
};

export type Route =
  | { name: 'panel' }
  | { name: 'runs' }
  | { name: 'findings'; work: 'foods' | 'language'; sourceKey?: string; catalogFamily?: string; locator?: string }
  | { name: 'rows'; work: 'gi' | 'cho' | 'confront'; sourceKey?: string }
  | { name: 'finding'; id: string }
  | { name: 'sources' }
  | { name: 'jobs' }
  | { name: 'evidence' }
  | { name: 'food'; id: string }
  | { name: 'catalog' }
  | { name: 'catalog-export'; family: string; row?: string }
  | { name: 'catalog-run'; id: string }
  | { name: 'catalog-bronze'; id: string; family: string; row?: string }
  | { name: 'catalog-silver'; id: string; row?: string }
  | { name: 'catalog-quality'; id: string; row?: string }
  | { name: 'catalog-release'; id: string }
  | { name: 'catalog-gold'; id: string; row?: string }
  | { name: 'catalog-seed'; id: string; seed: string };

export type CatalogFamily = {
  name: string;
  count: number;
};

export type CatalogRelease = {
  id: string;
  seeds: string[];
  written: string;
};

export type CatalogOverview = {
  export: string;
  families: CatalogFamily[];
  runs: string[];
  releases: CatalogRelease[];
};

export type CatalogRun = {
  id: string;
  families: CatalogFamily[];
};

export type CatalogPage = {
  zone: string;
  source: string;
  family: string;
  offset: number;
  total: number;
  rows: Array<Record<string, unknown>>;
};

export type CatalogSeed = {
  zone: string;
  source: string;
  family: string;
  body: string;
};
