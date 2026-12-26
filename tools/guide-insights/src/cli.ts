import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ChemistryLookupError from './chemistry-error.ts';
import { fetchChemistry, type ChemistryCache } from './chemistry.ts';
import buildCompoundGuides, { harmControlTypes, snapshotRows } from './compound-guide.ts';
import { readStacks, type SourceCache } from './source-facts.ts';
import fetchSources from './source-fetch.ts';
import SourceLookupError from './source-error.ts';
import mergeGuideCatalog, { peptideOwnedSlugs } from './guide-file.ts';
import InsightsExporter, { type ExportResult, type InsightsSource } from './insights-exporter.ts';
import { loadNameGuard, type GuardEnv, type NameGuard } from './name-guard.ts';

/** Curated blocks; may still carry empty fields, which the exporter strips. */
export const insightsSourceFile = path.resolve(
  fileURLToPath(new URL('../data/insights-source.json', import.meta.url)),
);

/** The published artifact, merged into the guide change set by import:guides (XNU-148). */
export const insightsSeedFile = path.resolve(
  fileURLToPath(new URL('../../../seed/peptide-guide-insights.json', import.meta.url)),
);

/** The guide catalog; synergy partners and block slugs must exist here. */
export const peptideGuideSeedFile = path.resolve(
  fileURLToPath(new URL('../../../seed/peptide-guide.json', import.meta.url)),
);

/** Committed PubChem hits. `generate --fetch` refreshes them. Check never calls the network. */
export const chemistryCacheFile = path.resolve(
  fileURLToPath(new URL('../data/pubchem-cache.json', import.meta.url)),
);

export const compoundSnapshotFile = path.resolve(
  fileURLToPath(new URL('../../seed/data/compounds.json', import.meta.url)),
);

export const sarmSnapshotFile = path.resolve(
  fileURLToPath(new URL('../../../seed/sarms-supplies.json', import.meta.url)),
);

/** Facts gathered at generation time. Check never calls the network. */
export const sourceCacheFile = path.resolve(
  fileURLToPath(new URL('../data/source-cache.json', import.meta.url)),
);

export const stackFile = path.resolve(
  fileURLToPath(new URL('../../../seed/stacks.json', import.meta.url)),
);

export interface InsightsCliPaths {
  source: string;
  catalog: string;
  seed: string;
  compounds?: string;
  sarms?: string;
  chemistry?: string;
  sources?: string;
  stacks?: string;
}

const defaultPaths: InsightsCliPaths = {
  source: insightsSourceFile,
  catalog: peptideGuideSeedFile,
  seed: insightsSeedFile,
  compounds: compoundSnapshotFile,
  sarms: sarmSnapshotFile,
  chemistry: chemistryCacheFile,
  sources: sourceCacheFile,
  stacks: stackFile,
};

function readJson(file: string): unknown | undefined {
  if (!existsSync(file)) {
    return undefined;
  }
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown;
  } catch {
    return undefined;
  }
}

function catalogSlugs(file: string): ReadonlySet<string> | undefined {
  const value = readJson(file) as { guides?: { slug?: unknown }[] } | undefined;
  if (!value || !Array.isArray(value.guides)) {
    return undefined;
  }
  return new Set(value.guides.map((guide) => guide.slug).filter((slug): slug is string => (
    typeof slug === 'string'
  )));
}

function readStackFile(
  file: string | undefined,
): { records: ReturnType<typeof readStacks> } | { failure: string } {
  if (!file) {
    return { records: [] };
  }
  const payload = readJson(file);
  if (!Array.isArray(payload)) {
    return { failure: 'guide-insights: the stack file is missing or not a list.\n' };
  }
  return { records: readStacks(payload) };
}

async function compoundGuides(
  argv: readonly string[],
  paths: InsightsCliPaths,
  guard: NameGuard | undefined,
): Promise<ReturnType<typeof buildCompoundGuides> | { failure: string }> {
  if (!paths.compounds && !paths.sarms && !paths.chemistry) {
    return { guides: [], insights: {}, errors: [] };
  }
  if (!paths.compounds || !paths.sarms || !paths.chemistry) {
    return { failure: 'guide-insights: compound snapshots and the chemistry cache are required together.\n' };
  }
  const steroids = readJson(paths.compounds);
  const sarms = readJson(paths.sarms);
  if (!Array.isArray(steroids) || !Array.isArray(sarms)) {
    return { failure: 'guide-insights: a compound snapshot is missing or not a list.\n' };
  }
  const rows = [
    ...snapshotRows(steroids, 'steroid'),
    ...snapshotRows(sarms, 'SARM'),
    ...snapshotRows(sarms, ...harmControlTypes),
  ];
  const stacks = readStackFile(paths.stacks);
  if ('failure' in stacks) {
    return stacks;
  }
  const fetched = argv.includes('--fetch');
  let cache: ChemistryCache;
  let sources: SourceCache | undefined;
  if (fetched) {
    const prior = readJson(paths.chemistry);
    const existing = typeof prior === 'object' && prior !== null && !Array.isArray(prior)
      ? prior as ChemistryCache
      : {};
    try {
      cache = await fetchChemistry(rows.map((row) => ({
        slug: row.slug,
        name: row.name,
        synonyms: row.synonyms ?? [],
        productClass: row.productClass,
      })), existing);
      writeFileSync(paths.chemistry, `${JSON.stringify(cache, null, 2)}\n`);
      const saved = paths.sources ? readJson(paths.sources) : undefined;
      const previous = typeof saved === 'object' && saved !== null && !Array.isArray(saved)
        ? saved as SourceCache
        : {};
      sources = await fetchSources(rows, cache, previous, (partial) => {
        process.stderr.write(`guide-insights: sources ${Object.keys(partial).length}\n`);
        if (paths.sources) {
          writeFileSync(paths.sources, `${JSON.stringify(partial, null, 2)}\n`);
        }
      });
    } catch (error) {
      const known = error instanceof ChemistryLookupError || error instanceof SourceLookupError;
      if (!known) {
        const detail = error instanceof Error ? error.stack ?? error.message : 'lookup failed';
        process.stderr.write(`guide-insights detail: ${detail}\n`);
      }
      const message = known && error instanceof Error ? error.message : 'lookup failed';
      return { failure: `guide-insights: ${message}\n` };
    }
  } else {
    const loaded = readJson(paths.chemistry);
    if (typeof loaded !== 'object' || loaded === null || Array.isArray(loaded)) {
      return { failure: 'guide-insights: the chemistry cache is missing; run generate --fetch.\n' };
    }
    cache = loaded as ChemistryCache;
    if (paths.sources) {
      const facts = readJson(paths.sources);
      if (typeof facts !== 'object' || facts === null || Array.isArray(facts)) {
        return { failure: 'guide-insights: the source cache is missing; run generate --fetch.\n' };
      }
      sources = facts as SourceCache;
    }
  }
  return buildCompoundGuides(rows, cache, guard, sources, stacks.records);
}

function report(result: ExportResult): string {
  const lines = [
    ...result.warnings.map((warning) => `warn: ${warning}`),
    ...result.errors.map((error) => `error: ${error}`),
  ];
  return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}

/**
 * `bun run --filter @x-nurse/guide-insights generate` writes the seed;
 * `... check` compares it without writing (CI sync gate). Exit 2 on any error, mirroring
 * the import CLI; warnings (dropped invalid blocks) do not fail the run.
 */
export default class InsightsCli {
  static async run(
    argv: readonly string[],
    env: GuardEnv,
    home: string = os.homedir(),
    paths: InsightsCliPaths = defaultPaths,
  ): Promise<{ code: number; out: string }> {
    const check = argv.includes('--check');
    const source = readJson(paths.source) as InsightsSource | undefined;
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      return { code: 2, out: 'guide-insights: the source file is not an object by slug.\n' };
    }
    const slugs = catalogSlugs(paths.catalog);
    if (!slugs) {
      return { code: 2, out: 'guide-insights: the guide catalog seed is missing or invalid.\n' };
    }
    if (check && argv.includes('--fetch')) {
      return { code: 2, out: 'guide-insights: --fetch writes the cache; check does not.\n' };
    }
    const guard = loadNameGuard(env, home);
    const notes = guard ? '' : 'guide-insights: no blocked-name list; the import stays fail-closed.\n';
    const result = new InsightsExporter(guard).export(source, slugs);
    const out = `${notes}${report(result)}`;
    if (result.errors.length > 0) {
      return { code: 2, out };
    }
    const compound = await compoundGuides(argv, paths, guard);
    if ('failure' in compound) {
      return { code: 2, out: `${out}${compound.failure}` };
    }
    if (compound.errors.length > 0) {
      const lines = compound.errors.map((error) => `error: ${error}`).join('\n');
      return { code: 2, out: `${out}${lines}\n` };
    }
    const guideRaw = paths.compounds ? readFileSync(paths.catalog, 'utf8') : '';
    const owned = guideRaw === '' ? new Set<string>() : peptideOwnedSlugs(guideRaw);
    const guides = compound.guides.filter((guide) => (
      !('slug' in guide) || typeof guide.slug !== 'string' || !owned.has(guide.slug)
    ));
    const merged = { ...result.seed };
    Object.entries(compound.insights).forEach(([slug, block]) => {
      if (!owned.has(slug)) {
        merged[slug] = block;
      }
    });
    const serialized = `${JSON.stringify(merged, null, 2)}\n`;
    let mergedGuide = guideRaw;
    if (guides.length > 0) {
      try {
        mergedGuide = mergeGuideCatalog(guideRaw, guides);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'guide merge failed';
        return { code: 2, out: `${out}guide-insights: ${message}\n` };
      }
    }
    const count = Object.keys(merged).length;
    if (check) {
      const current = existsSync(paths.seed) ? readFileSync(paths.seed, 'utf8') : '';
      const insightsOk = current === serialized;
      const guidesOk = guides.length === 0 || mergedGuide === guideRaw;
      return insightsOk && guidesOk
        ? { code: 0, out: `${out}guide-insights: seed in sync (${count} slugs).\n` }
        : { code: 2, out: `${out}guide-insights: the seed is out of sync; run generate.\n` };
    }
    writeFileSync(paths.seed, serialized);
    if (guides.length > 0 && mergedGuide !== guideRaw) {
      writeFileSync(paths.catalog, mergedGuide);
    }
    return { code: 0, out: `${out}guide-insights: wrote ${count} slugs.\n` };
  }

  static async start(
    argv: readonly string[],
    env: GuardEnv,
    home: string = os.homedir(),
    paths: InsightsCliPaths = defaultPaths,
  ): Promise<number> {
    const result = await InsightsCli.run(argv, env, home, paths);
    process.stderr.write(result.out);
    return result.code;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await InsightsCli.start(process.argv, process.env);
}
