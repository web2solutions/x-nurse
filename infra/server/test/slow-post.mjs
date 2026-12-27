// 035/FR-016 (T-037): one POST that takes SECONDS to arrive at the API, as a meal photo does. It
// prints the status and the time of the answer, or how the connection ended.
// Usage: bun slow-post.mjs SECONDS
import { connect } from 'node:net';

const seconds = Number(process.argv[2]);
const body = JSON.stringify({ email: 'nobody@example.test', password: 'x'.repeat(40) });
const start = Date.now();
const elapsed = () => Math.round((Date.now() - start) / 1000);
const finish = (line) => {
  process.stdout.write(`${line} after ${elapsed()} s\n`);
  process.exit(0);
};
const socket = connect(8788, '127.0.0.1', () => {
  socket.write('POST /v1/app/auth/sign-in HTTP/1.1\r\nHost: api\r\nContent-Type: application/json\r\n'
    + `Connection: close\r\nContent-Length: ${body.length}\r\n\r\n`);
  [...body].forEach((letter, index) => {
    setTimeout(() => socket.write(letter), (index * seconds * 1000) / body.length);
  });
});
socket.once('data', (data) => finish(`status ${data.toString().split(' ')[1]}`));
socket.once('error', (error) => finish(`cut ${error.code}`));
socket.once('close', () => finish('cut'));
