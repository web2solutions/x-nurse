import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import NameGuard from './name-guard.ts';
import NameGuardCommand from './name-guard-command.ts';
import PatternSource from './pattern-source.ts';

// A stand-in term: the real name is never written in the repository (constitution IX).
const term = 'zebratrail';
const guard = new NameGuard([` ${term.toUpperCase()} `, '']);

function command(outputs: Record<string, string>) {
  const written: string[] = [];
  const git = (args: string[]) => outputs[args.join(' ')] ?? '';
  return { run: new NameGuardCommand(guard, git, (t) => written.push(t)), written };
}

describe('NameGuard (XNU-1)', () => {
  it('matches case-insensitively and refuses an empty list', () => {
    expect(guard.matches(`about ${term}`)).toBe(true);
    expect(guard.matches('about nothing')).toBe(false);
    expect(() => new NameGuard([' ', ''])).toThrow('empty');
  });

  it('rejects a staged change that adds the name and passes a normal one', () => {
    const blocked = command({ 'diff --cached -U0 --no-color': '+++ b/a.md\n+says Zebratrail here\n' });
    expect(blocked.run.run('staged')).toBe(1);
    expect(blocked.written.join('')).not.toContain(term);

    const removed = command({ 'diff --cached -U0 --no-color': `--- a/a.md\n-said ${term}\n+says nothing\n` });
    expect(removed.run.run('staged')).toBe(0);
  });

  it('rejects a staged file name with the name', () => {
    const blocked = command({ 'diff --cached --name-only': `docs/${term}.md\n` });
    expect(blocked.run.run('staged')).toBe(1);
  });

  it('rejects a commit message with the name and ignores comment lines', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'name-guard-'));
    const bad = path.join(dir, 'bad');
    const good = path.join(dir, 'good');
    writeFileSync(bad, `docs: mention ${term}\n`);
    writeFileSync(good, `docs: normal\n# ${term} in a comment\n`);
    expect(command({}).run.run('message', bad)).toBe(1);
    expect(command({}).run.run('message', good)).toBe(0);
  });

  it('lists history commits with a hit in the message, a file name, or an added line', () => {
    const marker = '\u0000commit:';
    const log = [
      `${marker}aaa`, 'feat: clean', 'diff --git a/x b/x', `-old ${term} removed`, '+new text',
      `${marker}bbb`, `fix: mention ${term}`,
      `${marker}ccc`, 'docs: clean', `+added ${term}`,
      `${marker}ddd`, 'docs: list', `- bullet about ${term}`,
    ].join('\n');
    const range = `log origin/dev..HEAD -p --no-color ${NameGuardCommand.format}`;
    const result = command({
      [range]: log,
      [`log --all -p --no-color ${NameGuardCommand.format}`]: `${marker}old\nfix: mention ${term}\n`,
    });
    expect(result.run.run('history')).toBe(1);
    expect(result.written.join('')).toContain('bbb\nccc\nddd');
    expect(result.written.join('')).not.toContain('old');
    expect(command({}).run.run('history')).toBe(0);
  });

  it('prints usage for an unknown mode', () => {
    const result = command({});
    expect(result.run.run('other')).toBe(2);
    expect(result.written.join('')).toContain('usage');
  });
});

describe('PatternSource (XNU-1)', () => {
  it('reads the CI secret first, then a file outside the repository', () => {
    expect(new PatternSource({ NAME_GUARD_PATTERNS: 'a,b' }, '/none').load()).toEqual(['a', 'b']);
    const dir = mkdtempSync(path.join(os.tmpdir(), 'name-guard-home-'));
    const file = path.join(dir, 'list');
    writeFileSync(file, 'one\ntwo\n');
    expect(new PatternSource({ NAME_GUARD_FILE: file }, '/none').load()).toEqual(['one', 'two', '']);
    expect(new PatternSource({}, dir).load()).toBeUndefined();
  });
});
