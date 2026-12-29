import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

type Server = (...command: string[]) => string;
type Message = Record<string, unknown>;
type Follower = { pid: number; command: string };
const patient = { timeout: 30_000 };

/**
 * 040/AC-017.2: the real browser protocol suspends a real journal follower while hidden.
 * Headless Chromium has no dependable physical tab hiding. Only this temporary page's standard
 * document.hidden/visibilityState getters are emulated; application methods, socket, API, journal
 * and process lifecycle remain real. The receipt states that distinction explicitly.
 */
export default class LogVisibilityProof {
  static #message(payload: string | Buffer): Message | null {
    try {
      const value: unknown = JSON.parse(String(payload));
      return value !== null && typeof value === 'object' && !Array.isArray(value)
        ? value as Message : null;
    } catch { return null; }
  }

  static #followers(server: Server): Follower[] {
    // Selecting journalctl avoids collecting unrelated command arguments or owner credentials.
    // procps exits 1 for an empty selection. Every other failure remains a failing server command.
    const listing = 'ps -C journalctl -ww -o pid=,args=; result=$?; '
      + 'if [ "$result" -eq 1 ]; then exit 0; fi; exit "$result"';
    return server('/bin/bash', '-c', listing).split('\n')
      .flatMap((line) => {
        const found = /^\s*(\d+)\s+(.+)$/u.exec(line);
        const command = found?.[2];
        return found && command?.includes('--follow') && command.includes('--output=json')
          && command.includes('--identifier=xnurse-release')
          ? [{ pid: Number(found[1]), command }] : [];
      });
  }

  static async #visible(page: Page, visible: boolean): Promise<void> {
    await page.evaluate((wanted) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => !wanted });
      Object.defineProperty(document, 'visibilityState', {
        configurable: true, get: () => (wanted ? 'visible' : 'hidden'),
      });
      document.dispatchEvent(new Event('visibilitychange'));
    }, visible);
  }

  static #emit(server: Server, marker: string): void {
    server('/usr/bin/logger', '--tag', 'xnurse-release', '--', marker);
    server('/usr/bin/journalctl', '--sync');
  }

  static async run(current: Page, server: Server): Promise<void> {
    const baseline = LogVisibilityProof.#followers(server).map(({ pid }) => pid).sort();
    const original = new Set(baseline);
    const ownFollowers = () => LogVisibilityProof.#followers(server)
      .filter(({ pid }) => !original.has(pid));
    const page = await current.context().newPage();
    const prefix = `xnurse visibility ${randomUUID()}`;
    const before = `${prefix} before`;
    const hidden = [`${prefix} hidden 1`, `${prefix} hidden 2`];
    const after = `${prefix} after`;
    const sent: Message[] = [];
    const received: { id: string; text: string }[] = [];
    let stateFrames = 0;
    let lineFrames = 0;
    let closedSockets = 0;
    let outcome = 'cursor replay';
    let initialPid = 0;
    page.on('websocket', (socket) => {
      if (!new URL(socket.url()).pathname.endsWith('/vivo')) return;
      socket.on('framesent', ({ payload }) => {
        const message = LogVisibilityProof.#message(payload);
        if (message?.type === 'follow' || message?.type === 'tail') sent.push(message);
      });
      socket.on('framereceived', ({ payload }) => {
        const message = LogVisibilityProof.#message(payload);
        if (message?.type === 'state') stateFrames += 1;
        if (message?.type !== 'lines' || message.source !== 'release') return;
        lineFrames += 1;
        if (!Array.isArray(message.lines)) return;
        message.lines.forEach((value: unknown) => {
          if (value === null || typeof value !== 'object') return;
          const line = value as Message;
          if (typeof line.id === 'string' && typeof line.text === 'string'
            && line.text.includes(prefix)) received.push({ id: line.id, text: line.text });
        });
      });
      socket.on('close', () => { closedSockets += 1; });
    });
    try {
      await page.goto(new URL('/#logs', current.url()).toString());
      await expect(page.locator('#stream')).toHaveText('Ao vivo', patient);
      await page.getByRole('group', { name: 'De quem', exact: true })
        .getByRole('button', { name: 'Deploy', exact: true }).click();
      const log = page.getByRole('log', { name: 'Log de Deploy', exact: true });
      const marker = (text: string) => log.locator('p').filter({ hasText: text });
      const gap = page.getByRole('button', { name: 'Reler o histórico disponível', exact: true });
      await expect(log).toBeVisible();
      await expect(gap).toHaveCount(0);
      await expect.poll(() => ownFollowers().length, patient).toBe(1);
      initialPid = ownFollowers()[0]!.pid;
      LogVisibilityProof.#emit(server, before);
      await expect(marker(before)).toHaveCount(1, patient);
      await expect.poll(() => received.some(({ text }) => text === before), patient).toBe(true);

      const hiding = sent.length;
      await LogVisibilityProof.#visible(page, false);
      await expect.poll(() => sent.slice(hiding).some((message) => message.type === 'follow'
        && message.visible === false && Array.isArray(message.topics)
        && message.topics.length === 0), patient).toBe(true);
      await expect.poll(() => sent.slice(hiding).some((message) => message.type === 'tail'
        && message.source === null), patient).toBe(true);
      await expect.poll(() => ownFollowers().length, patient).toBe(0);
      // Flush already queued browser events only after the operating-system follower is gone.
      await page.waitForTimeout(100);
      const stoppedLines = lineFrames;
      const stoppedStates = stateFrames;
      hidden.forEach((text) => LogVisibilityProof.#emit(server, text));
      const stored = () => server(
        '/usr/bin/journalctl',
        '--quiet',
        '--no-pager',
        '--output=cat',
        '--identifier=xnurse-release',
        `--grep=${prefix}`,
        '--lines=10',
      );
      await expect.poll(() => {
        const text = stored();
        return hidden.every((entry) => text.includes(entry));
      }, patient).toBe(true);
      await expect(marker(hidden[0]!)).toHaveCount(0);
      await expect(marker(hidden[1]!)).toHaveCount(0);
      expect(lineFrames).toBe(stoppedLines);
      expect(stateFrames).toBe(stoppedStates);
      expect(closedSockets).toBe(0);

      const resuming = sent.length;
      await LogVisibilityProof.#visible(page, true);
      await expect.poll(() => sent.slice(resuming).some((message) => message.type === 'follow'
        && message.visible === true && Array.isArray(message.topics)
        && message.topics.length > 0), patient).toBe(true);
      await expect.poll(() => sent.slice(resuming).some((message) => message.type === 'tail'
        && message.source === 'release'), patient).toBe(true);
      const resumed = sent.slice(resuming).find((message) => message.type === 'tail'
        && message.source === 'release');
      const cursor = resumed?.cursor as { source?: unknown; id?: unknown } | null | undefined;
      expect(cursor?.source).toBe('release');
      expect(typeof cursor?.id).toBe('string');
      expect(String(cursor?.id).length).toBeGreaterThan(0);
      await expect.poll(async () => (
        (await marker(hidden[0]!).count() === 1 && await marker(hidden[1]!).count() === 1)
          || await gap.isVisible()
      ), patient).toBe(true);
      if (await gap.isVisible()) {
        outcome = 'explicit gap followed by real history recovery';
        await gap.click();
      } else {
        await expect.poll(() => ownFollowers().some(({ command }) => (
          command.includes(`--after-cursor=${String(cursor?.id)}`))), patient).toBe(true);
      }
      await expect.poll(() => ownFollowers().length, patient).toBe(1);
      await expect(marker(hidden[0]!)).toHaveCount(1, patient);
      await expect(marker(hidden[1]!)).toHaveCount(1, patient);
      LogVisibilityProof.#emit(server, after);
      await expect(marker(after)).toHaveCount(1, patient);
      await expect(marker(before)).toHaveCount(1);
      expect(closedSockets).toBe(0);
    } finally {
      await page.close();
    }
    await expect.poll(
      () => LogVisibilityProof.#followers(server).map(({ pid }) => pid).sort(),
      patient,
    ).toEqual(baseline);
    process.stdout.write(`ok: 040/AC-017.2 Page Visibility getters emulated in headless Chromium; real follow[]/tail:null stopped journal PID ${initialPid}; ${outcome}; unique rows and follower cleanup verified\n`);
  }
}
