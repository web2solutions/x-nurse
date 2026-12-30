import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ToolchainPolicy from './toolchain-policy.ts';
import ToolchainCli from './check.ts';

class RepositoryFixture {
  readonly root = mkdtempSync(path.join(os.tmpdir(), 'xnu toolchain '));

  manifest: Record<string, unknown> = {
    packageManager: 'bun@1.4.5',
    engines: { bun: '1.4.5' },
    workspaces: ['apps/*', 'packages/*', 'tools/*'],
    trustedDependencies: ['argon2'],
    overrides: {
      'cross-spawn@>=7.0.0 <7.1.1': '^7.1.1',
      'uuid@<11.1.1': '^11.1.1',
      'minimatch@>=7.0.0 <11.0.25': '^11.0.25',
      'glob@>=9.0.0 <14.0.9': '^14.0.9',
      'js-yaml@>=4.0.0 <4.3.3': '^4.3.3',
      'rimraf@<4': '^6.0.0',
    },
    scripts: {
      test: 'bun test --isolate',
      lint: 'bun --bun node_modules/eslint/bin/eslint.js .',
    },
  };

  write(file: string, value: string): void {
    const filename = path.join(this.root, file);
    mkdirSync(path.dirname(filename), { recursive: true });
    writeFileSync(filename, value);
  }

  save(): void {
    this.write('package.json', JSON.stringify(this.manifest));
  }

  configuration(age = 86_400): void {
    const exceptions = [
      'cli', 'config-angular', 'config-conventional', 'config-validator', 'ensure', 'format',
      'is-ignored', 'lint', 'load', 'parse', 'read', 'resolve-extends', 'rules', 'types',
    ].map((name) => `@commitlint/${name}@21.3.0`);
    exceptions.push('@tanstack/query-core@5.108.6', '@tanstack/react-query@5.108.6');
    this.write('bunfig.toml', `[install]\nlinker = "isolated"\nexact = true\nminimumReleaseAge = ${age}\nminimumReleaseAgeExcludes = ${JSON.stringify(exceptions)}\n[run]\nbun = false\nnoOrphans = true\n`);
  }

  seed(): void {
    this.save();
    this.write('.bun-version', '1.4.5\n');
    this.write('bun.lock', '{ "lockfileVersion": 3 }');
    this.configuration();
    this.write('apps/api/package.json', JSON.stringify({ scripts: { start: 'bun src/serve.ts' } }));
    this.write('apps/site/package.json', JSON.stringify({ scripts: { start: 'bun --bun next start' } }));
    this.write('packages/domain/package.json', JSON.stringify({ name: '@x-nurse/domain' }));
    this.write('packages/domain/src/value.ts', 'export default class Value {}\n');
  }
}

describe('010/AC-001.1, AC-001.2, AC-002.1, AC-006.1: canonical toolchain policy', () => {
  let fixture: RepositoryFixture;
  const runtime = { bunVersion: '1.4.5', executable: '/opt/bun/bin/bun' };

  beforeEach(() => {
    fixture = new RepositoryFixture();
    fixture.seed();
  });
  afterEach(() => rmSync(fixture.root, { recursive: true, force: true }));

  it('accepts pinned Bun tooling and explicit Bun production starts', () => {
    const result = new ToolchainPolicy(fixture.root, runtime).check();
    expect(result.bunVersion).toBe('1.4.5');
    expect(result.manifests).toBe(4);
    expect(result.productionFiles).toBe(1);
    expect(ToolchainCli.execute(fixture.root)).toBe('Bun 1.4.5: 4 manifests and 1 production files verified.\n');
  });

  it('refuses Node or a mismatched Bun executable even when Node-compatible versions match', () => {
    expect(() => new ToolchainPolicy(fixture.root, {
      bunVersion: undefined, executable: '/usr/bin/node',
    }).check()).toThrow('Bun 1.4.5');
    expect(() => new ToolchainPolicy(fixture.root, {
      bunVersion: '1.4.2', executable: '/opt/bun/bin/bun',
    }).check()).toThrow('Bun 1.4.5');
    expect(() => new ToolchainPolicy(fixture.root, {
      bunVersion: '1.4.5', executable: '/usr/bin/node',
    }).check()).toThrow('executable');
  });

  it('rejects a floating pin, changed packageManager, and mismatched engines', () => {
    fixture.write('.bun-version', 'latest');
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('exact version');
    fixture.write('.bun-version', '1.4.5');
    fixture.manifest.packageManager = 'bun@1.4.2'; fixture.save();
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('packageManager');
    fixture.manifest.packageManager = 'bun@1.4.5';
    fixture.manifest.engines = { bun: '>=1.4', node: '>=22' }; fixture.save();
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('engines');
    fixture.manifest.engines = { bun: '1.4.5', node: '>=22' }; fixture.save();
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('Node');
  });

  it('fails closed on missing, malformed or legacy dependency metadata', () => {
    rmSync(path.join(fixture.root, 'bun.lock'));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('bun.lock');
    fixture.write('bun.lock', '{}');
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('lockfileVersion');
    fixture.write('bun.lock', '{ "lockfileVersion": 3 }');
    fixture.write('pnpm-workspace.yaml', 'packages: []');
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('pnpm-workspace.yaml');
    rmSync(path.join(fixture.root, 'pnpm-workspace.yaml'));
    fixture.write('pnpm-lock.yaml', 'lockfileVersion: 9');
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('pnpm-lock.yaml');
    rmSync(path.join(fixture.root, 'pnpm-lock.yaml'));
    fixture.manifest.pnpm = {}; fixture.save();
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('legacy pnpm');
    fixture.write('package.json', '[]');
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('object');
    fixture.write('package.json', '{');
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow();
  });

  it('rejects missing workspaces, weakened overrides and unapproved lifecycle trust', () => {
    const { overrides } = fixture.manifest;
    fixture.manifest.workspaces = ['apps/*']; fixture.save();
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('workspaces');
    fixture.manifest.workspaces = ['apps/*', 'packages/*', 'tools/*'];
    fixture.manifest.overrides = {}; fixture.save();
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('overrides');
    fixture.manifest.overrides = overrides;
    fixture.manifest.trustedDependencies = ['argon2', 'unreviewed-install-script']; fixture.save();
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('trustedDependencies');
  });

  it('preserves the release-age policy, isolation and explicit runtime selection', () => {
    fixture.configuration(0);
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('minimumReleaseAge');
    fixture.configuration();
    const original = readFileSync(path.join(fixture.root, 'bunfig.toml'), 'utf8');
    fixture.write('bunfig.toml', original.replace('"@tanstack/react-query@5.108.6"', '"unreviewed-package"'));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('exceptions');
    fixture.write('bunfig.toml', original.replace('bun = false', 'bun = true'));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('remapping');
    fixture.write('bunfig.toml', original.replace('noOrphans = true', 'noOrphans = false'));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('noOrphans');
    fixture.write('bunfig.toml', original.replace('"isolated"', '"hoisted"'));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('isolated');
  });

  it('detects hidden Node, pnpm or bare JavaScript CLI execution in every workspace', () => {
    fixture.write('tools/seed/package.json', JSON.stringify({ scripts: { seed: 'node src/seed.ts' } }));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('tools/seed');
    fixture.write('tools/seed/package.json', JSON.stringify({ scripts: { seed: 'pnpm run seed' } }));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('tooling');
    fixture.write('tools/seed/package.json', JSON.stringify({ scripts: { seed: 'bun first.ts && tsc --noEmit' } }));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('explicit Bun');
    fixture.write('tools/seed/package.json', JSON.stringify({ scripts: { seed: 'bun --preload ./guard.cjs run seed' } }));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('does not execute');
    fixture.write('tools/seed/package.json', JSON.stringify({ scripts: { seed: 'NODE_ENV=test bun src/seed.ts' } }));
    expect(new ToolchainPolicy(fixture.root, runtime).check().manifests).toBe(5);
  });

  it('010/T-361d requires both production starts to run under Bun without Node fallback', () => {
    fixture.write('apps/api/package.json', JSON.stringify({ scripts: { start: 'node src/serve.ts' } }));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('explicit Bun');
    fixture.write('apps/api/package.json', JSON.stringify({ scripts: { start: 'bun src/serve.ts || node src/serve.ts' } }));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('explicit Bun');
    fixture.write('apps/api/package.json', JSON.stringify({ scripts: { start: 'bun src/serve.ts' } }));
    fixture.write('apps/site/package.json', JSON.stringify({ scripts: { dev: 'bun next dev' } }));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('production start');
    fixture.write('apps/site/package.json', JSON.stringify({ scripts: { start: 'bun next start' } }));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('--bun');
    fixture.write('apps/site/package.json', JSON.stringify({
      engines: { node: '>=22' }, scripts: { start: 'bun --bun next start' },
    }));
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('Node');
  });

  it('010/AC-006.1 accepts Bun APIs and compatible built-ins but blocks Node process launches', () => {
    fixture.write('apps/api/src/value.ts', 'import { file } from "bun"; import fs from "node:fs";');
    fixture.write('packages/domain/src/value.ts', '// spawn("node")\nexport const value = Bun.env.VALUE;');
    fixture.write('packages/domain/src/value.test.ts', 'import { test } from "bun:test";');
    expect(new ToolchainPolicy(fixture.root, runtime).check().productionFiles).toBe(2);
    [
      'spawn("node", ["index.js"])', 'child.execFileSync("/usr/bin/node", [])',
      'exec("node src/serve.js")', 'Bun.spawn(["node", "cli.js"])',
    ].forEach((expression) => {
      fixture.write('apps/api/src/value.ts', expression);
      expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('Node launch');
    });
    fixture.write('apps/api/src/value.ts', 'import { test } from "bun:test";');
    expect(() => new ToolchainPolicy(fixture.root, runtime).check()).toThrow('bun:test');
  });
});
