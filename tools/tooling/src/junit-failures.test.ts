import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from 'bun:test';

const source = path.resolve(import.meta.dir, '../../..');
const file = 'tools/sample.test.ts';
const title = 'private-title-DO-NOT-PRINT';
const id = createHash('sha256').update(`${file}\0${title}`).digest('hex');
const receipt = `JUnit failure: ${file} ${id} failed line=7 column=2`;
const xml = (attributes = '', content = '<failure message="private message">private body</failure>') => (
  `<testsuites><testsuite><testcase file="${file}" name="${title}" ${attributes}>${content}</testcase></testsuite></testsuites>`
);

async function fixture(use: (root: string) => void | Promise<void>) {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-junit-failure-'));
  mkdirSync(path.join(root, 'tools'), { recursive: true });
  writeFileSync(path.join(root, file), '// registered test fixture\n');
  const initialized = spawnSync('git', ['init', '-q', root]);
  expect(initialized.status).toBe(0);
  try { await use(root); } finally { rmSync(root, { recursive: true, force: true }); }
}

test('024/FR-013 emits only validated failure identities and numeric testcase locations', async () => fixture(async (root) => {
  const { default: JunitFailures } = await import('./junit-failures.ts');
  const reader = new JunitFailures(root);
  expect(reader.lines(xml('line="7" column="2"'))).toEqual([receipt]);
  const output = reader.lines(xml('line="private" column="-2"')).join('\n');
  expect(output).toBe(`JUnit failure: ${file} ${id} failed`);
  expect(output).not.toMatch(/private|message|body|testcase|failure=/u);
  expect(reader.lines(xml('', '<error>secret error</error>')))
    .toEqual([`JUnit failure: ${file} ${id} error`]);
  expect(reader.lines(xml('', '<skipped/>'))).toEqual([]);
  expect(reader.lines(xml('', '<system-out>private output</system-out>'))).toEqual([]);
}));

test('024/FR-013 rejects unregistered, escaping and symlink paths without printing them', async () => fixture(async (root) => {
  const { default: JunitFailures } = await import('./junit-failures.ts');
  const reader = new JunitFailures(root);
  const outside = mkdtempSync(path.join(tmpdir(), 'xnu-private-'));
  try {
    writeFileSync(path.join(outside, 'private.test.ts'), '// private\n');
    symlinkSync(path.join(outside, 'private.test.ts'), path.join(root, 'tools/link.test.ts'));
    ['../../private.test.ts', '/private/private.test.ts', 'tools/missing.test.ts', 'tools/link.test.ts', 'tools/../tools/sample.test.ts'].forEach((unsafe) => {
      expect(reader.lines(xml().replace(`file="${file}"`, `file="${unsafe}"`))).toEqual([]);
    });
    expect(reader.lines(xml().replace(`file="${file}"`, `file="${path.join(root, file)}"`)))
      .toEqual([`JUnit failure: ${file} ${id} failed`]);
  } finally { rmSync(outside, { recursive: true, force: true }); }
}));

test('024/FR-013 parses XML rather than fake testcase text and discards damaged reports', async () => fixture(async (root) => {
  const { default: JunitFailures } = await import('./junit-failures.ts');
  const reader = new JunitFailures(root);
  expect(reader.lines(xml('', `<system-out><![CDATA[${xml()}]]></system-out>`))).toEqual([]);
  expect(reader.lines(`<testsuites><system-out>${xml()}</system-out></testsuites>`)).toEqual([]);
  expect(reader.lines(`<testsuites><testsuite><system-out>${xml()}</system-out></testsuite></testsuites>`)).toEqual([]);
  expect(reader.lines(`${xml()}<broken>`)).toEqual([]);
  expect(reader.lines(`<!DOCTYPE testsuites [<!ENTITY private "secret">]>${xml()}`)).toEqual([]);
  expect(reader.lines(xml().replace('<failure', '<nested><failure').replace('</failure>', '</failure></nested>'))).toEqual([]);
}));

test('024/FR-013 reads real pinned Bun JUnit without exposing its test title or failure body', async () => fixture(async (root) => {
  const { default: JunitFailures } = await import('./junit-failures.ts');
  const report = path.join(root, 'report.xml');
  writeFileSync(path.join(root, file), `import { expect, test } from 'bun:test';\ntest('${title}', () => expect('private body').toBe('private expected'));\n`);
  const result = spawnSync(process.execPath, ['test', '--reporter=junit', `--reporter-outfile=${report}`, `./${file}`], {
    cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH },
  });
  expect(result.status).toBe(1);
  const output = new JunitFailures(root).lines(readFileSync(report, 'utf8'));
  expect(output).toHaveLength(1);
  expect(output[0]).toMatch(new RegExp(`^JUnit failure: tools/sample\\.test\\.ts ${id} failed(?: line=[1-9][0-9]*)?(?: column=[1-9][0-9]*)?$`, 'u'));
  expect(output.join('\n')).not.toContain('private');
}));

test('024/FR-013 the existing coverage filter retains only the exact sanitized receipt', () => {
  const result = spawnSync('bash', [path.join(source, '.circleci/coverage-log.sh')], {
    input: [receipt, `${receipt} private body`, 'JUnit failure: ../../private.test.ts secret failed', '<div>private DOM</div>', title].join('\n'),
    encoding: 'utf8',
  });
  expect(result.status).toBe(0);
  expect(result.stdout).toBe(`${receipt}\n`);
  expect(result.stderr).toBe('');
});

test('024/FR-013 common wrapper prints sanitized Bun failures for either provider and keeps the original status', async () => fixture(async (root) => {
  const report = path.join(root, 'test-results/bun-coverage.xml');
  ['.circleci', 'bin', 'test-results', 'tools/affected/src', 'tools/tooling/src', 'tools/toolchain'].forEach((dir) => mkdirSync(path.join(root, dir), { recursive: true }));
  copyFileSync(path.join(source, '.circleci/test-suite.sh'), path.join(root, '.circleci/test-suite.sh'));
  writeFileSync(path.join(root, 'tools/toolchain/runtime.cjs'), '');
  writeFileSync(path.join(root, 'tools/affected/src/smarter-discover.ts'), `process.stdout.write('${file}\\n');\n`);
  writeFileSync(path.join(root, 'tools/affected/src/smarter-coverage.ts'), `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(report)}, ${JSON.stringify(xml('line="7" column="2"'))});\nprocess.exit(7);\n`);
  writeFileSync(path.join(root, 'bin/circleci'), `#!/bin/sh\n'${process.execPath}' tools/affected/src/smarter-coverage.ts\n`, { mode: 0o700 });
  symlinkSync(path.join(source, 'tools/tooling/src/junit-failures.ts'), path.join(root, 'tools/tooling/src/junit-failures.ts'));
  const run = (extra: Record<string, string> = {}) => spawnSync('bash', ['.circleci/test-suite.sh', 'bun-coverage'], {
    cwd: root,
    encoding: 'utf8',
    env: {
      PATH: `${path.join(root, 'bin')}:${process.env.PATH}`,
      XNU_CI_NODE_INDEX: '0',
      XNU_CI_NODE_TOTAL: '1',
      ...extra,
    },
  });
  [{}, { CIRCLECI: 'true' }].forEach((env) => {
    const result = run(env);
    expect(result.status).toBe(7);
    expect(result.stdout).toContain(`${receipt}\n`);
    expect(result.stdout + result.stderr).not.toContain('private');
  });
  const missingIndex = run({ XNU_CI_NODE_INDEX: '' });
  expect(missingIndex.status).not.toBe(0);
  expect(missingIndex.stdout).toBe('');
  writeFileSync(report, xml('line="7" column="2"'));
  writeFileSync(path.join(root, 'tools/affected/src/smarter-discover.ts'), 'process.exit(8);\n');
  const early = run();
  expect(early.status).toBe(8);
  expect(early.stdout + early.stderr).toBe('');
  writeFileSync(report, xml('line="7" column="2"'));
  writeFileSync(path.join(root, 'bin/circleci'), '#!/bin/sh\nexit 8\n', { mode: 0o700 });
  const earlyCircle = run({ CIRCLECI: 'true' });
  expect(earlyCircle.status).toBe(8);
  expect(earlyCircle.stdout + earlyCircle.stderr).toBe('');
  writeFileSync(path.join(root, 'tools/affected/src/smarter-discover.ts'), `process.stdout.write('${file}\\n');\n`);
  writeFileSync(path.join(root, 'tools/affected/src/smarter-coverage.ts'), 'process.exit(0);\n');
  expect(run().status).toBe(0);
  expect(run().stdout).toBe('');
  writeFileSync(path.join(root, 'tools/affected/src/smarter-coverage.ts'), 'process.exit(9);\n');
  rmSync(report, { force: true });
  expect(run().status).toBe(9);
  const helper = path.join(root, 'tools/tooling/src/junit-failures.ts');
  rmSync(helper);
  writeFileSync(helper, 'throw new Error("private helper failure");\n');
  const broken = run();
  expect(broken.status).toBe(9);
  expect(broken.stdout + broken.stderr).toBe('');
}));

test('024/FR-013 distinguishes real Bun failures with the same leaf name in different describes', async () => fixture(async (root) => {
  const { default: JunitFailures } = await import('./junit-failures.ts');
  const report = path.join(root, 'report.xml');
  writeFileSync(path.join(root, file), `import { describe, expect, test } from 'bun:test';
    describe('private first', () => test('same', () => expect(1).toBe(2)));
    describe('private second', () => test('same', () => expect(3).toBe(4)));`);
  const result = spawnSync(process.execPath, ['test', '--reporter=junit', `--reporter-outfile=${report}`, `./${file}`], {
    cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH },
  });
  expect(result.status).toBe(1);
  const output = new JunitFailures(root).lines(readFileSync(report, 'utf8'));
  expect(output).toHaveLength(2);
  expect(new Set(output).size).toBe(2);
  expect(output.join('\n')).not.toContain('private');
}));
