import { GitCommitHorizontal, GitPullRequest } from 'lucide-react';
import type { CommitsView } from '../../../outside.ts';
import { useAsk } from '../../live.ts';
import { Waiting } from '../../shell/shells.tsx';
import { moment, short, whole } from '../../words.ts';

const isCommit = (value: string | null | undefined): value is string => /^[a-f\d]{7,64}$/u.test(value ?? '');
export const useCommits = (from: string | null | undefined, to: string | null | undefined) => useAsk<CommitsView>(
  isCommit(from) && isCommit(to) && from !== to ? { kind: 'commits', from, to } : null,
);
/** `Merge pull request #12 from a/b` says nothing to who reads it. */
export const plain = (title: string) => title.replace(/^Merge pull request (#\d+) from \S+$/u, 'Junta o pedido $1').replace(/^Merge pull request (#\d+): /u, '$1 ');

const kinds: Readonly<Record<string, readonly [string, string]>> = {
  feat: ['Novo', 'bg-chart-1/20 text-chart-1'], fix: ['Correção', 'bg-good/15 text-good'], perf: ['Mais rápido', 'bg-chart-3/20 text-chart-3'],
};
const partsOf = (title: string) => {
  const [, kind, rest] = /^(\w+)(?:\([^)]*\))?!?: (.+)$/u.exec(title) ?? [];
  return kind && rest ? { kind: kinds[kind] ?? ['Interno', 'bg-muted text-muted-foreground'] as const, words: rest } : { kind: null, words: plain(title) };
};

export function Commits({
  found, problem, busy, none,
}: { found: CommitsView | null; problem: string | null; busy: boolean; none: string }) {
  if (problem) return <p className="text-[13px] text-muted-foreground">Sem os títulos: {problem}</p>;
  if (!found) return busy ? <Waiting rows={2} /> : <p className="text-[13px] text-muted-foreground">{none}</p>;
  return (
    <>
      <ul className="grid gap-1">
        {found.commits.map(({
          sha, title, author, at, url,
        }) => {
          const { kind, words } = partsOf(title);
          const Icon = kind ? GitCommitHorizontal : GitPullRequest;
          return (
            <li key={sha} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-[13px] odd:bg-muted/30"><Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1"><a href={url} target="_blank" rel="noopener" className="block truncate text-foreground no-underline hover:underline" title={title}>{words}</a><span className="text-xs text-muted-foreground">{author} · {moment(at)} · <code className="text-xs">{short(sha)}</code></span></span>
              {kind ? <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${kind[1]}`}>{kind[0]}</span> : null}</li>
          );
        })}
      </ul>
      {found.total > found.commits.length ? <p className="mt-2 text-xs text-muted-foreground">e mais {whole(found.total - found.commits.length)}</p> : null}
    </>
  );
}
