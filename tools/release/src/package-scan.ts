import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
// eslint-disable-next-line import/no-relative-packages -- the same patterns as `bun run secrets`
import { secretFindings } from '../../../packages/adapters/src/secret-scan.ts';

/**
 * 035/FR-005, NFR-004 (T-017): refuses a release package that holds a secret, a file of settings,
 * or the address of a server, and one without its built pages. The package is public. A finding
 * names the file and never the value.
 */
export default class PackageScan {
  private static readonly bundles = ['apps/site/.next/static/', 'apps/web/dist/', 'apps/backoffice-web/dist/'];

  /** Private, local, and documentation ranges, and the example that a test of an address uses. */
  private static readonly reserved = new RegExp([
    '^(?:0|10|127|22[4-9]|2[3-5]\\d)\\.',
    '^172\\.(?:1[6-9]|2\\d|3[01])\\.',
    '^192\\.(?:168|0\\.[02])\\.',
    '^169\\.254\\.',
    '^198\\.(?:1[89]|51\\.100)\\.',
    '^203\\.0\\.113\\.',
    '^1\\.2\\.3\\.4$',
  ].join('|'), 'u');

  constructor(private readonly root: string) {}

  findings(): string[] {
    const files = this.files('');
    const missing = PackageScan.bundles
      .filter((bundle) => !files.some((file) => file.startsWith(bundle)))
      .map((bundle) => `${bundle}: not built`);
    const found = files.flatMap((file) => this.inspect(file).map((name) => `${file}: ${name}`));
    return [...missing, ...found];
  }

  /** Every file of the package, without the dependencies: the lockfile holds their checksums. */
  private files(directory: string): string[] {
    const entries = readdirSync(path.join(this.root, directory), { withFileTypes: true });
    return entries.flatMap((entry) => {
      const name = path.posix.join(directory, entry.name);
      if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : this.files(name);
      return entry.isFile() ? [name] : [];
    });
  }

  private inspect(file: string): string[] {
    const text = readFileSync(path.join(this.root, file), 'latin1');
    const found = secretFindings(text);
    if (/^\.env(?:\.(?!example$).*)?$/u.test(path.basename(file))) found.push('settings-file');
    const bundled = PackageScan.bundles.some((bundle) => file.startsWith(bundle));
    const drawn = bundled || file.endsWith('.svg');
    if (PackageScan.holdsServerAddress(text, drawn)) found.push('server-address');
    return found;
  }

  /**
   * An IPv4 address of the internet: not a version, and not a private or documentation range. In a
   * bundle or a drawing it must be a whole text or the host of a URL, because the numbers of a
   * drawing are written in the same way.
   */
  private static holdsServerAddress(text: string, drawn: boolean): boolean {
    const quads = text.matchAll(drawn
      ? /(?<=["'`@>]|:\/\/)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?=["'`:/<])/gu
      : /(?<=^|[^\w./-]|:\/\/)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\w.-])/gmu);
    return [...quads].some(([address, ...parts]) => {
      const plain = parts.every((part) => String(Number(part)) === part && Number(part) <= 255);
      return plain && !PackageScan.reserved.test(address);
    });
  }
}

if (import.meta.main) {
  const findings = new PackageScan(process.argv[2] ?? '').findings();
  if (findings.length > 0) {
    process.stderr.write(`${findings.join('\n')}\n`);
    process.exitCode = 1;
  }
}
