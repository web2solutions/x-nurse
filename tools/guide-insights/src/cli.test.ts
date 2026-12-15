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

  it('start writes the report to stderr and returns the code', async () => {
    const paths = fixture({ source, catalog });
    const written: string[] = [];
    const write = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((chunk: unknown) => {
      written.push(String(chunk));
      return true;
    }) as typeof process.stderr.write;
    try {
      const code = await InsightsCli.start(['bun', 'cli.ts'], {});
      expect(code).toBe(0);
      expect(written.join('')).toContain('wrote');
    } finally {
      process.stderr.write = write;
    }
    expect(paths.seed).toBeTruthy();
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
});
