import { createServer, type Server, type Socket } from 'node:net';

export type SinkMessage = { readonly from: string; readonly to: string[]; readonly data: string };

/**
 * A small SMTP server for tests. It speaks enough of the protocol to receive real messages over
 * a real connection, and offers STARTTLS as the local queue does.
 */
export default class SmtpSink {
  readonly messages: SinkMessage[] = [];

  readonly commands: string[] = [];

  readonly #server: Server;

  readonly #sockets = new Set<Socket>();

  readonly #refuse: boolean;

  private constructor(refuse: boolean) {
    this.#refuse = refuse;
    this.#server = createServer((socket) => this.#serve(socket));
  }

  static async open(options: { port?: number; refuse?: boolean } = {}): Promise<SmtpSink> {
    const sink = new SmtpSink(options.refuse ?? false);
    await new Promise<void>((resolve, reject) => {
      sink.#server.once('error', reject);
      sink.#server.listen(options.port ?? 0, '127.0.0.1', resolve);
    });
    return sink;
  }

  get port(): number {
    const address = this.#server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('The sink is not listening');
    }
    return address.port;
  }

  async close(): Promise<void> {
    this.#sockets.forEach((socket) => socket.destroy());
    await new Promise<void>((resolve) => { this.#server.close(() => resolve()); });
  }

  #serve(socket: Socket): void {
    this.#sockets.add(socket);
    socket.setEncoding('utf8');
    socket.on('close', () => this.#sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    let buffer = '';
    let body: string[] | null = null;
    let from = '';
    let to: string[] = [];
    const reply = (line: string) => { socket.write(`${line}\r\n`); };
    const command = (line: string) => {
      this.commands.push(line);
      const verb = line.slice(0, 4).toUpperCase();
      if (verb === 'EHLO') {
        reply('250-sink.test');
        reply('250 STARTTLS');
      } else if (verb === 'MAIL') {
        from = /<([^>]*)>/u.exec(line)?.[1] ?? '';
        to = [];
        reply('250 OK');
      } else if (verb === 'RCPT') {
        to.push(/<([^>]*)>/u.exec(line)?.[1] ?? '');
        reply(this.#refuse ? '451 Try again later' : '250 OK');
      } else if (verb === 'DATA') {
        body = [];
        reply('354 Go ahead');
      } else if (verb === 'QUIT') {
        reply('221 Bye');
        socket.end();
      } else {
        reply('250 OK');
      }
    };
    reply('220 sink.test ESMTP');
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split('\r\n');
      buffer = lines.pop() ?? '';
      lines.forEach((line) => {
        if (body === null) {
          command(line);
        } else if (line === '.') {
          this.messages.push({ from, to, data: body.join('\n') });
          body = null;
          reply('250 Queued');
        } else {
          body.push(line.startsWith('..') ? line.slice(1) : line);
        }
      });
    });
  }
}
