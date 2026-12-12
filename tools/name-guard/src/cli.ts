import { execFileSync } from 'node:child_process';
import os from 'node:os';
import NameGuard from './name-guard.ts';
import NameGuardCommand from './name-guard-command.ts';
import PatternSource from './pattern-source.ts';

/*
 * Entry of `bun run guard staged | message <file> | history` (constitution IX, XNU-1).
 * Fails closed: without a blocked-name list, nothing passes.
 */
const patterns = new PatternSource(process.env, os.homedir()).load();
if (!patterns) {
  process.stderr.write('name-guard: no blocked-name list. Set NAME_GUARD_PATTERNS or create '
    + '~/.config/x-nurse/name-guard (one name per line, outside the repository).\n');
  process.exitCode = 2;
} else {
  const git = (args: string[]) => execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
  });
  const write = (text: string) => process.stderr.write(text);
  const command = new NameGuardCommand(new NameGuard(patterns), git, write);
  process.exitCode = command.run(process.argv[2] ?? '', process.argv[3]);
}
