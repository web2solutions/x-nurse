import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
  const listed = execFileSync('git', ['ls-files', '-z'], {
    cwd: directory,
    encoding: 'utf8',
  });
  return listed.split('\0').filter(Boolean).flatMap((relative) => {
    const text = readFileSync(path.join(directory, relative), 'utf8');
    return secretFindings(text).map((finding) => `${relative}: ${finding}`);
  });
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  const findings = scanTrackedFiles(new URL('../../../', import.meta.url));
  if (findings.length > 0) {
    process.stderr.write(`${findings.join('\n')}\n`);
    process.exitCode = 1;
  }
}
