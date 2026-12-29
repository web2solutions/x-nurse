import { connect } from 'node:net';
import { createInterface } from 'node:readline';
import type { Words } from './site-notice.ts';

export type MailSettings = { port: number; from: string; to: string };

const host = '127.0.0.1';
const longestMs = 15_000;
const address = /^[^\s<>@]+@[^\s<>@]+$/u;

/** The sender and the owner, from the settings of the API. An error never says an address. */
export function mailSettings(text: string): MailSettings {
  const value = (name: string) => (
    new RegExp(`^${name}=["']?([^"'\\n]*)["']?\\s*$`, 'mu').exec(text)?.[1]?.trim() ?? '');
  const [from, to] = [value('MAIL_FROM'), value('SECURITY_MAIL_TO')];
  if (!address.test(from) || !address.test(to)) {
    throw new Error('MAIL_FROM or SECURITY_MAIL_TO is missing');
  }
  return { port: Number(value('SMTP_PORT')) || 25, from, to };
}

const base64 = (text: string) => Buffer.from(text).toString('base64');

/** Gives one message to the mail program of this server, which keeps it until it is delivered. */
export async function sendMail(
  { port, from, to }: MailSettings,
  { subject, text }: Words,
): Promise<void> {
  const socket = connect({ host, port });
  const lines = createInterface({ input: socket });
  let failed = false;
  socket.setTimeout(longestMs, () => socket.destroy());
  socket.on('error', () => { failed = true; });
  socket.on('close', () => lines.close());
  const answers = lines[Symbol.asyncIterator]();
  const accepted = async (step: string, code: string): Promise<void> => {
    const { value, done } = await answers.next()
      .catch(() => ({ value: '', done: true }));
    if (done || failed) {
      throw new Error(`the mail program did not answer ${step}`);
    }
    // A line with a dash after the code is followed by another one.
    if (value[3] === '-') {
      await accepted(step, code);
    } else if (!value.startsWith(code)) {
      throw new Error(`the mail program refused ${step}: ${value.slice(0, 3)}`);
    }
  };
  const say = async (step: string, words: string, code: string): Promise<void> => {
    socket.write(`${words}\r\n`);
    await accepted(step, code);
  };
  try {
    await accepted('the connection', '220');
    await say('EHLO', 'EHLO localhost', '250');
    await say('the sender', `MAIL FROM:<${from}>`, '250');
    await say('the owner', `RCPT TO:<${to}>`, '250');
    await say('DATA', 'DATA', '354');
    await say('the message', [
      `From: X-Nurse <${from}>`,
      `To: <${to}>`,
      `Subject: =?UTF-8?B?${base64(subject)}?=`,
      `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
      'Auto-Submitted: auto-generated',
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      ...base64(text).match(/.{1,76}/gu)!,
      '.',
    ].join('\r\n'), '250');
    socket.write('QUIT\r\n');
  } finally {
    socket.end();
  }
}
