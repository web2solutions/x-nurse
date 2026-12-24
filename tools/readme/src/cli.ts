import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import LinearStatus from './linear-status.ts';
import StatusBoard from './status-board.ts';

// bun run readme:linear <file> — draws the task board of the README (026/FR-009, FR-010).
// The file is written last, so a Linear error leaves no image behind.
if (import.meta.main) {
  try {
    const [file] = process.argv.slice(2);
    if (!file) throw new Error('Expected an output file.');
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const board = await new LinearStatus(LinearStatus.key(process.env, homedir())).read();
    writeFileSync(file, new StatusBoard(board).render(commit, new Date()));
    process.stdout.write(`readme:linear: ${board.total} issues of team XNU drawn.\n`);
  } catch (error) {
    process.stderr.write(`readme:linear: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
