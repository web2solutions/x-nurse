import type { CDPSession, Page } from '@playwright/test';

type QueryPhase = {
  id: number; at: number; roundtripMs: number | null;
  rows: number | null; total: number | null;
};
type DomPhase = { afterHashMs: number | null; frameAfterHashMs: number | null };
type Frame = { timestamp: number; response: { opcode: number; payloadData: string } };

/** Numeric diagnostics keep the original complete action interval as the acceptance gate. */
export default class RequestQueryTiming {
  readonly #client: CDPSession;

  readonly #queries: QueryPhase[] = [];

  private constructor(client: CDPSession) { this.#client = client; }

  static async start(page: Page, expectedText: string): Promise<RequestQueryTiming> {
    const client = await page.context().newCDPSession(page);
    const timing = new RequestQueryTiming(client);
    client.on('Network.webSocketFrameSent', (frame: Frame) => timing.#frame(frame, false));
    client.on('Network.webSocketFrameReceived', (frame: Frame) => timing.#frame(frame, true));
    await client.send('Network.enable');
    await page.evaluate((expected) => {
      let since: number | null = null;
      let observed: number | null = null;
      let painted: number | null = null;
      let animation = 0;
      const changed = () => { since = performance.now(); };
      const observer = new MutationObserver(() => {
        if (since === null || observed !== null) return;
        const region = document.querySelector('[aria-label="Pedidos"]');
        if (!region?.textContent?.includes(expected)) return;
        observed = performance.now() - since;
        animation = requestAnimationFrame(() => {
          painted = performance.now() - (since ?? performance.now());
        });
      });
      window.addEventListener('hashchange', changed, { once: true });
      observer.observe(document.body, { subtree: true, childList: true, characterData: true });
      const target = window as Window & { panelFirstPageTiming?: () => DomPhase };
      target.panelFirstPageTiming = () => {
        observer.disconnect();
        window.removeEventListener('hashchange', changed);
        cancelAnimationFrame(animation);
        return { afterHashMs: observed, frameAfterHashMs: painted };
      };
    }, expectedText);
    return timing;
  }

  #frame(frame: Frame, received: boolean): void {
    if (frame.response.opcode !== 1 || frame.response.payloadData.length > 1_000_000) return;
    try {
      const message = JSON.parse(frame.response.payloadData) as {
        type?: string; id?: number; ask?: { kind?: string };
        told?: { value?: { rows?: unknown[]; total?: number } };
      };
      const { id } = message;
      if (typeof id !== 'number' || !Number.isSafeInteger(id)) return;
      if (!received && message.type === 'ask' && message.ask?.kind === 'requests' && this.#queries.length < 10) {
        this.#queries.push({
          id, at: frame.timestamp, roundtripMs: null, rows: null, total: null,
        });
      }
      const query = this.#queries.find((entry) => entry.id === id);
      if (!received || message.type !== 'told' || !query) return;
      query.roundtripMs = Math.max(0, (frame.timestamp - query.at) * 1000);
      const value = message.told?.value;
      query.rows = Array.isArray(value?.rows) ? value.rows.length : null;
      query.total = Number.isSafeInteger(value?.total) ? value?.total ?? null : null;
    } catch { /* Unknown frames never become public diagnostics. */ }
  }

  async report(page: Page, firstPageMs: number): Promise<void> {
    const dom = await page.evaluate(() => {
      const target = window as Window & { panelFirstPageTiming?: () => DomPhase };
      const result = target.panelFirstPageTiming?.() ?? {
        afterHashMs: null, frameAfterHashMs: null,
      };
      delete target.panelFirstPageTiming;
      return result;
    });
    await this.#client.detach();
    process.stdout.write(`${JSON.stringify({
      criterion: '040/NFR-001',
      firstPageMs,
      ...dom,
      requests: this.#queries.map(({ roundtripMs, rows, total }) => ({ roundtripMs, rows, total })),
    })}\n`);
  }
}
