import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import stillMark from './still-inputs.ts';
import type { DrawnStill } from './still-page.ts';

// Renders the pictures of the home scene at rest (decision 0085): `bun run home:stills`.

const acts = ['eat', 'take', 'train'] as const;
const modes = {
  dark: {
    background: '#0b1220', eat: '#6ee7b7', take: '#38bdf8', train: '#fb923c',
  },
  light: {
    background: '#f8fafc', eat: '#166534', take: '#0369a1', train: '#9a3412',
  },
} as const;
const LIMIT = 60 * 1024;

/** Draws the six pictures from the sources of `root`, and writes them under `out`. */
export default async function drawStills(root: string, out = root): Promise<void> {
  const built = await Bun.build({
    entrypoints: [fileURLToPath(new URL('./still-page.ts', import.meta.url))], target: 'browser',
  });
  if (!built.success) throw new AggregateError(built.logs, 'the page of the stills did not build');
  const script = await built.outputs[0]!.text();

  const pictures = join(out, 'apps/site/public/home');
  mkdirSync(pictures, { recursive: true });
  const browser = await chromium.launch();
  const spots: Record<string, readonly [number, number]> = {};
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    await page.setContent('<body style="margin:0"><div id="stage" style="width:1000px;height:800px"></div></body>');
    await page.addScriptTag({ content: script, type: 'module' });
    await page.waitForFunction(() => 'drawStill' in window);
    const jobs = acts.flatMap((act) => (['dark', 'light'] as const).map((mode) => ({ act, mode })));
    await jobs.reduce(async (before, { act, mode }) => {
      await before;
      const { background, [act]: color } = modes[mode];
      const still = await page.evaluate(async (job) => {
        const host = document.querySelector<HTMLElement>('#stage')!;
        host.style.setProperty('--color-background', job.background);
        host.style.setProperty('--act', job.color);
        const { drawStill } = window as unknown as {
          drawStill: (chosen: string, limit: number) => Promise<DrawnStill>;
        };
        return drawStill(job.act, job.limit);
      }, {
        act, background, color, limit: LIMIT,
      });
      if (!still.picture) throw new Error(`${act} ${mode} does not fit in ${LIMIT} bytes`);
      const bytes = Buffer.from(still.picture.split(',')[1]!, 'base64');
      writeFileSync(join(pictures, `bench-${act}-${mode}.webp`), bytes);
      still.spots.forEach(([anchor, [x, y]]) => {
        spots[anchor] = [Number(x.toFixed(4)), Number(y.toFixed(4))];
      });
      process.stdout.write(`home:stills ${act} ${mode} ${Math.round(bytes.length / 1024)} KB\n`);
    }, Promise.resolve());
  } finally {
    await browser.close();
  }
  writeFileSync(
    join(out, 'apps/site/src/assets/home-bench.json'),
    `${JSON.stringify({ mark: stillMark(root), spots }, null, 2)}\n`,
  );
}

if (import.meta.main) await drawStills(fileURLToPath(new URL('../../../', import.meta.url)));
