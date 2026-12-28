import { describe, expect, it } from 'bun:test';
import BackendError, { errorKinds, type ErrorKind } from './backend-error';

describe('BackendError (038/FR-001, FR-014)', () => {
  it('gives the status of each kind', () => {
    (Object.keys(errorKinds) as ErrorKind[]).forEach((kind) => (
      expect(new BackendError(kind, `a.${kind}`, 'words').status).toBe(errorKinds[kind])));
    expect(BackendError.statusOf(new Error('x'))).toBe(500);
  });

  it('gives all its data and its causes when it is serialized, and a circle does not stop it (AC-014.1)', () => {
    const foreign = Object.assign(new Error('refused 0.5 mg'), {
      name: 'SequelizeDatabaseError',
      original: Object.assign(new Error('0.5 mg'), {
        code: '23505', table: 'doses', constraint: 'doses_key', detail: '0.5 mg',
      }),
    });
    const middle = new BackendError('dependency', 'store.away', 'The store did not answer.', { cause: foreign });
    const error = new BackendError('conflict', 'dose.taken', 'The dose exists.', { cause: middle, meta: { attempt: 2 } });
    const read = JSON.parse(JSON.stringify(error)) as ReturnType<BackendError['toJSON']>;
    expect(read).toMatchObject({
      name: 'BackendError', kind: 'conflict', code: 'dose.taken', status: 409, message: 'The dose exists.', meta: { attempt: 2 },
    });
    expect(read.place).toContain('backend-error.test.ts');
    expect(read.causes.map(({ name, code }) => `${name} ${code}`))
      .toEqual(['BackendError store.away', 'SequelizeDatabaseError 23505', 'Error 23505']);
    expect(JSON.stringify(read)).not.toContain('0.5 mg');
    expect(BackendError.metaOf(foreign)).toEqual({ table: 'doses', constraint: 'doses_key' });
    const circle = new Error('a');
    Object.assign(circle, { cause: circle });
    expect(BackendError.causesOf(circle)).toEqual([]);
  });

  it('describes a value that is no error', () => {
    expect(BackendError.describe('text')).toEqual({
      name: 'UnknownError', code: 'none', place: '', message: '[hidden]',
    });
    expect(BackendError.describe(Object.assign(new Error('x'), { name: 'a b', stack: '' }))).toMatchObject({ name: 'Error', place: '' });
    expect(BackendError.metaOf(null)).toEqual({});
  });
});
