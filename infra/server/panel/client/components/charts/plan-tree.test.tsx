import { describe, expect, it } from 'bun:test';
import { branchOf } from './plan-tree.tsx';

describe('the tree of a plan (040/FR-006)', () => {
  it('puts each step under the last one above it', () => {
    const step = (words: string, depth: number) => ({
      depth, words, detail: '', rows: 1, sharePercent: 0,
    });
    const root = branchOf([step('join', 0), step('scan', 1), step('hash', 1), step('read', 2)]);
    expect(root?.children.map(({ step: { words }, children }) => [words, children.map((each) => each.step.words)])).toEqual([['scan', []], ['hash', ['read']]]);
    expect(branchOf([])).toBeNull();
  });
});
