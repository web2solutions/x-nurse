import { spawnSync } from 'node:child_process';
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';

// 035/T-009: order and failures of the server backup. The database, encryption, and transfer
// programs are stubs here; the drill against real ones is recorded in the restore drill of 002.
const script = path.resolve('infra/server/backup.sh');

describe('server backup (035/FR-007)', () => {
  let root = '';
  let backups = '';

  const stub = (name: string, body: string) => {
    const file = path.join(root, 'bin', name);
    writeFileSync(file, `#!/usr/bin/env bash\necho "${name} $*" >> "$STUB_LOG"\n${body}\n`);
    chmodSync(file, 0o755);
  };
  const run = (args: string[], extra: Record<string, string> = {}) => spawnSync('bash', [script, ...args], {
    encoding: 'utf8',
    env: {
      PATH: `${path.join(root, 'bin')}:/usr/bin:/bin`,
      STUB_LOG: path.join(root, 'log'),
      BACKUP_DIR: backups,
      AGE_RECIPIENT: 'age1public',
      RCLONE_TARGET: 'offsite:bucket/daily',
      PGDATABASE: 'xnurse',
      PGPASSWORD: 'never-print-this',
      ...extra,
    },
  });
  const roles = 'DO role;';
  /** The backup session answers as it reads; the other calls carry one query as an argument. */
  const psql = (options: { ending?: string; counts?: string; roles?: string } = {}) => [
    'case "$*" in',
    '  *"-c "*"datname = \'"*) ;;',
    `  *"-c "*"WITH RECURSIVE"*) echo "${options.roles ?? roles}" ;;`,
    `  *"-c "*SequelizeMeta*) echo "${options.counts ?? 'migrations 12 products 34'}" ;;`,
    '  *"-c "*) ;;',
    '  *"-d "*) cat > /dev/null ;;',
    '  *) while IFS= read -r line; do case "$line" in',
    '       *"-- snapshot"*) echo "-- snapshot: 0001-1" ;;',
    '       *"-- owner"*) echo "-- owner: xnurse_owner" ;;',
    `       *"-- expected"*) echo "${roles}"; echo "-- expected: ${options.counts ?? 'migrations 12 products 34'}" ;;`,
    `       *"-- end"*) ${options.ending ?? 'echo "-- end"'} ;;`,
    '     esac; done ;;',
    'esac',
  ].join('\n');
  const log = () => (existsSync(path.join(root, 'log')) ? readFileSync(path.join(root, 'log'), 'utf8') : '');
  const copies = () => readdirSync(backups).filter((name) => name.endsWith('.age')).sort();

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'xnurse-backup-'));
    backups = path.join(root, 'backups');
    mkdirSync(path.join(root, 'bin'));
    mkdirSync(backups);
    stub('flock', 'exit 0');
    stub('psql', psql());
    stub('pg_dump', 'echo secret-row');
    stub('pg_restore', 'cat > /dev/null');
    // Encryption: writes a marker in place of the content, so a readable copy would be seen.
    stub('age', [
      'if [ "$1" = -d ]; then [ -r "$3" ] || exit 1; printf "%s\\n" "-- owner: xnurse_owner" "DO role;" "-- expected: migrations 12 products 34" "-- end"; exit 0; fi',
      'if [ $# -ge 5 ]; then cat "$5" > /dev/null; else cat > /dev/null; fi',
      'echo sealed > "$4"',
    ].join('\n'));
    stub('rclone', 'exit 0');
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('sends both files, keeps sealed copies only, and records the success', () => {
    const result = run(['backup']);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(copies()).toHaveLength(2);
    expect(log().match(/^rclone copyto --immutable/gmu)).toHaveLength(2);
    expect(readdirSync(backups).filter((name) => name.startsWith('.partial'))).toEqual([]);
    copies().forEach((name) => {
      expect(readFileSync(path.join(backups, name), 'utf8')).toBe('sealed\n');
    });
    expect(log()).toContain('pg_dump -Fc --snapshot=0001-1');
    expect(run(['status']).status).toBe(0);
    expect(result.stdout + result.stderr + log()).not.toContain('never-print-this');
  });

  it('records nothing when the dump, the encryption, or the transfer fails', () => {
    ([['pg_dump', 'echo half; exit 1'], ['age', 'exit 1'], ['rclone', 'exit 1'], ['psql', 'exit 1']] as const)
      .forEach(([name, body]) => {
        const file = path.join(root, 'bin', name);
        const original = readFileSync(file, 'utf8');
        stub(name, body);
        expect(run(['backup']).status).not.toBe(0);
        expect(readdirSync(backups).filter((entry) => entry !== '.lock')).toEqual(['last-failure']);
        rmSync(path.join(backups, 'last-failure'));
        writeFileSync(file, original);
      });
    expect(run(['status']).stderr).toContain('no backup was recorded');
  });

  it.each(['PIPE', 'TERM'])('035/FR-007 records the attempt that the signal %s ends', (signal) => {
    stub('pg_dump', `kill -${signal} "$PPID"`);
    expect(run(['backup']).status).not.toBe(0);
    expect(readdirSync(backups).filter((entry) => entry !== '.lock')).toEqual(['last-failure']);
  });

  it('XNU-410 sends nothing when a query of the session fails, even after it printed counts', () => {
    // The first stops before the end; the second prints everything, and then reports an error.
    ['exit 1', 'echo "-- end"; cat > /dev/null; exit 1'].forEach((ending) => {
      stub('psql', psql({ ending }));
      expect(run(['backup']).status).toBe(1);
      expect(log()).not.toContain('rclone');
      expect(existsSync(path.join(backups, 'last-success'))).toBe(false);
    });
    stub('psql', psql({ counts: 'migrations 0 products 34' }));
    expect(run(['backup']).stderr).toContain('counts could not be read');
  });

  it('XNU-409 keeps a failed attempt visible until one succeeds, however fresh the last copy is', () => {
    expect(run(['backup']).status).toBe(0);
    expect(run(['status']).status).toBe(0);
    stub('rclone', 'exit 1');
    expect(run(['backup']).status).toBe(1);
    expect(run(['status']).stderr).toContain('the last attempt failed');
    stub('rclone', 'exit 0');
    expect(run(['backup']).status).toBe(0);
    expect(run(['status']).status).toBe(0);
    expect(run(['backup'], { AGE_RECIPIENT: '' }).status).toBe(2);
    expect(run(['status']).status).toBe(1);
  });

  it('refuses a second run at the same time', () => {
    stub('flock', 'exit 1');
    expect(run(['backup']).status).toBe(75);
    expect(existsSync(path.join(backups, 'last-failure'))).toBe(false);
    expect(log()).not.toContain('pg_dump');
  });

  it('keeps the newest local copies and leaves other files alone', () => {
    ['20200101T000000Z', '20200102T000000Z'].forEach((stamp) => {
      writeFileSync(path.join(backups, `xnurse-${stamp}.dump.age`), '');
      writeFileSync(path.join(backups, `xnurse-${stamp}.meta.age`), '');
    });
    writeFileSync(path.join(backups, 'notes.txt'), 'keep');
    expect(run(['backup'], { KEEP_LOCAL: '2' }).status).toBe(0);
    expect(copies()).toHaveLength(4);
    expect(copies().join()).not.toContain('20200101');
    expect(existsSync(path.join(backups, 'notes.txt'))).toBe(true);
  });

  it('035/AC-007.2 fails the check after 26 hours', () => {
    const at = (hours: number) => writeFileSync(
      path.join(backups, 'last-success'),
      String(Math.floor(Date.now() / 1000) - hours * 3600),
    );
    at(25);
    expect(run(['status']).status).toBe(0);
    at(27);
    expect(run(['status']).stderr).toContain('27 hours old');
    writeFileSync(path.join(backups, 'last-success'), 'x');
    expect(run(['status']).status).toBe(1);
  });

  it('stops on a missing or invalid setting before it touches the database', () => {
    ['BACKUP_DIR', 'AGE_RECIPIENT', 'RCLONE_TARGET', 'PGDATABASE'].forEach((name) => {
      const result = run(['backup'], { [name]: '' });
      expect(result.status).toBe(2);
      expect(result.stderr).toContain(name);
    });
    expect(run(['backup'], { KEEP_LOCAL: '0' }).status).toBe(2);
    expect(run([]).status).toBe(2);
    expect(log()).not.toMatch(/psql|pg_dump|rclone/u);
  });

  describe('restore', () => {
    let file = '';
    let identity = '';

    beforeEach(() => {
      file = path.join(backups, 'xnurse-20200101T000000Z.dump.age');
      identity = path.join(root, 'key');
      [file, file.replace('.dump.', '.meta.'), identity].forEach((name) => writeFileSync(name, ''));
    });

    it('restores into a new database and compares the counts', () => {
      const result = run(['restore', file, 'drill'], { AGE_IDENTITY_FILE: identity });
      expect(result.stderr).toBe('');
      expect(result.stdout).toContain('drill is complete (migrations 12 products 34)');
      expect(log()).toContain('pg_restore --exit-on-error -d drill');
      expect(log()).toContain('CREATE DATABASE drill OWNER xnurse_owner');
      stub('psql', psql({ counts: 'migrations 11 products 34' }));
      const short = run(['restore', file, 'drill'], { AGE_IDENTITY_FILE: identity });
      expect(short.status).toBe(1);
      expect(short.stderr).toContain("the backup had 'migrations 12 products 34'");
      stub('psql', psql({ roles: 'DO other role;' }));
      expect(run(['restore', file, 'drill'], { AGE_IDENTITY_FILE: identity }).stderr)
        .toContain('owners or roles of drill differ');
    });

    it('refuses the live database, an existing one, and a name that is not plain', () => {
      const env = { AGE_IDENTITY_FILE: identity };
      expect(run(['restore', file, 'xnurse'], env).stderr).toContain('live database');
      ['x; DROP DATABASE xnurse', 'A', '-d', `a${'b'.repeat(63)}`].forEach((name) => {
        expect(run(['restore', file, name], env).stderr).toContain('invalid database name');
      });
      expect(log()).toBe('');
      stub('psql', 'echo 1');
      expect(run(['restore', file, 'drill'], env).stderr).toContain('already exists');
      expect(log()).not.toContain('CREATE DATABASE');
    });

    it('needs the key and both files', () => {
      expect(run(['restore', file, 'drill']).stderr).toContain('AGE_IDENTITY_FILE');
      expect(run(['restore', `${file}x`, 'drill'], { AGE_IDENTITY_FILE: identity }).status).toBe(2);
      expect(run(['restore', file, 'drill'], { AGE_IDENTITY_FILE: `${identity}x` }).stderr)
        .toContain('does not open');
      expect(log()).not.toContain('CREATE DATABASE');
    });
  });
});
