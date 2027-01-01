import { expect, type Browser, type Page } from '@playwright/test';

type Server = (...command: string[]) => string;

/** Keeps every processor of the laboratory at full speed, outside the group of the agent. */
const spinners = 'xnurse-lab-pace';
const spin = 'for _ in $(seq "$(nproc)"); do while :; do :; done & done; wait';

/**
 * An arm64 laboratory is a virtual machine on a computer whose idle processor slows down. There,
 * the same short work costs up to twice the CPU time (040/plan.md), so the share of an agent that
 * wakes each second says more about the computer than about the agent. A busy processor gives the
 * time of the work itself. The servers of CI are x86_64, and nothing is added to them.
 */
const hold = (server: Server): (() => void) => {
  if (server('uname', '-m').trim() !== 'aarch64') return () => {};
  server('systemd-run', '--quiet', '--collect', `--unit=${spinners}`, '--property=RuntimeMaxSec=120', 'bash', '-c', spin);
  return () => { server('systemctl', 'stop', spinners); };
};

/** 040/NFR-001: five authenticated real screens share collection, including a log and detail. */
export default class PanelBudgetProof {
  static async run(browser: Browser, current: Page, server: Server): Promise<void> {
    const state = await current.context().storageState();
    const contexts = await Promise.all(Array.from({ length: 5 }, () => browser.newContext({
      storageState: state, viewport: { width: 1280, height: 900 },
    })));
    try {
      const pages = await Promise.all(contexts.map((context) => context.newPage()));
      const screens = ['geral', 'servidor', 'acessos?aba=pedidos', 'logs', 'postgresql'];
      const firstScreens: number[] = [];
      await Promise.all(pages.map(async (page, index) => {
        const opened = performance.now();
        await page.goto(`https://painel.x-coach.app/#${screens[index]}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        firstScreens[index] = performance.now() - opened;
        expect(firstScreens[index], `First screen ${screens[index]} in milliseconds`).toBeLessThan(1000);
        await expect(page.locator('#stream')).toHaveText('Ao vivo', { timeout: 90_000 });
        expect(await page.evaluate(() => document.visibilityState)).toBe('visible');
      }));
      process.stdout.write(`ok: five first screens ${firstScreens.map((value) => value.toFixed(1)).join(', ')}ms\n`);
      const access = pages[2];
      if (!access) throw new Error('The request detail page is unavailable.');
      await access.getByRole('region', { name: 'Pedidos', exact: true }).locator('tbody tr').first().getByRole('button')
        .first()
        .click();
      await expect(access.getByRole('dialog')).toBeVisible();
      // systemd accounts for the complete cgroup, including short-lived collector children.
      const consumed = () => {
        const value = server('systemctl', 'show', 'xnurse-panel-agent', '--property=CPUUsageNSec', '--value').trim();
        if (!/^\d+$/u.test(value) || value === '18446744073709551615') {
          throw new Error('Complete service CPU accounting is unavailable.');
        }
        return BigInt(value);
      };
      const release = hold(server);
      let percent: number;
      try {
        const first = consumed();
        const start = Date.now();
        await current.waitForTimeout(60_000);
        const used = Number(consumed() - first) / 1_000_000_000;
        const seconds = (Date.now() - start) / 1000;
        percent = (used / seconds) * 100;
      } finally {
        release();
      }
      expect(percent).toBeLessThan(3);
      await Promise.all(pages.map(async (page) => {
        await expect(page.locator('#stream')).toHaveText('Ao vivo');
      }));
      process.stdout.write(`ok: five live pages; agent CPU ${percent.toFixed(3)}% of one CPU over 60 seconds\n`);
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
    }
  }
}
