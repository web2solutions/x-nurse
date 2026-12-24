import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import type { Board } from './linear-status.ts';
import LinearStatus from './linear-status.ts';
import StatusBoard from './status-board.ts';

/** bun run readme:linear <file> draws the task board of the README (026/FR-009, FR-010). */
export default class ReadmeCli {
  constructor(
    private readonly source: () => { read(): Promise<Board> } = () => (
      new LinearStatus(LinearStatus.key(process.env, homedir()))
    ),
  ) {}

  /** The file is written last, so a Linear error leaves no image behind. */
  async execute([file]: string[]): Promise<string> {
    if (!file) throw new Error('Expected an output file.');
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const board = await this.source().read();
    writeFileSync(file, new StatusBoard(board).render(commit, new Date()));
    return `${board.total} issues of team XNU drawn.`;
  }
}

if (import.meta.main) {
  try {
    process.stdout.write(`readme:linear: ${await new ReadmeCli().execute(process.argv.slice(2))}\n`);
  } catch (error) {
    process.stderr.write(`readme:linear: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
