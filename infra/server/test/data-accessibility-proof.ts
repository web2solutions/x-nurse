import { expect, type Page } from '@playwright/test';

/**
 * 040/NFR-002 T-021: exercises the installed adapter in the real, opaque pg-view frame.
 * Temporary DOM fixtures cover vendor mutation, existing semantics and resize handling. They
 * do not replace application methods, vendor scripts, transport, database or permission checks.
 * The caller runs the complete iframe accessibility audit after these fixtures are removed.
 */
export default class DataAccessibilityProof {
  static async run(page: Page): Promise<void> {
    const frame = page.frameLocator('iframe[title="pg-view"]');
    const host = frame.locator('#panel-accessibility-proof');
    expect(await frame.locator('body').evaluate(() => {
      try { return window.parent.document.title; } catch { return 'parent-blocked'; }
    })).toBe('parent-blocked');
    expect(await page.locator('iframe[title="pg-view"]').evaluate((element) => (
      (element as HTMLIFrameElement).contentDocument === null))).toBe(true);
    try {
      await frame.locator('body').evaluate((body) => {
        const fixture = document.createElement('section');
        fixture.id = 'panel-accessibility-proof';
        fixture.setAttribute('aria-label', 'Temporary accessibility regression proof');
        fixture.innerHTML = `<div><button id="proof-column" role="combobox">id</button>
          <div><input aria-label="Filter value" placeholder="Value"></div></div>
          <button id="proof-schema" role="combobox">public</button>
          <div><button id="proof-named" role="combobox" aria-label="Existing column">id</button>
            <input placeholder="Value"></div>
          <div id="proof-results" class="min-h-0 flex-1 overflow-auto"
            style="height:60px;width:180px;overflow:auto"><div style="height:200px">Rows</div></div>
          <div id="proof-preserved" class="min-h-0 flex-1 overflow-auto" role="log"
            aria-label="Existing results" tabindex="3" style="height:60px;width:180px;overflow:auto">
            <div style="height:200px">Rows</div></div>
          <div id="proof-resize" class="min-h-0 flex-1 overflow-auto"
            style="height:400px;width:180px;overflow:auto"><div style="height:200px">Rows</div></div>
          <div><button id="proof-previous" type="button" disabled>
            <span class="i-lucide:chevron-left" aria-hidden="true"></span></button>
            <span>Page 1 of 2 - Rows 1-50 of 59</span><button id="proof-next" type="button">
            <span class="i-lucide:chevron-right" aria-hidden="true"></span></button></div>
          <div><button id="proof-custom-previous" type="button" aria-label="Earlier results">
            <span class="i-lucide:chevron-left" aria-hidden="true"></span></button>
            <span>Page 1 of 2 - Rows 1-50 of 59</span>
            <button type="button" aria-label="Later results">
            <span class="i-lucide:chevron-right" aria-hidden="true"></span></button></div>
          <div><button id="proof-unrelated" type="button">
            <span class="i-lucide:chevron-right" aria-hidden="true"></span></button></div>`;
        body.append(fixture);
      });
      await expect(host.locator('#proof-column')).toHaveAttribute('aria-label', 'Filter column');
      await expect(host.locator('#proof-schema')).not.toHaveAttribute('aria-label');
      await expect(host.locator('#proof-named')).toHaveAttribute('aria-label', 'Existing column');
      await expect(host.locator('#proof-previous')).toHaveAttribute('aria-label', 'Previous page');
      await expect(host.locator('#proof-previous')).toBeDisabled();
      await expect(host.locator('#proof-next')).toHaveAttribute('aria-label', 'Next page');
      await expect(host.locator('#proof-next')).toBeEnabled();
      await expect(host.locator('#proof-custom-previous')).toHaveAttribute('aria-label', 'Earlier results');
      await expect(host.locator('#proof-unrelated')).not.toHaveAttribute('aria-label');
      await expect(host.locator('#proof-preserved')).toHaveAttribute('role', 'log');
      await expect(host.locator('#proof-preserved')).toHaveAttribute('aria-label', 'Existing results');
      await expect(host.locator('#proof-preserved')).toHaveAttribute('tabindex', '3');
      const results = host.locator('#proof-results');
      await expect(results).toHaveAttribute('role', 'region');
      await expect(results).toHaveAttribute('aria-label', 'Data grid');
      await expect(results).toHaveAttribute('tabindex', '0');
      await results.focus();
      await expect(results).toBeFocused();
      const resize = host.locator('#proof-resize');
      await expect(resize).not.toHaveAttribute('tabindex');
      await resize.evaluate((element) => { element.style.setProperty('height', '60px'); });
      await expect(resize).toHaveAttribute('tabindex', '0');
    } finally {
      await host.evaluateAll((elements) => elements.forEach((element) => element.remove()));
    }
    await expect(host).toHaveCount(0);
    process.stdout.write('ok: 040/NFR-002 real opaque pg-view adapter labels only filter columns, preserves semantics, focuses scroll panes and handles mutation/resize; temporary DOM removed\n');
  }
}
