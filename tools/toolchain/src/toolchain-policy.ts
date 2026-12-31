import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { TOML } from 'bun';
import ts from 'typescript';

type Runtime = { bunVersion: string | undefined; executable: string };
type Result = { bunVersion: string; manifests: number; productionFiles: number };

const WORKSPACES = ['apps/*', 'packages/*', 'tools/*'];
const OVERRIDES = {
  'cross-spawn@>=7.0.0 <7.1.1': '^7.1.1',
  'uuid@<11.1.1': '^11.1.1',
  'minimatch@>=7.0.0 <11.0.25': '^11.0.25',
  'glob@>=9.0.0 <15.0.5': '^15.0.5',
  'js-yaml@>=4.0.0 <4.3.3': '^4.3.3',
  'rimraf@<4': '^6.0.0',
};
const RELEASE_AGE_EXCEPTIONS = [
  '@commitlint/cli@21.3.0',
  '@commitlint/config-angular@21.3.0',
  '@commitlint/config-conventional@21.3.0',
  '@commitlint/config-validator@21.3.0',
  '@commitlint/ensure@21.3.0',
  '@commitlint/format@21.3.0',
  '@commitlint/is-ignored@21.3.0',
  '@commitlint/lint@21.3.0',
  '@commitlint/load@21.3.0',
  '@commitlint/parse@21.3.0',
  '@commitlint/read@21.3.0',
  '@commitlint/resolve-extends@21.3.0',
  '@commitlint/rules@21.3.0',
  '@commitlint/types@21.3.0',
  '@tanstack/query-core@5.108.6',
  '@tanstack/react-query@5.108.6',
];

/** 010/T-361d requires explicit Bun execution in engineering and production. */
export default class ToolchainPolicy {
  constructor(
    private readonly root: string,
    private readonly runtime: Runtime = {
      bunVersion: process.versions.bun,
      executable: process.execPath,
    },
  ) {}

  check(): Result {
    const bunVersion = readFileSync(path.join(this.root, '.bun-version'), 'utf8').trim();
    if (!/^\d+\.\d+\.\d+$/u.test(bunVersion)) {
      throw new Error('.bun-version must contain one exact version.');
    }
    if (this.runtime.bunVersion !== bunVersion) {
      throw new Error(`Engineering commands require Bun ${bunVersion}.`);
    }
    if (!/^bun(?:\.exe)?$/u.test(path.basename(this.runtime.executable))) {
      throw new Error('The engineering executable must be Bun.');
    }
    const manifest = this.readObject('package.json');
    this.checkMetadata(manifest, bunVersion);
    this.checkConfiguration();
    const manifests = ['package.json', ...this.workspaceManifests()];
    manifests.forEach((file) => ToolchainPolicy.checkScripts(file, this.readObject(file)));
    ['apps/api/package.json', 'apps/site/package.json'].forEach((file) => {
      const scripts = ToolchainPolicy.object(this.readObject(file).scripts, `${file} scripts`);
      if (typeof scripts.start !== 'string' || !/^bun\s+\S/u.test(scripts.start)) {
        throw new Error(`${file} production start must select Bun explicitly.`);
      }
      if (file === 'apps/site/package.json' && !/\s--bun\s/u.test(scripts.start)) {
        throw new Error('Next production start requires --bun to override its shebang.');
      }
    });
    const productionFiles = this.productionFiles();
    productionFiles.forEach((file) => this.checkSource(file));
    return { bunVersion, manifests: manifests.length, productionFiles: productionFiles.length };
  }

  private checkConfiguration(): void {
    const parsed: unknown = TOML.parse(readFileSync(path.join(this.root, 'bunfig.toml'), 'utf8'));
    const config = ToolchainPolicy.object(parsed, 'bunfig.toml');
    const install = ToolchainPolicy.object(config.install, 'bunfig.toml install');
    if (install.linker !== 'isolated' || install.exact !== true) {
      throw new Error('Retain isolated, exact Bun installation.');
    }
    if (install.minimumReleaseAge !== 86_400) {
      throw new Error('Retain the 86400-second minimumReleaseAge policy.');
    }
    if (!Array.isArray(install.minimumReleaseAgeExcludes)
      || JSON.stringify([...install.minimumReleaseAgeExcludes].sort())
        !== JSON.stringify([...RELEASE_AGE_EXCEPTIONS].sort())) {
      throw new Error('minimumReleaseAgeExcludes must retain the reviewed exceptions only.');
    }
    const run = ToolchainPolicy.object(config.run, 'bunfig.toml run');
    if (run.bun !== false) {
      throw new Error('Global Bun shebang remapping must stay off. Use explicit Bun commands.');
    }
    if (run.noOrphans !== true) {
      throw new Error('Retain noOrphans so engineering cancellation closes owned descendants.');
    }
  }

  private checkMetadata(manifest: Record<string, unknown>, bunVersion: string): void {
    if (manifest.packageManager !== `bun@${bunVersion}`) {
      throw new Error('packageManager must match .bun-version.');
    }
    const engines = ToolchainPolicy.object(manifest.engines, 'engines');
    if (engines.bun !== bunVersion) {
      throw new Error('engines.bun must match .bun-version.');
    }
    if (!Array.isArray(manifest.workspaces)
      || JSON.stringify([...manifest.workspaces].sort())
        !== JSON.stringify([...WORKSPACES].sort())) {
      throw new Error('workspaces must retain apps/*, packages/* and tools/*.');
    }
    if (Object.hasOwn(manifest, 'pnpm')) {
      throw new Error('Remove legacy pnpm metadata after conversion.');
    }
    ['pnpm-lock.yaml', 'pnpm-workspace.yaml', 'package-lock.json', 'yarn.lock'].forEach((file) => {
      if (existsSync(path.join(this.root, file))) {
        throw new Error(`Remove ${file}; bun.lock is the canonical lockfile.`);
      }
    });
    const lock = path.join(this.root, 'bun.lock');
    if (!existsSync(lock)) throw new Error('Missing bun.lock.');
    if (!/"lockfileVersion"\s*:\s*\d+/u.test(readFileSync(lock, 'utf8'))) {
      throw new Error('bun.lock must declare lockfileVersion.');
    }
    const overrides = ToolchainPolicy.object(manifest.overrides, 'overrides');
    Object.entries(OVERRIDES).forEach(([key, value]) => {
      if (overrides[key] !== value) throw new Error(`Retain security overrides: ${key}.`);
    });
    if (JSON.stringify(manifest.trustedDependencies) !== JSON.stringify(['argon2'])) {
      throw new Error(
        'trustedDependencies must contain only the approved argon2 lifecycle script.',
      );
    }
  }

  private static checkScripts(file: string, manifest: Record<string, unknown>): void {
    if (manifest.engines !== undefined
      && Object.hasOwn(ToolchainPolicy.object(manifest.engines, `${file} engines`), 'node')) {
      throw new Error(`${file} must not require a Node engine.`);
    }
    if (manifest.scripts === undefined) return;
    const scripts = ToolchainPolicy.object(manifest.scripts, `${file} scripts`);
    Object.entries(scripts).forEach(([name, command]) => {
      if (typeof command !== 'string') throw new Error(`${file} ${name} must be a command string.`);
      command.split(/[&|;\n]/u).forEach((part) => {
        const instruction = part.trim().replace(/^(?:[A-Za-z_][A-Za-z0-9_]*=\S+\s+)*/u, '');
        const executable = instruction.split(/\s/u)[0];
        if (executable && !['bun', 'git', 'docker', 'rm', 'mkdir', 'cp'].includes(executable)) {
          throw new Error(`${file} ${name} tooling requires explicit Bun execution: ${executable}.`);
        }
        // Bun 1.4.5 prints usage and exits zero for this misplaced runtime flag.
        // A script facade must actually run; preload belongs on its JavaScript entry.
        if (/^bun\s+--preload(?:=|\s).*\srun(?:\s|$)/u.test(instruction)) {
          throw new Error(`${file} ${name}: a Bun preload before run does not execute the script.`);
        }
      });
    });
  }

  private workspaceManifests(): string[] {
    return WORKSPACES.flatMap((glob) => {
      const parent = glob.slice(0, -2);
      const directory = path.join(this.root, parent);
      if (!existsSync(directory)) return [];
      return readdirSync(directory, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => `${parent}/${entry.name}/package.json`)
        .filter((file) => existsSync(path.join(this.root, file)));
    });
  }

  private productionFiles(): string[] {
    return this.workspaceManifests()
      .filter((file) => /^(?:apps|packages)\//u.test(file))
      .flatMap((file) => {
        const directory = path.join(this.root, path.dirname(file), 'src');
        if (!existsSync(directory)) return [];
        return readdirSync(directory, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile()
            && /\.tsx?$/u.test(entry.name) && !/(?:\.test\.tsx?|\.d\.ts)$/u.test(entry.name))
          .map((entry) => path.join(entry.parentPath, entry.name));
      });
  }

  private static launchesNode(call: ts.CallExpression): boolean {
    const target = call.expression;
    if (!ts.isIdentifier(target) && !ts.isPropertyAccessExpression(target)) return false;
    const name = ts.isIdentifier(target) ? target.text : target.name.text;
    if (!/^(?:spawn|exec|execFile)(?:Sync)?$/u.test(name)) return false;
    const first = call.arguments[0];
    const command = first && ts.isArrayLiteralExpression(first) ? first.elements[0] : first;
    return !!command && ts.isStringLiteralLike(command)
      && /^(?:[^\s]*[/\\])?node(?:\.exe)?(?:\s|$)/u.test(command.text.trim());
  }

  private checkSource(filename: string): void {
    const source = ts.createSourceFile(filename, readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ToolchainPolicy.launchesNode(node)) {
        throw new Error(`Explicit Node launch in ${path.relative(this.root, filename)}.`);
      }
      if (ts.isStringLiteralLike(node) && node.text === 'bun:test') {
        throw new Error(`Unexpected bun:test in ${path.relative(this.root, filename)}.`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }

  private readObject(file: string): Record<string, unknown> {
    const parsed: unknown = JSON.parse(readFileSync(path.join(this.root, file), 'utf8'));
    return ToolchainPolicy.object(parsed, file);
  }

  private static object(value: unknown, label: string): Record<string, unknown> {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(`${label} must be an object.`);
    }
    return value as Record<string, unknown>;
  }
}
