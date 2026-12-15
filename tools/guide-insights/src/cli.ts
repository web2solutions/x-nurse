import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import InsightsExporter, { type ExportResult, type InsightsSource } from './insights-exporter.ts';
import { loadNameGuard, type GuardEnv } from './name-guard.ts';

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

export interface InsightsCliPaths {
  source: string;
  catalog: string;
  seed: string;
}

const defaultPaths: InsightsCliPaths = {
  source: insightsSourceFile,
  catalog: peptideGuideSeedFile,
  seed: insightsSeedFile,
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
    const guard = loadNameGuard(env, home);
    const notes = guard ? '' : 'guide-insights: no blocked-name list; the import stays fail-closed.\n';
    const result = new InsightsExporter(guard).export(source, slugs);
    const out = `${notes}${report(result)}`;
    if (result.errors.length > 0) {
      return { code: 2, out };
    }
    const serialized = `${JSON.stringify(result.seed, null, 2)}\n`;
    if (check) {
      const current = existsSync(paths.seed) ? readFileSync(paths.seed, 'utf8') : '';
      return current === serialized
        ? { code: 0, out: `${out}guide-insights: seed in sync (${Object.keys(result.seed).length} slugs).\n` }
        : { code: 2, out: `${out}guide-insights: the seed is out of sync; run generate.\n` };
    }
    writeFileSync(paths.seed, serialized);
    return { code: 0, out: `${out}guide-insights: wrote ${Object.keys(result.seed).length} slugs.\n` };
  }

  static async start(argv: readonly string[], env: GuardEnv): Promise<number> {
    const result = await InsightsCli.run(argv, env);
    process.stderr.write(result.out);
    return result.code;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await InsightsCli.start(process.argv, process.env);
}
