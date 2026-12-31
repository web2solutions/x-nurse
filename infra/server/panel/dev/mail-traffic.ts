import { connect } from 'node:net';
import { createInterface } from 'node:readline';
import { domain } from '../webmail.ts';

/**
 * 048: connections for the drawings of the laboratory, each said to come from an address of the
 * documentation (RFC 5737). The mail program refuses or keeps them as it does with a real one.
 */
async function talk(ip: string, lines: readonly string[]): Promise<void> {
  const socket = connect({ host: '127.0.0.1', port: 25 });
  const answers = createInterface({ input: socket })[Symbol.asyncIterator]();
  const answer = async (): Promise<void> => {
    const { value, done } = await answers.next();
    if (!done && value[3] === '-') await answer();
  };
  await answer();
  // eslint-disable-next-line no-restricted-syntax
  for (const line of [`XCLIENT ADDR=${ip} NAME=host.example.test`, 'EHLO host.example.test', ...lines, 'QUIT']) {
    socket.write(`${line}\r\n`);
    // eslint-disable-next-line no-await-in-loop
    await answer();
  }
  socket.end();
}

const past = (days: number) => new Date(Date.now() - days * 86_400_000).toUTCString().replace('GMT', '+0000');
const mail = (from: string, to: string, subject: string, days: number, spam = false) => talk(
  spam ? '203.0.113.66' : '198.51.100.20',
  [`MAIL FROM:<${from}>`, `RCPT TO:<${to}>`, 'DATA', [
    `From: <${from}>`, `To: <${to}>`, `Subject: ${subject}`, `Date: ${past(days)}`,
    ...(spam ? ['X-Spam-Flag: YES'] : []), '', 'Mensagem de laboratório.', '.',
  ].join('\r\n')],
);
const boxes = ['contato', 'eduardo', 'postmaster', 'dmarc'];
// eslint-disable-next-line no-restricted-syntax
for (let days = 13; days >= 1; days -= 1) {
  // eslint-disable-next-line no-restricted-syntax
  for (let each = 0; each < 1 + ((days * 7) % 3); each += 1) {
    const host = ['clinica.example.test', 'loja.example.test', 'parceiro.example.test'][(days + each) % 3];
    // eslint-disable-next-line no-await-in-loop
    await mail(`pessoa${each}@${host}`, `${boxes[(days + each) % 4]}@${domain}`, `Assunto de ${days} dias atrás`, days);
  }
  // eslint-disable-next-line no-await-in-loop
  if (days % 3 === 0) await mail('oferta@promo.example.test', `contato@${domain}`, 'Ganhe agora', days, true);
}
// eslint-disable-next-line no-restricted-syntax
for (const [ip, to, times] of [['203.0.113.7', `admin@${domain}`, 6], ['203.0.113.9', 'vitima@outro.example.test', 3]] as const) {
  // eslint-disable-next-line no-restricted-syntax
  for (let each = 0; each < times; each += 1) {
    // eslint-disable-next-line no-await-in-loop
    await talk(ip, ['MAIL FROM:<x@bad.example.test>', `RCPT TO:<${to}>`]);
  }
}
