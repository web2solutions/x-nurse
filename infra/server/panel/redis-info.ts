import { connect } from 'node:net';

const longest = 64_000;

/** Asks Redis for its numbers on its socket. A program for each reading costs far more. */
export default function redisInfo(socket: string, longestMs = 2000): Promise<string> {
  return new Promise((resolve) => {
    const link = connect(socket);
    const parts: Buffer[] = [];
    let size = 0;
    const end = (text = '') => {
      link.destroy();
      resolve(text);
    };
    link.setTimeout(longestMs, () => end());
    link.on('error', () => end());
    link.on('close', () => end());
    link.on('connect', () => link.write('INFO\r\n'));
    link.on('data', (part: Buffer) => {
      parts.push(part);
      size += part.length;
      const all = Buffer.concat(parts);
      // The answer begins with its own length: `$1234`, and then the text.
      const line = all.indexOf('\r\n');
      const length = line > 0 ? Number(/^\$(\d+)$/u.exec(all.toString('latin1', 0, line))?.[1] ?? NaN) : 0;
      if (Number.isNaN(length) || size > longest) {
        end();
      } else if (line > 0 && all.length >= line + 2 + length) {
        end(all.toString('utf8', line + 2, line + 2 + length));
      }
    });
  });
}
