import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  afterEach, describe, expect, it,
} from 'bun:test';
import InsightsCli from './cli.ts';

const dirs: string[] = [];

function fixture(options: {
  source?: string; catalog?: string; seed?: string;
}): { source: string; catalog: string; seed: string } {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'guide-insights-cli-'));
  dirs.push(dir);
  const paths = {
    source: path.join(dir, 'source.json'),
    catalog: path.join(dir, 'catalog.json'),
    seed: path.join(dir, 'seed.json'),
  };
  if (options.source !== undefined) writeFileSync(paths.source, options.source);
  if (options.catalog !== undefined) writeFileSync(paths.catalog, options.catalog);
  if (options.seed !== undefined) writeFileSync(paths.seed, options.seed);
  return paths;
}

const catalog = JSON.stringify({ guides: [{ slug: 'alfa' }, { slug: 'beta' }] });
const source = JSON.stringify({
  alfa: { pk: { halfLifeHours: 2, molarMass: 700, ref: 'Estudo 1999' }, taper: [] },
});

afterEach(() => {
  dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe('InsightsCli', () => {
  it('writes the normalized seed and checks it back in sync', async () => {
    const paths = fixture({ source, catalog });
    const cli = InsightsCli;
    const written = await cli.run([], {}, 'unused-home', paths);
    expect(written.code).toBe(0);
    expect(written.out).toContain('wrote 1 slugs');
    expect(JSON.parse(readFileSync(paths.seed, 'utf8'))).toEqual({
      alfa: { pk: { halfLifeHours: 2, molarMass: 700, ref: 'Estudo 1999' } },
    });
    const checked = await cli.run(['--check'], {}, 'unused-home', paths);
    expect(checked.code).toBe(0);
    expect(checked.out).toContain('seed in sync (1 slugs)');
  });

  it('fails the check when the seed is out of sync', async () => {
    const paths = fixture({ source, catalog, seed: '{"alfa":{}}\n' });
    const result = await InsightsCli.run(['--check'], {}, 'unused-home', paths);
    expect(result.code).toBe(2);
    expect(result.out).toContain('out of sync');
  });

  it('exits 2 with the exporter errors, without writing', async () => {
    const paths = fixture({
      source: JSON.stringify({ omega: { bestFor: ['x'] } }),
      catalog,
    });
    const result = await InsightsCli.run([], {}, 'unused-home', paths);
    expect(result.code).toBe(2);
    expect(result.out).toContain('error: omega: the slug is not in the guide catalog');
  });

  it('rejects a source file that is not an object by slug', async () => {
    const paths = fixture({ source: '[1,2]', catalog });
    const result = await InsightsCli.run([], {}, 'unused-home', paths);
    expect(result.code).toBe(2);
    expect(result.out).toContain('the source file is not an object by slug');
  });

  it('rejects a missing catalog seed', async () => {
    const paths = fixture({ source });
    const result = await InsightsCli.run([], {}, 'unused-home', paths);
    expect(result.code).toBe(2);
    expect(result.out).toContain('the guide catalog seed is missing or invalid');
  });

  it('rejects an unreadable source file and a catalog without guides', async () => {
    const broken = fixture({ source: '{not json', catalog: '{"guides":{}}' });
    const unreadable = await InsightsCli.run([], {}, 'unused-home', broken);
    expect(unreadable.code).toBe(2);
    expect(unreadable.out).toContain('the source file is not an object by slug');
    const noGuides = fixture({ source, catalog: '{"guides":{}}' });
    const result = await InsightsCli.run([], {}, 'unused-home', noGuides);
    expect(result.code).toBe(2);
    expect(result.out).toContain('the guide catalog seed is missing or invalid');
  });

  // 024/T-015: only the temporary destination may change.
  it('start writes the report to stderr and returns the code', async () => {
    const paths = fixture({ source, catalog });
    const written: string[] = [];
    const write = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((chunk: unknown) => {
      written.push(String(chunk));
      return true;
    }) as typeof process.stderr.write;
    try {
      const code = await InsightsCli.start(['bun', 'cli.ts'], {}, path.dirname(paths.seed), paths);
      expect(code).toBe(0);
      expect(written.join('')).toContain('wrote');
    } finally {
      process.stderr.write = write;
    }
    expect(JSON.parse(readFileSync(paths.seed, 'utf8'))).toEqual({
      alfa: { pk: { halfLifeHours: 2, molarMass: 700, ref: 'Estudo 1999' } },
    });
  });

  it('notes when no blocked-name list is configured', async () => {
    const paths = fixture({ source, catalog });
    const home = mkdtempSync(path.join(os.tmpdir(), 'guide-insights-home-'));
    dirs.push(home);
    const result = await InsightsCli.run([], {}, home, paths);
    expect(result.out).toContain('no blocked-name list');
  });

  it('scans with the configured guard and never echoes the term', async () => {
    const paths = fixture({
      source: JSON.stringify({ alfa: { bestFor: ['compre na loja proibida'] } }),
      catalog,
    });
    const result = await InsightsCli.run(
      [],
      { NAME_GUARD_PATTERNS: 'loja proibida' },
      'unused-home',
      paths,
    );
    expect(result.code).toBe(2);
    expect(result.out).toContain('blocked name');
    expect(result.out).not.toContain('loja proibida');
  });

  it('requires the compound snapshots together and a chemistry cache', async () => {
    const paths = fixture({ source, catalog });
    const dir = path.dirname(paths.seed);
    const compounds = path.join(dir, 'compounds.json');
    const sarms = path.join(dir, 'sarms.json');
    const chemistry = path.join(dir, 'chemistry.json');
    writeFileSync(compounds, '[]');
    const partial = await InsightsCli.run([], {}, 'unused-home', { ...paths, compounds });
    expect(partial.code).toBe(2);
    expect(partial.out).toContain('required together');
    writeFileSync(sarms, '{}');
    const notList = await InsightsCli.run([], {}, 'unused-home', {
      ...paths, compounds, sarms, chemistry,
    });
    expect(notList.code).toBe(2);
    expect(notList.out).toContain('not a list');
    writeFileSync(sarms, '[]');
    const missing = await InsightsCli.run([], {}, 'unused-home', {
      ...paths, compounds, sarms, chemistry,
    });
    expect(missing.code).toBe(2);
    expect(missing.out).toContain('chemistry cache is missing');
    writeFileSync(chemistry, '{}');
    const malformed = path.join(dir, 'unexpected-shape.json');
    writeFileSync(malformed, '[]');
    const inputs = {
      ...paths, compounds, sarms, chemistry,
    };
    const sources = await InsightsCli.run([], {}, 'unused-home', { ...inputs, sources: malformed });
    expect(sources.code).toBe(2);
    expect(sources.out).toContain('source cache is missing');
    writeFileSync(malformed, '{}');
    const stacks = await InsightsCli.run([], {}, 'unused-home', { ...inputs, stacks: malformed });
    expect(stacks.code).toBe(2);
    expect(stacks.out).toContain('stack file is missing or not a list');
    const both = await InsightsCli.run(['--check', '--fetch'], {}, 'unused-home', paths);
    expect(both.code).toBe(2);
    expect(both.out).toContain('check does not');
  });

  it('fetches chemistry, attaches a guide, and refuses a lookup failure', async () => {
    const programs = `{
  "guides": [
    { "slug": "alfa" }
  ],
  "programs": []
}
`;
    const paths = fixture({ source, catalog: programs });
    const dir = path.dirname(paths.seed);
    const compounds = path.join(dir, 'compounds.json');
    const sarms = path.join(dir, 'sarms.json');
    const chemistry = path.join(dir, 'chemistry.json');
    const row = {
      slug: 'demo',
      name: 'Demo',
      type: 'steroid',
      synonyms: [],
      productClass: null,
      categorySlug: 'st-demo',
      categoryNameEn: 'Demo',
      categoryNamePt: 'Demo',
      halfLife: null,
      primaryRoute: null,
      doseFrequency: null,
      cycleMinWeeks: null,
      cycleMaxWeeks: null,
      pctRequired: false,
      ancillaryRequired: false,
      weeklyDecayFactor: null,
      maxEfficacyWeeks: null,
      muscleGrowthScore: null,
      fatLossScore: null,
      strengthScore: null,
      enduranceScore: null,
      recoveryScore: null,
      cognitionScore: null,
      leanMassGainPerWeekMaleLb: null,
      leanMassGainPerWeekFemaleLb: null,
      fatLossPerWeekMaleLb: null,
      fatLossPerWeekFemaleLb: null,
      sourceNotes: 'do not copy',
    };
    writeFileSync(compounds, JSON.stringify([row]));
    writeFileSync(sarms, '[]');
    const fetched = await InsightsCli.run(['--fetch'], {}, 'unused-home', {
      ...paths, compounds, sarms, chemistry,
    });
    expect(fetched.code).toBe(0);
    expect(fetched.out).toContain('wrote');
    expect(readFileSync(chemistry, 'utf8')).toContain('"demo": null');
    expect(readFileSync(paths.catalog, 'utf8')).toContain('"attach": "steroid"');
    expect(readFileSync(paths.catalog, 'utf8')).not.toContain('do not copy');
    writeFileSync(chemistry, '{}\n');
    writeFileSync(paths.catalog, programs);
    const gap = await InsightsCli.run([], {}, 'unused-home', {
      ...paths, compounds, sarms, chemistry,
    });
    expect(gap.code).toBe(2);
    expect(gap.out).toContain('chemistry cache has no entry');
    writeFileSync(paths.catalog, '{"guides":[{"slug":"alfa"}]}');
    writeFileSync(chemistry, '{"demo":null}\n');
    const broken = await InsightsCli.run([], {}, 'unused-home', {
      ...paths, compounds, sarms, chemistry,
    });
    expect(broken.code).toBe(2);
    expect(broken.out).toContain('no programs array');
    writeFileSync(compounds, JSON.stringify([{ ...row, name: 'Testosterone' }]));
    const realFetch = globalThis.fetch;
    globalThis.fetch = (() => Promise.reject(new Error('down'))) as unknown as typeof fetch;
    try {
      const failed = await InsightsCli.run(['--fetch'], {}, 'unused-home', {
        ...paths, compounds, sarms, chemistry,
      });
      expect(failed.code).toBe(2);
      expect(failed.out).toContain('lookup failed');
      expect(failed.out).not.toContain('down');
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
