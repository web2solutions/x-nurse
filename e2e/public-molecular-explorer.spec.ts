import AxeBuilder from '@axe-core/playwright';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import {
  expect, test as base, type Locator,
} from '@playwright/test';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';
import { db } from './training-support';

// Exported DSIP calculated geometry; only the three descriptive SDF header lines are neutralized.
// Geometry SHA-256: 42bb7fd85385e3ba78a9d1d0f7c8312408054a458c3ab45c93359a2dc3d70302.
// The private export lineage remains in XNU-135; no runtime path reads this test fixture.
const structure = readFileSync(new URL('./fixtures/dsip-calculated.sdf', import.meta.url), 'utf8');

/** Pixel evidence requires a visible viewport because the actual renderer pauses offscreen. */
class MolecularViewport {
  constructor(private readonly canvas: Locator) {}

  async capture(): Promise<Buffer> {
    await this.canvas.scrollIntoViewIfNeeded();
    await expect(this.canvas).toBeInViewport();
    return this.canvas.screenshot();
  }

  async diagnostics() {
    return this.canvas.evaluate(async (canvas) => {
      const host = canvas.parentElement!;
      const intersection = new Promise<Record<string, unknown>>((resolve) => {
        let cap: ReturnType<typeof setTimeout> | undefined;
        const observer = new IntersectionObserver(([entry]) => {
          clearTimeout(cap);
          observer.disconnect();
          resolve({
            observed: true, intersects: entry.isIntersecting, ratio: entry.intersectionRatio,
          });
        });
        cap = setTimeout(() => {
          observer.disconnect();
          resolve({ observed: false });
        }, 1000);
        observer.observe(host);
      });
      const cadence = new Promise<number[]>((resolve) => {
        const timestamps: number[] = [];
        let pending = 0;
        const cap = setTimeout(() => {
          cancelAnimationFrame(pending);
          resolve(timestamps);
        }, 1000);
        const frame = (at: number) => {
          timestamps.push(at);
          if (timestamps.length === 3) {
            clearTimeout(cap);
            resolve(timestamps);
          } else pending = requestAnimationFrame(frame);
        };
        pending = requestAnimationFrame(frame);
      });
      const [observedIntersection, frameTimestamps] = await Promise.all([intersection, cadence]);
      const bounds = host.getBoundingClientRect();
      return {
        visibility: document.visibilityState,
        focused: document.hasFocus(),
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        intersection: observedIntersection,
        frameTimestamps,
        host: {
          top: bounds.top, bottom: bounds.bottom, width: bounds.width, height: bounds.height,
        },
        viewport: { width: window.innerWidth, height: window.innerHeight },
      };
    });
  }
}

type MolecularProof = {
  explorer: Locator;
  canvas: Locator;
  atoms: Locator;
  bonds: Locator;
  inspector: Locator;
  viewport: MolecularViewport;
};

const test = base.extend<{ molecular: MolecularProof }>({
  molecular: async ({ page, request }, use) => {
    const database = new URL(process.env.MIGRATION_DATABASE_URL ?? 'postgres://invalid.invalid/').pathname;
    expect(!!process.env.CI || /^\/xnurse_e2e_\d+$/u.test(database), 'Use the isolated bun run e2e database.').toBe(true);
    const geometry = `${structure.split('\n').slice(3).join('\n').trimEnd()}\n`;
    expect(createHash('sha256').update(geometry).digest('hex')).toBe('42bb7fd85385e3ba78a9d1d0f7c8312408054a458c3ab45c93359a2dc3d70302');
    const scenario = await publishProduct(request, {
      sealedShelfDays: null, reconstitutedShelfDays: null,
    });
    const client = await db();
    try {
      await client.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS guide jsonb');
      const guide = {
        scalars: {
          moleculeStructure: structure,
          moleculeFormat: 'SDF',
          moleculeSource: 'Generated 3D',
          // Synthetic citation for the isolated catalog record, not a deposition claim for DSIP.
          pdbId: '9TST',
          aminoAcidSequence: 'Trp-Ala-Gly-Gly-Asp-Ala-Ser-Gly-Glu',
        },
        texts: {},
        reconstitution: null,
        syringe: null,
        protocolTiers: null,
        blendComponents: null,
        gaps: [],
      };
      const written = await client.query('UPDATE products SET guide = $1::jsonb WHERE slug = $2', [JSON.stringify(guide), scenario.slug]);
      expect(written.rowCount).toBe(1);
      const response = await request.get(`${origins.api}/v1/public/catalog/products/${scenario.slug}`);
      expect(response.status(), await response.text()).toBe(200);
      expect(await response.json()).toMatchObject({
        slug: scenario.slug, type: 'peptide', lifecycle: 'published', guide: { scalars: { pdbId: '9TST' } },
      });
      const opened = await page.goto(`${ptSite(origins.site, '/peptideos')}/${scenario.slug}`);
      expect(opened?.status(), 'A published API product must be available through the real site.').toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(scenario.name);
      const explorer = page.getByTestId('molecular-explorer');
      await explorer.scrollIntoViewIfNeeded();
      await expect(explorer).toHaveAttribute('data-render-state', 'ready');
      await expect(explorer.getByText('Modelo 3D calculado', { exact: true })).toBeVisible();
      await expect(explorer.getByText('108 átomos · 109 ligações', { exact: true })).toBeVisible();
      const canvas = explorer.locator('canvas');
      await expect(canvas).toBeVisible();
      const atoms = explorer.getByLabel('Átomo', { exact: true });
      const bonds = explorer.getByLabel('Ligação', { exact: true });
      await expect(atoms.locator('option')).toHaveCount(109);
      await expect(bonds.locator('option')).toHaveCount(110);
      await use({
        explorer,
        canvas,
        atoms,
        bonds,
        inspector: explorer.getByTestId('molecular-inspector'),
        viewport: new MolecularViewport(canvas),
      });
      const persisted = await client.query<{ structure: string }>(
        "SELECT guide->'scalars'->>'moleculeStructure' AS structure FROM products WHERE slug = $1",
        [scenario.slug],
      );
      expect(persisted.rows[0]?.structure).toBe(structure);
    } finally {
      await scenario.archive();
      await client.end();
    }
  },
});

test.describe.configure({ timeout: 120_000 });

// Also covers 009/AC-015.2. Keep the full title pinned by the browser gate.
test('009/AC-013.1, 009/AC-014.2, 009/AC-015.1, 009/AC-018.2: DSIP inspection and representation controls change actual pixels', async ({ molecular, page }) => {
  const {
    explorer, canvas, atoms, bonds, inspector, viewport,
  } = molecular;
  const origin = explorer.locator('details').filter({ hasText: 'Origem do modelo' });
  await origin.locator('summary').click();
  await expect(origin).toContainText('Origem registrada: Generated 3D');
  await atoms.selectOption('1');
  await expect(inspector).toContainText('Oxigênio · átomo 1');
  await expect(inspector).toContainText('x 11.207 · y -4.029 · z -1.495 Å');
  await bonds.selectOption('1');
  await expect(inspector).toContainText('Átomos 1 e 32 · dupla');
  await explorer.getByRole('region', { name: 'Sequência de aminoácidos' }).getByRole('button', { name: /9\s*Glu/u }).click();
  await expect(inspector).toContainText('Glu · posição 9. O registro não associa este resíduo a átomos específicos.');
  const representation = explorer.getByLabel('Representação', { exact: true });
  await atoms.selectOption('1');
  const both = await viewport.capture();
  await representation.selectOption('atoms');
  await expect(explorer).toHaveAttribute('data-style', 'atoms');
  await expect(atoms).toHaveValue('1');
  await expect(inspector).toContainText('Oxigênio · átomo 1');
  await expect.poll(async () => (await viewport.capture()).equals(both)).toBe(false);
  const spheres = await viewport.capture();
  await representation.selectOption('bonds');
  await expect(explorer).toHaveAttribute('data-style', 'bonds');
  await expect(inspector).toContainText('Oxigênio · átomo 1');
  await expect.poll(async () => (await viewport.capture()).equals(spheres)).toBe(false);
  await representation.selectOption('both');
  const hydrogens = await viewport.capture();
  await explorer.getByRole('button', { name: 'Ocultar H', exact: true }).click();
  await expect(explorer.getByRole('button', { name: 'Mostrar H', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(atoms.locator('option')).toHaveCount(61);
  await expect.poll(async () => (await viewport.capture()).equals(hydrogens)).toBe(false);
  const withoutHydrogens = await viewport.capture();
  await explorer.getByRole('button', { name: 'Mostrar H', exact: true }).click();
  await expect(atoms.locator('option')).toHaveCount(109);
  await expect.poll(async () => (await viewport.capture()).equals(withoutHydrogens)).toBe(false);
  const labelsButton = explorer.getByRole('button', { name: 'Rótulos', exact: true });
  await expect(labelsButton).toHaveAttribute('aria-pressed', 'false');
  await labelsButton.click();
  await expect(labelsButton).toHaveAttribute('aria-pressed', 'false');
  await expect(explorer.getByText('Os rótulos ficam só nos modelos pequenos.')).toBeVisible();
  await explorer.getByRole('button', { name: 'Girar', exact: true }).click();
  await explorer.getByRole('button', { name: 'Desempenho da vista', exact: true }).click();
  const performance = explorer.getByRole('button', { name: /FPS · ocultar desempenho/u });
  const rotating = await viewport.capture();
  try {
    await expect.poll(async () => (await viewport.capture()).equals(rotating)).toBe(false);
  } finally {
    // Bounded observation only: these samples never replace or weaken the pixel assertion.
    writeFileSync(test.info().outputPath('molecular-motion-diagnostics.json'), JSON.stringify({
      ...await viewport.diagnostics(),
      fps: await performance.textContent(),
      motionPressed: await explorer.getByRole('button', { name: 'Pausar giro', exact: true }).getAttribute('aria-pressed'),
    }, null, 2));
  }
  await expect(performance).toHaveText(/^[1-9]\d* FPS · ocultar desempenho$/u);
  // Requested motion resumes after real navigation out of and back into the visible viewport.
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
  await expect(canvas).not.toBeInViewport();
  const reentered = await viewport.capture();
  await expect(explorer.getByRole('button', { name: 'Pausar giro', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await viewport.capture()).equals(reentered)).toBe(false);
  await explorer.getByRole('button', { name: 'Pausar giro', exact: true }).click();
  await expect(explorer.getByRole('button', { name: 'Girar', exact: true })).toHaveAttribute('aria-pressed', 'false');
});

test('009/AC-014.1, 009/AC-014.3, 009/AC-016.1, 009/AC-016.2, 009/AC-017.2: DSIP source distance survives camera changes and graphics recovery', async ({ molecular, page }) => {
  const {
    explorer, canvas, atoms, inspector, viewport,
  } = molecular;
  await explorer.getByRole('button', { name: 'Medir', exact: true }).click();
  const distance = explorer.getByTestId('molecular-distance');
  await expect(distance).toHaveText('0/2 átomos escolhidos');
  await atoms.focus();
  await expect(atoms).toBeFocused();
  // Use the browser's supported native-control action; camera and dialog keys stay explicit.
  await atoms.selectOption('1');
  await expect(atoms).toHaveValue('1');
  await expect(distance).toHaveText('1/2 átomos escolhidos');
  await atoms.selectOption('2');
  await expect(atoms).toHaveValue('2');
  await expect(distance).toHaveText('13.600 Å');
  const camera = explorer.getByRole('group', { name: 'Vista 3D.', exact: false });
  const initial = await viewport.capture();
  await camera.focus();
  await camera.press('ArrowRight');
  await expect.poll(async () => (await viewport.capture()).equals(initial)).toBe(false);
  await expect(distance).toHaveText('13.600 Å');
  const rotated = await viewport.capture();
  await explorer.getByRole('button', { name: 'Aproximar molécula', exact: true }).click();
  await expect.poll(async () => (await viewport.capture()).equals(rotated)).toBe(false);
  await expect(distance).toHaveText('13.600 Å');
  const zoomed = await viewport.capture();
  await explorer.getByRole('button', { name: 'Afastar molécula', exact: true }).click();
  await expect.poll(async () => (await viewport.capture()).equals(zoomed)).toBe(false);
  const beforePan = await viewport.capture();
  const bounds = await canvas.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(
    bounds!.x + bounds!.width / 2 + 50,
    bounds!.y + bounds!.height / 2 + 15,
    { steps: 5 },
  );
  await page.mouse.up({ button: 'right' });
  await expect.poll(async () => (await viewport.capture()).equals(beforePan)).toBe(false);
  await expect(distance).toHaveText('13.600 Å');
  const pointerPan = await viewport.capture();
  await camera.focus();
  await camera.press('Shift+ArrowRight');
  await expect.poll(async () => (await viewport.capture()).equals(pointerPan)).toBe(false);
  await expect(distance).toHaveText('13.600 Å');
  const translated = await viewport.capture();
  await explorer.getByRole('button', { name: 'Centralizar molécula', exact: true }).click();
  await expect.poll(async () => (await viewport.capture()).equals(translated)).toBe(false);
  await expect(distance).toHaveText('13.600 Å');
  await explorer.getByRole('button', { name: 'Limpar seleção', exact: true }).click();
  await expect(distance).toHaveText('0/2 átomos escolhidos');
  await explorer.getByRole('button', { name: 'Selecionar', exact: true }).click();
  await expect(explorer.getByTestId('molecular-distance')).toHaveCount(0);
  const expand = explorer.getByRole('button', { name: 'Ampliar explorador', exact: true });
  await expand.click();
  await expect(explorer).toHaveAttribute('role', 'dialog');
  await expect(explorer).toHaveAttribute('data-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(explorer).toHaveAttribute('data-expanded', 'false');
  await expect(expand).toBeFocused();
  await expect(explorer).toHaveAttribute('data-render-state', 'ready');
  await page.screenshot({ path: test.info().outputPath('dsip-molecular-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await explorer.scrollIntoViewIfNeeded();
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(fits).toBe(true);
  await expect(atoms).toBeVisible();
  await expect(explorer.getByLabel('Representação', { exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('dsip-molecular-mobile.png'), fullPage: true });
  // Real WebGL context loss; source-backed inspection stays available while the view recovers.
  await explorer.getByRole('button', { name: 'Girar', exact: true }).click();
  await explorer.getByRole('button', { name: 'Desempenho da vista' }).click();
  const lost = await canvas.evaluate((element) => {
    const gl = (element as HTMLCanvasElement).getContext('webgl2');
    const extension = gl?.getExtension('WEBGL_lose_context');
    if (!extension) return false;
    extension.loseContext();
    return true;
  });
  expect(lost, 'The real graphics context supports the context-loss recovery proof.').toBe(true);
  await expect(explorer).toHaveAttribute('data-render-state', 'error');
  await expect(explorer.getByText('A vista 3D não carregou.', { exact: true })).toBeVisible();
  await expect(explorer.getByRole('button', { name: 'Centralizar molécula' })).toBeDisabled();
  await expect(explorer.getByLabel('Representação', { exact: true })).toBeDisabled();
  await expect(explorer.getByRole('button', { name: 'Girar', exact: true })).toBeDisabled();
  await expect(explorer.getByText(/FPS ·/u)).toHaveCount(0);
  await explorer.getByRole('button', { name: 'Medir', exact: true }).press('Enter');
  await atoms.selectOption('1');
  await expect(inspector).toContainText('x 11.207 · y -4.029 · z -1.495 Å');
  await atoms.selectOption('2');
  await expect(distance).toHaveText('13.600 Å');
  await expect(explorer.getByRole('region', { name: 'Sequência de aminoácidos' })).toBeVisible();
  await explorer.getByRole('button', { name: 'Tentar novamente', exact: true }).click();
  await expect(explorer).toHaveAttribute('data-render-state', 'ready');
  await expect(explorer.locator('canvas')).toHaveCount(1);
  await expect(distance).toHaveText('13.600 Å');
  await expect(explorer.getByRole('button', { name: 'Girar', exact: true })).toBeEnabled();
  await expect(explorer.getByRole('button', { name: 'Centralizar molécula' })).toBeEnabled();
  await expect(explorer.getByLabel('Representação', { exact: true })).toBeEnabled();
});

test('009/AC-017.1: the keyboard reaches the DSIP inspector, measurement and dialog exit', async ({ molecular, page }) => {
  const {
    explorer, atoms, bonds, inspector,
  } = molecular;
  // AC-013.2: a reference alone cannot inherit geometry or selection from the calculated model.
  const source = page.getByRole('combobox', { name: 'Fonte da estrutura' });
  await expect(source).toHaveValue('calculated');
  await atoms.selectOption('1');
  await source.press('r');
  await expect(source).toBeFocused();
  await expect(source).toHaveValue('pdb');
  await expect(page.getByRole('status').filter({ hasText: 'PDB 9TST' })).toContainText('sem coordenadas');
  await expect(explorer.getByRole('region', { name: 'Sequência de aminoácidos' })).toBeVisible();
  await expect(explorer.getByRole('button', { name: /^Trp 1 /u })).toBeVisible();
  const scan = await new AxeBuilder({ page }).include('.guide-workspace')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations.map(({ id, nodes }) => [id, nodes.map((n) => n.target)])).toEqual([]);
  await expect(explorer.locator('canvas')).toHaveCount(0);
  await expect(inspector).toHaveCount(0);
  // Focus the first residue, then return to start a fresh native type-ahead search.
  await page.keyboard.press('Tab');
  await expect(explorer.getByRole('button', { name: /^Trp 1 /u })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(source).toBeFocused();
  await page.keyboard.press('m');
  await expect(source).toHaveValue('calculated');
  await expect(explorer).toHaveAttribute('data-render-state', 'ready');
  await expect(explorer.locator('canvas')).toHaveCount(1);
  await expect(atoms).toHaveValue('');
  const expand = explorer.getByRole('button', { name: 'Ampliar explorador' });
  await expand.press('Enter');
  const select = explorer.getByRole('button', { name: 'Selecionar', exact: true });
  await expect(select).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  const last = explorer.getByRole('button', { name: /9\s*Glu/u });
  await expect(last).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(inspector).toContainText('Glu · posição 9');
  await page.keyboard.press('Tab');
  await expect(select).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(explorer.getByRole('button', { name: 'Medir', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(explorer.getByLabel('Representação', { exact: true })).toBeFocused();
  await atoms.focus();
  // Native type-ahead cycles through the two first oxygens in the exported SDF.
  await page.keyboard.press('o');
  await expect(atoms).toHaveValue('1');
  await page.keyboard.press('o');
  await expect(explorer.getByTestId('molecular-distance')).toHaveText('13.600 Å');
  await page.keyboard.press('Tab');
  await expect(bonds).toBeFocused();
  await page.keyboard.press('1');
  await expect(inspector).toContainText('Átomos 1 e 32 · dupla');
  await explorer.getByRole('button', { name: 'Limpar seleção' }).press('Enter');
  await expect(explorer.getByTestId('molecular-distance')).toHaveText('0/2 átomos escolhidos');
  await page.keyboard.press('Escape');
  await expect(expand).toBeFocused();
});
