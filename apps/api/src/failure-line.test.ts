import { describe, expect, it } from 'bun:test';
import FailureLine from './failure-line';

describe('FailureLine (002/AC-032.2)', () => {
  it('keeps the class, the code, and the place, and drops the message', () => {
    const error = Object.assign(new Error('invalid input "0.5 mg Creatina"\n  second line'), {
      name: 'SequelizeDatabaseError', original: { code: '22P02' },
    });
    const line = FailureLine.of(error);
    expect(line).toMatch(/^SequelizeDatabaseError code=22P02 at .+failure-line\.test\.ts:\d+:\d+/u);
    expect(line).not.toContain('Creatina');
    expect(line).not.toContain('second line');
    expect(line).not.toContain('\n');
  });

  it('reads a system code, and never prints an odd name or a thrown value', () => {
    const refused = Object.assign(new Error('x'), { code: 'ECONNREFUSED' });
    expect(FailureLine.of(refused)).toStartWith('Error code=ECONNREFUSED');
    const odd = Object.assign(new Error('x'), { name: 'a secret phrase', code: 7 });
    delete (odd as { stack?: string }).stack;
    expect(FailureLine.of(odd)).toBe('Error code=none');
    expect(FailureLine.of('0.5 mg')).toBe('UnknownError');
  });
});
