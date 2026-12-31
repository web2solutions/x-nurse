import { connect } from 'node:net';

/** 048/FR-020: the process that receives the mail, seen from the outside of it. */
export type MailProcess = {
  pid: number; name: string; bytes: number; seconds: number;
};
export type Receiver = {
  /** A program holds port 25. */
  listening: boolean;
  /** It holds it on an address that other machines can reach. */
  open: boolean;
  /** It greeted a connection of this server. */
  answers: boolean;
  /** Connections that send mail at this moment. */
  connections: number;
  processes: MailProcess[];
  /** When the last message arrived, or null. */
  last: number | null;
};

const local = /^(?:127\.|\[?::1\]?$)/u;

/** The lines of `ss -Hltnp 'sport = :25'`. */
export type Listener = { listening: boolean; open: boolean; pid: number | null };

export function listenerOf(text: string): Listener {
  const lines = text.split('\n').filter((line) => line.startsWith('LISTEN'));
  const addresses = lines.map((line) => (line.split(/\s+/u)[3] ?? '').replace(/:\d+$/u, ''));
  // The programs that serve a connection hold the same socket, so the master is named.
  const pid = Number(/\("master",pid=(\d+)/u.exec(lines.join('\n'))?.[1]);
  return {
    listening: lines.length > 0,
    open: addresses.some((address) => !local.test(address)),
    pid: pid || null,
  };
}

/** The program of the port and what it started, from `ps -eo pid=,ppid=,comm=,rss=,etimes=`. */
export function processesOf(text: string, master: number | null): MailProcess[] {
  return text.split('\n').flatMap((line) => {
    const [pid, parent, name, kilobytes, seconds] = line.trim().split(/\s+/u);
    if (!master || (Number(pid) !== master && Number(parent) !== master)) return [];
    return [{
      pid: Number(pid), name: name!, bytes: Number(kilobytes) * 1024, seconds: Number(seconds),
    }];
  });
}

/** Whether a mail program greets on this server. It leaves with QUIT. */
export function greets(port = 25, waitMs = 4000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port });
    const end = (answered: boolean) => {
      socket.destroy();
      resolve(answered);
    };
    socket.setTimeout(waitMs, () => end(false));
    socket.once('error', () => end(false));
    socket.once('data', (data) => {
      const answered = data.toString('latin1').startsWith('220');
      socket.end('QUIT\r\n', () => end(answered));
    });
  });
}
