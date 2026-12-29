import { describe, expect, it } from 'bun:test';
import ErrorScanner from './error-scanner.ts';

const scan = (text: string) => new ErrorScanner().scan('planted.ts', text);

describe('ErrorScanner (038/AC-001.1, AC-009.1)', () => {
  it('finds an error without a kind', () => {
    expect(scan([
      "throw new Error('a');",
      "const wrong = RangeError('b');",
      'class Own extends Error {}',
      "throw new BackendError('internal', 'a.b', 'c');",
      'class Kind extends BackendError {}',
      'if (error instanceof Error) { note(error.message); }',
    ].join('\n')).plain).toEqual([1, 2, 3]);
  });

  it('finds a place that lets an error end in silence', () => {
    expect(scan([
      'try { go(); } catch { done = true; }',
      'try { go(); } catch (error) { if (bad) { report(error); } }',
      'go().catch(() => undefined);',
      'go().catch(() => { count += 1; });',
    ].join('\n')).silent).toEqual([1, 2, 3, 4]);
  });

  it('accepts a place that throws, reports, or says why', () => {
    expect(scan([
      'try { go(); } catch (error) { note(); throw error; }',
      'try { go(); } catch (error) { this.#report(error); }',
      'try { go(); } catch (error) { return this.#trace.fail(error); }',
      'try { go(); } catch {',
      '  // Expected: the file is new.',
      '  done = true;',
      '}',
      'go().catch((error) => { report(error); });',
      '// Expected: the browser went away.',
      'go().catch(() => undefined);',
    ].join('\n')).silent).toEqual([]);
  });

  it('accepts no comment that gives no reason', () => {
    expect(scan([
      'try { go(); } catch {',
      '  // Expected:',
      '  done = true;',
      '}',
      '// Go on.',
      'go().catch(() => undefined);',
    ].join('\n')).silent).toEqual([1, 6]);
  });
});
