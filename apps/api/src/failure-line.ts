type Failure = { name?: unknown; code?: unknown; original?: { code?: unknown } };

const word = /^\w{1,60}$/u;

function known(value: unknown): string | null {
  return typeof value === 'string' && word.test(value) ? value : null;
}

/**
 * What the log says about an unexpected error (002/AC-032.2): its class, its database or system
 * code, and where it was thrown. The message stays out, because a database error quotes the value
 * it refused and that value can be health data.
 */
export default class FailureLine {
  static of(error: unknown): string {
    if (!(error instanceof Error)) return 'UnknownError';
    const { name, code, original } = error as Failure;
    const frames = (error.stack ?? '').split('\n')
      .map((line) => line.trim())
      .filter((line) => /^at .+:\d+:\d+\)?$/u.test(line))
      .slice(0, 5);
    return [
      known(name) ?? 'Error',
      `code=${known(original?.code) ?? known(code) ?? 'none'}`,
      ...frames,
    ].join(' ');
  }
}
