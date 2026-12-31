import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
// eslint-disable-next-line import/no-relative-packages
import PageStore from '../../../apps/site/src/lib/pages/page-store.ts';
// eslint-disable-next-line import/no-relative-packages
import SiteLocale from '../../../apps/site/src/lib/site-locale.ts';
import ServerFilePolicy from './server-file-policy.ts';

// 035/T-004: what the repository can check without Docker. The setup itself runs twice in a
// disposable Ubuntu by infra/server/test/setup-drill.sh (.github/workflows/server-setup.yml).
const directory = 'infra/server';
const read = (file: string) => readFileSync(path.join(directory, file), 'utf8');
const files = readdirSync(directory, { recursive: true, encoding: 'utf8' })
  .filter((file) => statSync(path.join(directory, file)).isFile());

describe('server setup (035/FR-002)', () => {
  it('has a checksum of the Bun version that the repository uses, for both machines', () => {
    const version = readFileSync('.bun-version', 'utf8').trim();
    const sums = read('bun.sha256').trim().split('\n').map((line) => line.split('  '));
    expect(sums.map(([, name]) => name)).toEqual([
      `bun-v${version}/bun-linux-aarch64.zip`, `bun-v${version}/bun-linux-x64.zip`,
    ]);
    sums.forEach(([sum]) => expect(sum).toMatch(/^[a-f0-9]{64}$/u));
    // CI and the server run the same file.
    expect(readFileSync('.circleci/bootstrap.sh', 'utf8')).toContain(sums[1]![0]!);
  });

  it('035/T-018 has a checksum of one version of gh, for both machines', () => {
    const lines = read('gh.sha256').trim().split('\n');
    expect(lines).toHaveLength(2);
    const [amd, arm] = lines.map((line) => /^[a-f0-9]{64} {2}gh_(\d+\.\d+\.\d+)_linux_(amd64|arm64)\.tar\.gz$/u.exec(line));
    expect([amd?.[2], arm?.[2]]).toEqual(['amd64', 'arm64']);
    expect(amd?.[1]).toBe(arm![1]!);
  });

  it('035/T-018 installs outside the releases every script that the release command calls', () => {
    const [, names] = /for name in ([a-z -]+); do\s+put "\$here\/\$name\.sh" "\/usr\/local\/lib\/xnurse/u.exec(read('setup.sh')) ?? [];
    const installed = names?.split(' ') ?? [];
    const called = [...read('release.sh').matchAll(/\$lib\/([a-z-]+)\.sh/gu)].map(([, name]) => name!);
    expect(called).toEqual(expect.arrayContaining(['instances', 'backup', 'bun']));
    called.forEach((name) => expect(installed).toContain(name));
    // A package must not decide how it is checked or installed.
    expect(read('release.sh')).not.toMatch(/"\$release\/[^"]*\.sh"/u);
  });

  it('035/AC-005.2 releases by itself only what GitHub published, and never cuts a request for it', () => {
    const update = read('update.sh');
    expect(update.indexOf('published "$repository"')).toBeGreaterThan(0);
    expect(update.indexOf('published "$repository"')).toBeLessThan(update.indexOf('"$lib/release.sh"'));
    expect(read('release-source.sh')).toContain('refs/heads/main');
    // A stop is accepted only in the quiet hour. Any other version changes one instance at a time.
    expect(update).toContain('[ "$(date -u +%H)" = 07 ]; then arguments+=(--stop)');
    expect(read('release.sh')).toContain('/var/lib/xnurse/refused');
  });

  it('019/AC-013.1 AC-013.3 seeds after the copy and the migrations, and before the change of version', () => {
    const release = read('release.sh');
    const body = (name: string) => new RegExp(`^${name}\\(\\) \\{\\n([\\s\\S]+?)^\\}`, 'mu').exec(release)![1]!;
    const steps = ['back_up', 'database migrate "$release" db:migrate', 'load_seeds "$release"', 'switch_to "$release"']
      .map((step) => body('cmd_release').indexOf(step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual(steps.toSorted((one, other) => one - other));
    expect(body('cmd_seed')).toMatch(/back_up\n[\s\S]*load_seeds "\$release" --always/u);
    // A package from before the check loads its own seeds, after the mark of the others is gone.
    expect(body('load_seeds')).toMatch(/seed:release "\$@"\n {2}else\n {4}migrating=yes\n[\s\S]+IS NULL'[\s\S]+database seed "\$release" seed\n/u);
    // The updater only starts a release.
    expect(read('update.sh')).not.toMatch(/\bseed\b/u);
    const usage = spawnSync('bash', [path.join(directory, 'release.sh'), 'seed', '--stop'], { encoding: 'utf8' });
    expect(usage.status).toBe(2);
    expect(usage.stderr).toContain('| seed');
  });

  it('035/NFR-004 prints no secret of the settings', () => {
    expect(read('settings.sh')).toContain('echo "set: $1 $2"');
    expect(read('secret.sh')).toContain('[ ! -t 0 ]');
    expect(read('secret.sh')).not.toMatch(/echo[^\n]*\$value/u);
  });

  it('035/AC-003.1 048/FR-021 opens 22, 25, 80 and 443 only, and refuses the rest', () => {
    const rules = read('files/nftables.conf');
    expect(rules).toContain('hook input priority filter; policy drop;');
    expect([...rules.matchAll(/dport (\{[^}]+\}|\S+)/gu)].map(([, ports]) => ports)).toEqual(['22', '{ 80, 443 }', '25']);
    // `flush ruleset` would also open the addresses that fail2ban closed.
    expect(rules.replace(/^\s*#.*$/gmu, '')).not.toContain('flush ruleset');
  });

  it('048/FR-005, FR-021 receives for the listed accounts only, relays for nobody outside, and has limits', () => {
    const postfix = read('files/postfix.cf');
    expect(postfix).toMatch(/^smtpd_relay_restrictions = permit_mynetworks, reject_unauth_destination$/mu);
    expect(postfix).toMatch(/^virtual_mailbox_maps = texthash:\/var\/mail\/xnurse\/virtual$/mu);
    expect(postfix).toMatch(/^mydestination =$/mu);
    expect(postfix).toMatch(/^mynetworks = 127\.0\.0\.0\/8 \[::1\]\/128$/mu);
    expect(postfix).toMatch(/^message_size_limit = \d+$/mu);
    expect(postfix).toMatch(/^smtpd_client_message_rate_limit = \d+$/mu);
    expect(read('files/fail2ban.local')).toMatch(/\[postfix\]\nenabled = true/u);
  });

  it('048/FR-022, FR-023 removes old mail and copies it encrypted', () => {
    expect(read('files/xnurse-mail-retention.service')).toContain('-mtime +89 -delete');
    expect(read('files/xnurse-mail-backup.service')).toContain('ExecStart=/usr/local/lib/xnurse/backup.sh mail');
    expect(read('backup.sh')).toContain('age -r "$AGE_RECIPIENT" -o "$partial.tar.age"');
    expect(read('setup.sh')).toContain('"$files"/xnurse-mail-*');
  });

  it('039/FR-006 keeps the cache on a local socket, with a limit, and nothing of it on disk', () => {
    const cache = read('files/redis.conf');
    expect(cache).toMatch(/^port 0$/mu);
    expect(cache).toMatch(/^unixsocketperm 770$/mu);
    expect(cache).toMatch(/^maxmemory 128mb$/mu);
    expect(cache).toMatch(/^save ""$/mu);
    expect(cache).toMatch(/^appendonly no$/mu);
    const socket = /^unixsocket (\S+)$/mu.exec(cache)![1]!;
    ['settings.sh', 'release.sh', 'panel/agent.ts', 'files/redis-server.conf']
      .forEach((name) => expect(read(name), name).toContain(socket));
  });

  it('039/FR-001 serves the pages by the names that the site gives to their files', () => {
    const limits = read('files/nginx/xnurse-limits.conf');
    const [, rules] = /map \$uri \$page_file \{([^}]*)\}/u.exec(limits)!;
    const cases = [...rules!.matchAll(/^\s*(default|"[^"]+") "([^"]+)";$/gmu)].map(([, from, to]) => ({
      fits: (uri: string) => {
        const name = from!.replaceAll('"', '');
        if (name === 'default') return false;
        return name.startsWith('~') ? new RegExp(name.slice(1), 'u').test(uri) : name === uri;
      },
      to: to!,
      other: from === 'default',
    }));
    const fileOf = (uri: string) => (cases.find(({ fits }) => fits(uri))
      ?? cases.find(({ other }) => other)!).to.replace('$uri', uri);
    ['/en', '/pt/peptides', '/en/peptides/bpc-157', '/pt/busca.json', '/sitemap.xml', '/robots.txt',
      '/molecula/bpc-157', '/en/peptides/compare/a-vs-b', '/pt/exercises/supino%20reto']
      .forEach((uri) => expect(fileOf(decodeURI(uri)), uri).toBe(`/${PageStore.fileOf(uri)}`));
  });

  it('039/AC-001.1 sends no request to the site, which only makes pages', () => {
    const config = read('files/nginx/x-coach.app.conf');
    expect(config).not.toContain('@site');
    expect(config).not.toContain('proxy_pass http://xnurse_site');
    expect(read('files/nginx/xnurse-upstreams.conf')).not.toContain('proxy_pass http://xnurse_site');
  });

  it('032/FR-004 translates the words of an address as the site does', () => {
    const limits = read('files/nginx/xnurse-limits.conf');
    const tableOf = (name: string) => {
      const [, rows = ''] = new RegExp(`map \\$raw_\\w+ \\$${name} \\{([^}]*)\\}`, 'u').exec(limits) ?? [];
      return Object.fromEntries([...rows.matchAll(/^\s*\/(\S+) \/(\S+);$/gmu)].map(([, from, to]) => [from, to]));
    };
    const source = readFileSync('apps/site/src/lib/site-locale.ts', 'utf8');
    const [, words = ''] = /const toEnglish[^{]*\{([^}]*)\}/u.exec(source)!;
    const known = [...words.matchAll(/^\s*'?([\w-]+)'?: '/gmu)].map(([, word]) => word!);
    const expected = Object.fromEntries(known
      .map((word) => [word, SiteLocale.englishPath(`/${word}`).slice(1)])
      .filter(([from, to]) => from !== to));
    expect(tableOf('english_one')).toEqual(expected);
    expect(tableOf('english_two')).toEqual(expected);
  });

  it('032/FR-004 knows every first word of the pages of the site', () => {
    const config = read('files/nginx/x-coach.app.conf');
    const [, rule = ''] = /# An address without a language[^\n]*\n\s*location ~ "([^"]+)"/u.exec(config)!;
    const unlisted = ['p', 'convite', 'internal', 'molecula', 'busca.json'];
    const pages = readdirSync('apps/site/src/app', { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !unlisted.includes(entry.name))
      .map(({ name }) => name);
    const address = new RegExp(rule, 'u');
    pages.forEach((name) => {
      expect(address.test(`/${name}`), name).toBe(true);
      expect(address.test(SiteLocale.englishPath(`/${name}`)), name).toBe(true);
    });
    ['/wp-admin', '/p/agenda/x', '/en/peptides', '/app/entrar']
      .forEach((other) => expect(address.test(other), other).toBe(false));
  });

  it('035/AC-003.2 accepts a key only', () => {
    expect(read('files/sshd.conf')).toMatch(/^PasswordAuthentication no$/mu);
    expect(read('files/sshd.conf')).toMatch(/^KbdInteractiveAuthentication no$/mu);
    expect(read('files/sshd-close-root.conf')).toMatch(/^PermitRootLogin no\nAllowUsers admin$/mu);
  });

  it('035/NFR-004 keeps no address, key, or account in its files', () => {
    // Report paths and categories only: a failing privacy check must not print its secret.
    const findings = files.flatMap((file) => ServerFilePolicy.findings(file, read(file))
      .map((category) => ({ file, category })));
    expect(findings).toEqual([]);
  });

  it('has scripts that bash can read', () => {
    files.filter((file) => file.endsWith('.sh')).forEach((file) => {
      expect(spawnSync('bash', ['-n', path.join(directory, file)], { encoding: 'utf8' }).stderr).toBe('');
    });
  });
});
