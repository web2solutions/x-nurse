import { spawn, type ChildProcess } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';

const maximumPartialLine = 3_000_000;

/** One trusted log command, owned by one subscription and stopped with that subscription. */
export default class LogFollower {
  readonly #command: readonly string[];

  readonly #onLines: (lines: string[]) => void;

  readonly #onProblem: () => void;

  #process: ChildProcess | null = null;

  #started = false;

  constructor(
    command: readonly string[],
    onLines: (lines: string[]) => void,
    onProblem: () => void,
  ) {
    this.#command = command;
    this.#onLines = onLines;
    this.#onProblem = onProblem;
  }

  get processId(): number | null {
    return this.#process?.pid ?? null;
  }

  start(stop: AbortSignal): void {
    if (stop.aborted) return;
    if (this.#started) throw new Error('A log follower can only start once.');
    this.#started = true;
    const [executable, ...commandArgs] = this.#command;
    if (!executable) throw new Error('A log follower needs a trusted command.');
    const child = spawn(executable, commandArgs, { stdio: ['ignore', 'pipe', 'ignore'] });
    this.#process = child;
    const decoder = new StringDecoder('utf8');
    let partial = '';
    let failed = false;
    const terminate = () => { child.kill(); };
    const problem = () => {
      if (!stop.aborted && !failed) {
        failed = true;
        this.#onProblem();
      }
    };
    child.stdout?.on('data', (part: Buffer) => {
      if (stop.aborted || failed) return;
      const lines = `${partial}${decoder.write(part)}`.split('\n');
      partial = lines.pop() ?? '';
      if (partial.length > maximumPartialLine
        || lines.some((line) => line.length > maximumPartialLine)) {
        problem();
        terminate();
        return;
      }
      if (lines.length > 0) this.#onLines(lines);
    });
    child.on('error', problem);
    child.on('close', () => {
      stop.removeEventListener('abort', terminate);
      this.#process = null;
      // A following command is expected to stay open until its subscription ends.
      problem();
    });
    stop.addEventListener('abort', terminate, { once: true });
    // Abort may have happened between the initial check and the listener registration.
    if (stop.aborted) terminate();
  }
}
