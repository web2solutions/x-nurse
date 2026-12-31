/** Where the next page of a list starts: the time and the name of the last row that was shown. */
export const placeOf = (at: number | undefined, key: string | undefined): string | null => (
  at === undefined || key === undefined ? null : Buffer.from(`${at} ${key}`).toString('base64url'));

/** A page of a browser sends it back, so only the form that the panel writes is read. */
export function readPlace(before: string | null): { at: number; key: string } {
  if (before === null) return { at: Number.MAX_SAFE_INTEGER, key: '' };
  const [, at, key] = /^(\d{1,16}) ([\w.:/-]{1,120})$/u.exec(Buffer.from(before, 'base64url').toString('utf8')) ?? [];
  if (at === undefined || key === undefined) throw new Error('A posição desta lista é inválida.');
  return { at: Number(at), key };
}
