/**
 * 048/NFR-002: what the record of actions keeps. Of the mail, only what was done to the server:
 * never an address or a text, neither in what was asked nor in what was answered.
 */
export default function mailRecord<R extends { ok: boolean; message: string }>(
  name: string,
  settings: unknown,
  reply: R,
): { settings: unknown; reply: { ok: boolean; message: string } } {
  if (!name.startsWith('mail-')) return { settings, reply };
  const { what } = Object(settings) as { what?: unknown };
  return {
    settings: name === 'mail-admin' ? { what } : null,
    reply: { ok: reply.ok, message: reply.ok ? 'Feito.' : 'Não foi feito.' },
  };
}
