import {
  afterAll, beforeAll, describe, expect, it, spyOn,
} from 'bun:test';
import { chromium, type Browser } from '@playwright/test';
import {
  mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import FrontEndCoverage from '../../test-coverage/front-end-coverage.ts';
import stillMark from './still-inputs.ts';
import type { DrawnStill } from './still-page.ts';
import drawStills from './stills.ts';

const root = join(import.meta.dir, '../../..');
type Draw = (act: string, limit: number) => Promise<DrawnStill>;

describe('the script of the stills (decision 0085)', () => {
  let out = '';
  /** How many bytes each quality takes, for one unit of quality. */
  let weight = 1;
  const quiet = spyOn(process.stdout, 'write').mockImplementation(() => true);
  let closed = 0;
  const browser = spyOn(chromium, 'launch').mockImplementation(async () => ({
    newPage: async () => ({
      setContent: async (html: string) => { document.body.innerHTML = html; },
      addScriptTag: async ({ content }: { content: string }) => {
        // The bundle holds the scene; the test runs the same module from its source.
        expect(content).toContain('drawStill');
        await import('./still-page.ts');
      },
      waitForFunction: async (ready: () => boolean) => { expect(ready()).toBe(true); },
      evaluate: async (run: (job: unknown) => unknown, job: unknown) => run(job),
    }),
    close: async () => { closed += 1; },
  }) as unknown as Browser);

  beforeAll(() => {
    FrontEndCoverage.ensureDom();
    Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() }, configurable: true });
    HTMLCanvasElement.prototype.toDataURL = (_type?: string, quality?: number) => (
      `data:image/webp;base64,${Buffer.alloc(Math.round(weight * quality!)).toString('base64')}`);
    out = mkdtempSync(join(tmpdir(), 'x-nurse-stills-'));
    mkdirSync(join(out, 'apps/site/src/assets'), { recursive: true });
  });
  afterAll(() => {
    quiet.mockRestore();
    browser.mockRestore();
    rmSync(out, { recursive: true });
  });

  it('writes a picture for each choice and appearance, the labels, and the mark', async () => {
    weight = 1_000;
    await drawStills(root, out);
    expect(readdirSync(join(out, 'apps/site/public/home')).sort()).toEqual([
      'bench-eat-dark.webp', 'bench-eat-light.webp', 'bench-take-dark.webp',
      'bench-take-light.webp', 'bench-train-dark.webp', 'bench-train-light.webp',
    ]);
    const { mark, spots } = JSON.parse(readFileSync(join(out, 'apps/site/src/assets/home-bench.json'), 'utf8')) as {
      mark: string; spots: Record<string, number[]>;
    };
    expect(mark).toBe(stillMark(root));
    expect(Object.keys(spots).sort()).toEqual([
      'bar', 'blister', 'dumbbell', 'egg', 'jar', 'kettle', 'main', 'side', 'vial',
    ]);
    expect(closed).toBe(1);
  }, 60_000);

  it('takes the best quality that fits, and refuses a picture that never does', async () => {
    weight = 100_000;
    const { picture } = await (window as unknown as { drawStill: Draw }).drawStill('eat', 70_000);
    expect(Buffer.from(picture.split(',')[1]!, 'base64')).toHaveLength(66_000);
    weight = 1_000_000;
    await expect(drawStills(root, out)).rejects.toThrow('eat dark does not fit');
    expect(closed).toBe(2);
  }, 60_000);
});
