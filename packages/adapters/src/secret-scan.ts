import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const patterns: { name: string; pattern: RegExp }[] = [
  { name: 'private-key', pattern: /-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----/ },
  { name: 'aws-access-key', pattern: /AKIA[0-9A-Z]{16}/ },
  { name: 'github-token', pattern: /ghp_[A-Za-z0-9]{36}/ },
  { name: 'stripe-live-key', pattern: /sk_live_[0-9a-zA-Z]{10,}/ },
  { name: 'slack-token', pattern: /xox[baprs]-[0-9a-zA-Z-]{10,}/ },
];

export function secretFindings(text: string): string[] {
  return patterns
    .filter((entry) => entry.pattern.test(text))
    .map((entry) => entry.name);
}

export function scanTrackedFiles(root: URL): string[] {
  const directory = fileURLToPath(root);
  // A git hook exports GIT_DIR and GIT_INDEX_FILE. Drop them so the scan reads the
  // repository at `root`, not the one whose hook is running.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );
  const listed = execFileSync('git', ['ls-files', '-z'], {
    cwd: directory,
    encoding: 'utf8',
    env,
  });
  return listed.split('\0').filter(Boolean).flatMap((relative) => {
    const file = path.join(directory, relative);
    // A tracked link to a folder has no text; the files of that folder are listed by themselves.
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
      return [];
    }
    const text = readFileSync(file, 'utf8');
    return secretFindings(text).map((finding) => `${relative}: ${finding}`);
  });
}

export function writeStderr(text: string): void {
  process.stderr.write(text);
}

export function reportTrackedSecrets(
  root: URL,
  write: (text: string) => void,
): number {
  const findings = scanTrackedFiles(root);
  if (findings.length > 0) {
    write(`${findings.join('\n')}\n`);
    return 1;
  }
  return 0;
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = reportTrackedSecrets(new URL('../../../', import.meta.url), writeStderr);
}
