import {
  afterAll, describe, expect, test,
} from 'bun:test';
import {
  mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Webmail, {
  addressOf, cleanHtml, isMailId, messageOf, textOfHtml, words,
} from '../../../infra/server/panel/webmail.ts';
import {
  summaryOf,
  closedOf, ipOfReceived, refusalsOf, statsOf,
} from '../../../infra/server/panel/mail-stats.ts';
import mailRecord from '../../../infra/server/panel/mail-record.ts';
import { listenerOf, processesOf } from '../../../infra/server/panel/mail-receiver.ts';
import ProblemFamilyResolver from '../../../infra/server/panel/problem-family.ts';
import { observeProblems } from '../../../infra/server/panel/problems.ts';
import MailAdmin, { queueOf } from '../../../infra/server/panel/mail-admin.ts';
import { askOf } from '../../../infra/server/panel/asks.ts';

const made: string[] = [];
afterAll(() => Promise.all(made.map((each) => rm(each, { recursive: true, force: true }))));

const sample = [
  'From: =?UTF-8?Q?Ana_Lima?= <ana@example.test>',
  'Subject: =?UTF-8?B?RMO6dmlkYQ==?=',
  'Content-Type: multipart/alternative; boundary="b"',
  '',
  '--b',
  'Content-Type: text/html; charset=utf-8',
  '',
  '<p>Ol&#225;</p><script>alert(1)</script><img src="https://example.test/x.gif">',
  '--b--',
].join('\r\n');

describe('048: the reader of the received mail', () => {
  test('AC-003.1: an HTML message is only its words', () => {
    const found = messageOf(sample, 'contato/new/1', 1_000);
    expect(found.text).toBe('Olá');
    expect(found.from).toBe('Ana Lima <ana@example.test>');
    expect(found.subject).toBe('Dúvida');
    expect(found.replyTo).toBe('ana@example.test');
    expect(textOfHtml('<style>a{}</style><p>um</p><p>dois</p>')).toBe('um\ndois');
  });

  test('NFR-001: a header cannot carry a line, and a bad address is not answered', () => {
    expect(words('=?UTF-8?Q?a=0D=0ABcc:_x@y.test?=')).toBe('a Bcc: x@y.test');
    expect(addressOf('a@b.test>\r\nBcc: c@d.test')).toBeNull();
    expect(addressOf('sem arroba')).toBeNull();
  });

  test('NFR-001: a name cannot leave the mailbox', () => {
    expect(isMailId('contato/.Trash/cur/1:2,S')).toBe(true);
    ['contato/.Other/cur/1', '../new/x', 'contato/tmp/x', 'contato/new/../x', 'contato/new/.x', 'contato/new'].forEach((id) => {
      expect(isMailId(id)).toBe(false);
      expect(askOf({ kind: 'mail-read', id })).toBeNull();
    });
    expect(isMailId('no-reply/new/1798.V5I2M3.host')).toBe(true);
  });

  test('AC-001.1, AC-006.1: the newest is first, and a server without a mailbox says so', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'webmail-'));
    made.push(root);
    expect((await new Webmail(path.join(root, 'none')).list()).configured).toBe(false);
    await mkdir(path.join(root, 'contato/new'), { recursive: true });
    await writeFile(path.join(root, 'contato/new/1'), 'Subject: one\r\nDate: 1 Jan 2020 00:00:00 +0000\r\n\r\nx');
    await writeFile(path.join(root, 'contato/new/2'), 'Subject: two\r\nDate: 1 Jan 2021 00:00:00 +0000\r\n\r\ny');
    await mkdir(path.join(root, 'abuse/new'), { recursive: true });
    const { accounts, messages, total } = await new Webmail(root).list();
    // AC-007.1: an empty account is listed too.
    expect(accounts).toEqual([
      { address: 'abuse@x-coach.app', unread: 0 }, { address: 'contato@x-coach.app', unread: 2 },
    ]);
    expect(total).toBe(2);
    expect(messages.map(({ subject }) => subject)).toEqual(['two', 'one']);
    expect(messages[0]!.box).toBe('contato@x-coach.app');
    expect((await new Webmail(root).reply('contato/new/1', ' ')).ok).toBe(false);
  });

  test('AC-008.1, AC-009.1: a message is filed and marked, and removed only from the trash', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'webmail-'));
    made.push(root);
    await mkdir(path.join(root, 'contato/new'), { recursive: true });
    await writeFile(path.join(root, 'contato/new/1.a'), 'Subject: one\r\n\r\nx');
    const mail = new Webmail(root);
    const only = async () => (await mail.list()).messages[0]!;
    expect((await mail.change(['contato/new/1.a'], 'delete')).ok).toBe(false);
    await mail.change([(await only()).id], 'read');
    expect((await only()).seen).toBe(true);
    await mail.change([(await only()).id], 'archive');
    expect(await only()).toMatchObject({ folder: 'archive', key: 'contato/1.a', seen: true });
    await mail.change([(await only()).id], 'trash');
    expect((await mail.change([(await only()).id], 'delete')).ok).toBe(true);
    expect((await mail.list()).total).toBe(0);
  });

  test('NFR-001: only an account that exists sends, to addresses that are addresses', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'webmail-'));
    made.push(root);
    await mkdir(path.join(root, 'contato'), { recursive: true });
    const mail = new Webmail(root, 1);
    const draft = {
      from: 'contato@x-coach.app', to: 'a@b.test', subject: 's', text: 't',
    };
    expect((await mail.send({ ...draft, from: 'root@x-coach.app' })).ok).toBe(false);
    expect((await mail.send({ ...draft, to: 'a@b.test\r\nBcc: c@d.test' })).ok).toBe(false);
    expect((await mail.send({ ...draft, text: ' ' })).ok).toBe(false);
  });
});

describe('048: marks, files, and spam', () => {
  test('AC-013.1: HTML is written again, without anything that acts', () => {
    const found = cleanHtml('<div onclick="x()" style="a"><a href="javascript:alert(1)">a</a>'
      + '<a href=\'https://x.test/?a="b\'>b</a><img src=x onerror=y><script>z()</script>&lt;i&gt;</div>');
    expect(found).not.toMatch(/onclick|style|javascript|img|script|onerror|<i>/u);
    expect(found).toContain('<a href="https://x.test/?a=&quot;b" target="_blank" rel="noopener noreferrer">');
    expect(found).toContain('&lt;i&gt;');
  });

  test('AC-012.1, AC-014.1: a sent file comes back whole, and a blocked sender goes to spam', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'webmail-'));
    made.push(root);
    await mkdir(path.join(root, 'contato/new'), { recursive: true });
    const heard: string[] = [];
    const server = Bun.listen({
      hostname: '127.0.0.1',
      port: 0,
      socket: {
        open: (socket) => { socket.write('220 ok\r\n'); },
        data: (socket, data) => {
          const line = String(data);
          heard.push(line);
          socket.write(line.startsWith('DATA') ? '354 go\r\n' : '250 ok\r\n');
        },
      },
    });
    const mail = new Webmail(root, server.port);
    const data = Buffer.from('file of the laboratory').toString('base64');
    const sent = await mail.send({
      from: 'contato@x-coach.app', to: 'a@b.test, c@d.test', subject: 's', text: 't', html: '<b>t</b>', files: [{ name: 'relatório.txt', type: 'text/plain', data }],
    });
    server.stop(true);
    expect(sent.ok).toBe(true);
    expect(heard.filter((line) => line.startsWith('RCPT'))).toHaveLength(2);
    const [row] = (await mail.list()).messages;
    expect(row).toMatchObject({ folder: 'sent', files: 1 });
    expect((await mail.open(row!.id))!.html).toBe('<b>t</b>');
    expect(await mail.file(row!.id, 0)).toEqual({ name: 'relatório.txt', type: 'text/plain', data });

    const from = 'From: spam@bad.test\r\n\r\nx';
    await writeFile(path.join(root, 'contato/new/1'), from);
    const first = (await mail.list()).messages.find((each) => each.folder === 'inbox')!;
    await mail.change([first.id], 'spam');
    await writeFile(path.join(root, 'contato/new/2'), from);
    expect((await mail.list()).messages.filter((each) => each.folder === 'spam')).toHaveLength(2);
  });
});

describe('048: the accounts and the mail program', () => {
  test('AC-015.1: an account is published when created, and set aside when removed', async () => {
    const base = await mkdtemp(path.join(tmpdir(), 'webmail-'));
    made.push(base);
    const root = path.join(base, 'x-coach.app');
    await mkdir(path.join(root, 'postmaster'), { recursive: true });
    const ran: string[][] = [];
    const run = async (command: string[]) => { ran.push(command); return { code: 0, text: '' }; };
    const admin = new MailAdmin(new Webmail(root), run, root);
    const listed = () => readFile(path.join(base, 'virtual'), 'utf8');
    expect((await admin.act({ what: 'add', name: 'suporte' })).ok).toBe(true);
    expect(await listed()).toContain('suporte@x-coach.app x-coach.app/suporte/');
    expect((await admin.act({ what: 'add', name: '../etc' })).ok).toBe(false);
    expect((await admin.act({ what: 'remove', name: 'postmaster' })).ok).toBe(false);
    expect((await admin.act({ what: 'remove', name: 'suporte' })).ok).toBe(true);
    expect(await listed()).not.toContain('suporte');
    expect((await readdir(path.join(root, '.removed')))[0]).toStartWith('suporte-');
  });

  test('AC-016.1: the queue is read, and only one message is removed at a time', async () => {
    const line = JSON.stringify({
      queue_id: '4F2A91C0',
      queue_name: 'deferred',
      sender: 'a@b.test',
      message_size: 10,
      arrival_time: 2,
      recipients: [{ address: 'c@d.test', delay_reason: 'busy' }],
    });
    expect(queueOf(`${line}\nnot json\n`)).toEqual([{
      id: '4F2A91C0', queue: 'deferred', from: 'a@b.test', to: ['c@d.test'], bytes: 10, at: 2000, reason: 'busy',
    }]);
    const ran: string[][] = [];
    const run = async (command: string[]) => { ran.push(command); return { code: 0, text: '' }; };
    const admin = new MailAdmin(new Webmail('/nowhere'), run, '/nowhere');
    expect((await admin.act({ what: 'delete', id: 'ALL' })).ok).toBe(false);
    expect((await admin.act({ what: 'delete', id: '-d x' })).ok).toBe(false);
    expect(ran).toEqual([]);
  });
});

describe('048: the numbers and the refused', () => {
  test('AC-017.1: a refused connection is found in the log, and counted with its spam', () => {
    const line = '1798700000.1 host postfix/smtpd[1]: NOQUEUE: reject: RCPT from h[203.0.113.7]: 550 5.1.1 <a@x-coach.app>: User unknown';
    const refused = refusalsOf(`${line}\nnoise\n`);
    expect(refused).toEqual([{ at: 1798700000000, ip: '203.0.113.7', reason: 'Endereço que não existe' }]);
    expect(ipOfReceived('from x (y [198.51.100.2]) by mail.x-coach.app (Postfix) with ESMTP')).toBe('198.51.100.2');
    expect(ipOfReceived('from x ([198.51.100.2]) by elsewhere.test')).toBeNull();
    const found = statsOf([{
      box: 'contato@x-coach.app', folder: 'spam', at: 1798700000000, bytes: 10, sender: 'a@b.test', ip: '203.0.113.7',
    }], refused, new Set(['203.0.113.7']), ['contato@x-coach.app'], 1798700000000);
    expect(found.suspects).toMatchObject([{ refused: 1, spam: 1, closed: true }]);
    expect(found.days.at(-1)).toMatchObject({ spam: 1, refused: 1 });
    expect(closedOf('elements = { 203.0.113.7 timeout 7d expires 6d, 2001:db8::/64 timeout 1h }'))
      .toEqual(['203.0.113.7', '2001:db8::/64']);
    expect(found.senders).toEqual([{ name: 'b.test', count: 1 }]);
  });
});

describe('048/FR-019 the panel watches the mail service', () => {
  const now = Date.parse('2026-12-31T12:00:00Z');
  const one = (folder: 'inbox' | 'spam' | 'sent', ago: number, read = false) => ({
    box: 'contato@x-coach.app', folder, at: now - ago, bytes: 10, sender: null, ip: null, read,
  });

  test('counts the last 24 hours and what waits too long', () => {
    const found = summaryOf(
      [one('inbox', 1000), one('inbox', 2 * 86_400_000, true), one('spam', 1000), one('sent', 1000)],
      [{ at: now - 1000, ip: '203.0.113.7', reason: 'Recusado' }, { at: now - 2 * 86_400_000, ip: '203.0.113.7', reason: 'Recusado' }],
      [{ at: now - 1000 }, { at: now - 3_600_000 }],
      3,
      now,
    );
    expect(found).toEqual({
      accounts: 3, unread: 1, received: 1, spam: 1, refused: 1, waiting: 2, stuck: 1,
    });
  });

  test('a stuck queue is a problem, an empty one is not', () => {
    const measured = (stuck: number) => observeProblems({
      at: now,
      mail: {
        accounts: 1, unread: 0, received: 0, spam: 0, refused: 0, waiting: stuck, stuck,
      },
    }, { since: () => 0 });
    expect(measured(0).problems).toEqual([]);
    expect(measured(0).observed).toContain('mail');
    expect(measured(2).problems.map(({ key, family }) => [key, family])).toEqual([['mail:stuck', 'mail']]);
    expect(ProblemFamilyResolver.read(measured(2).problems[0]!)).toBe('mail');
  });
});

describe('048/FR-020 the receiving process', () => {
  const port = 'LISTEN 0 100 127.0.0.1:25 0.0.0.0:* users:(("master",pid=10,fd=13))\nLISTEN 0 100 [::1]:25 [::]:* users:(("master",pid=10,fd=14))\n';

  test('reads who holds the port and what it started', () => {
    expect(listenerOf(port)).toEqual({ listening: true, open: false, pid: 10 });
    expect(listenerOf('LISTEN 0 100 0.0.0.0:25 0.0.0.0:*').open).toBe(true);
    expect(listenerOf('LISTEN 0 100 0.0.0.0:25 0.0.0.0:* users:(("smtpd",pid=11,fd=6),("master",pid=10,fd=13))').pid).toBe(10);
    expect(listenerOf('')).toEqual({ listening: false, open: false, pid: null });
    expect(processesOf('10 1 master 4000 60\n11 10 smtpd 6000 5\n12 1 master 1 1\n', 10).map(({ pid }) => pid)).toEqual([10, 11]);
    expect(processesOf('10 1 master 4000 60', null)).toEqual([]);
  });

  test('a service that is up and does not answer is a problem', () => {
    const keys = (answers: boolean) => observeProblems({
      at: 0,
      mail: {
        accounts: 1,
        unread: 0,
        received: 0,
        spam: 0,
        refused: 0,
        waiting: 0,
        stuck: 0,
        receiver: {
          listening: true, open: true, answers, connections: 0, processes: [], last: null,
        },
      },
    }, { since: () => 0 }).problems.map(({ key }) => key);
    expect(keys(true)).toEqual([]);
    expect(keys(false)).toEqual(['mail:deaf']);
  });
});

describe('048/NFR-001 and NFR-002: hostile and private mail', () => {
  test('many openings that never close cost no more than other text', () => {
    const before = performance.now();
    ['<!--', '<script>', '<a ', '</script ', '<', '<title><'].forEach((opening) => {
      const html = opening.repeat(Math.ceil(262_144 / opening.length));
      textOfHtml(html);
      cleanHtml(html);
    });
    expect(performance.now() - before).toBeLessThan(2000);
  });

  test('what never ends is hidden, and a lone sign stays text', () => {
    expect(textOfHtml('a<!-- b')).toBe('a');
    expect(textOfHtml('a<script>b')).toBe('a');
    expect(cleanHtml('1 < 2 <b>x</b> <a <i>y</i>')).toBe('1 &lt; 2 <b>x</b> &lt;a <i>y</i>');
  });

  test('a flood of one folder hides no other mail', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'mail-flood-'));
    made.push(root);
    const put = async (folder: string, file: string) => {
      await mkdir(path.join(root, 'contato', folder, 'cur'), { recursive: true });
      await writeFile(path.join(root, 'contato', folder, 'cur', file), 'Subject: x\n\ny\n');
    };
    await put('', 'real:2,S');
    await utimes(path.join(root, 'contato/cur/real:2,S'), 1000, 1000);
    for (let each = 0; each < 201; each += 1) {
      // eslint-disable-next-line no-await-in-loop
      await put('.Junk', `spam${each}:2,S`);
    }
    const { messages, total } = await new Webmail(root).list();
    expect(total).toBe(202);
    expect(messages.filter(({ folder }) => folder === 'spam')).toHaveLength(200);
    expect(messages.filter(({ folder }) => folder === 'inbox')).toHaveLength(1);
    const { seen } = await new Webmail(root).seen(10);
    expect(seen).toHaveLength(10);
    expect(seen.every(({ folder }) => folder === 'spam')).toBe(true);
  });

  test('the record of actions keeps no address of the mail', () => {
    const told = { ok: true, message: 'suporte@example.test já recebe.' };
    expect(mailRecord('mail-admin', { what: 'add', name: 'suporte' }, told))
      .toEqual({ settings: { what: 'add' }, reply: { ok: true, message: 'Feito.' } });
    expect(mailRecord('mail-send', { to: 'a@example.test' }, { ...told, ok: false }))
      .toEqual({ settings: null, reply: { ok: false, message: 'Não foi feito.' } });
    expect(mailRecord('restart-mail', 1, told)).toEqual({ settings: 1, reply: told });
  });
});
