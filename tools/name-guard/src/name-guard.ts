/**
 * Blocks the confidential reference name (constitution IX, XNU-1). The name itself is never
 * stored in the repository: it comes from `NAME_GUARD_PATTERNS` (CI secret) or from a file
 * outside the repository. Reports name the place of a hit, never the matched text.
 */
export default class NameGuard {
  private readonly patterns: string[];

  constructor(patterns: string[]) {
    this.patterns = patterns.map((p) => p.trim().toLowerCase()).filter((p) => p.length > 0);
    if (this.patterns.length === 0) {
      throw new Error('The blocked-name list is empty.');
    }
  }

  matches(text: string): boolean {
    const lower = text.toLowerCase();
    return this.patterns.some((pattern) => lower.includes(pattern));
  }

  /** Lines added in a unified diff, without the `+++` file header. */
  addedLinesMatch(diff: string): boolean {
    return diff.split('\n')
      .some((line) => line.startsWith('+') && !line.startsWith('+++') && this.matches(line));
  }

  /** Commits whose message, file names, or added lines hold a blocked name. */
  commitsWithHits(log: string, marker: string): string[] {
    const hits = new Set<string>();
    let commit = '';
    let inDiff = false;
    log.split('\n').forEach((line) => {
      if (line.startsWith(marker)) {
        commit = line.slice(marker.length);
        inDiff = false;
        return;
      }
      if (line.startsWith('diff --git ')) {
        inDiff = true;
      }
      if (inDiff && line.startsWith('-') && !line.startsWith('---')) {
        return;
      }
      if (commit && this.matches(line)) {
        hits.add(commit);
      }
    });
    return [...hits];
  }
}
