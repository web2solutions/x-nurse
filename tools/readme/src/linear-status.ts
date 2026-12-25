import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export type State = { name: string; type: string; count: number };
export type Board = { total: number; states: State[] };
type Issue = { state: { name: string; type: string } };
type Page = { nodes: Issue[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const TYPE_ORDER = ['triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled', 'duplicate'];
const QUERY = `query ($after: String) {
  issues(first: 250, after: $after, filter: { team: { key: { eq: "XNU" } } }) {
    nodes { identifier state { name type } }
    pageInfo { hasNextPage endCursor }
  }
}`;

/** Counts the issues of the Linear team XNU by workflow state (026/FR-009). */
export default class LinearStatus {
  constructor(private readonly key: string, private readonly fetcher: Fetch = fetch) {}

  /** LINEAR_API_KEY, or the token file every agent of this repository uses. */
  static key(env: Record<string, string | undefined>, home: string): string {
    if (env.LINEAR_API_KEY) return env.LINEAR_API_KEY.trim();
    const candidates = [
      env.LINEAR_TOKEN_FILE, path.join(home, 'apps', '.linear'), path.join(home, '.linear'),
    ].filter((candidate) => candidate !== undefined);
    const file = candidates.find((candidate) => existsSync(candidate));
    if (!file) throw new Error('Set LINEAR_API_KEY, or LINEAR_TOKEN_FILE to a token file.');
    return readFileSync(file, 'utf8').trim();
  }

  private async page(after: string | null): Promise<Page> {
    const response = await this.fetcher('https://api.linear.app/graphql', {
      method: 'POST',
      headers: { Authorization: this.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: after ? { after } : {} }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Linear answered HTTP ${response.status}.`);
    const body = await response.json() as { data?: { issues?: Page }; errors?: unknown[] };
    if (body.errors?.length || !body.data?.issues) throw new Error('Linear refused the query.');
    return body.data.issues;
  }

  async read(): Promise<Board> {
    const issues: Issue[] = [];
    let after: string | null = null;
    do {
      // Each page needs the cursor of the one before it.
      // eslint-disable-next-line no-await-in-loop
      const { nodes, pageInfo }: Page = await this.page(after);
      issues.push(...nodes);
      after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
    } while (after);
    // An empty team means a wrong key or team, never an empty board.
    if (!issues.length) throw new Error('Linear returned no issues for team XNU.');
    return { total: issues.length, states: LinearStatus.aggregate(issues) };
  }

  private static aggregate(issues: Issue[]): State[] {
    const states = new Map<string, State>();
    issues.forEach(({ state: { name, type } }) => {
      const entry = states.get(name) ?? { name, type, count: 0 };
      entry.count += 1;
      states.set(name, entry);
    });
    // A state type that Linear adds later goes last.
    const order = (state: State) => (TYPE_ORDER.indexOf(state.type) + TYPE_ORDER.length + 1)
      % (TYPE_ORDER.length + 1);
    return [...states.values()].sort((a, b) => order(a) - order(b) || b.count - a.count);
  }
}
