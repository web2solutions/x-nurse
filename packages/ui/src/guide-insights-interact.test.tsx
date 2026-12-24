import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { describe, expect, test } from 'bun:test';
import { guideInsightsSchema } from '@x-nurse/contracts';
import {
  CycleSimulator, IncidenceChart, ProtocolStudio, ResultProjector, RiskTiers, TrialExplorer,
} from '@x-nurse/ui/guide';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';

function insightsOf(): ReturnType<typeof guideInsightsSchema.parse> {
  const parsed: unknown = JSON.parse(
    readFileSync(path.join(process.cwd(), 'seed/peptide-guide-insights.json'), 'utf8'),
  );
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Guide insights fixture is not an object.');
  }
  return guideInsightsSchema.parse((parsed as Record<string, unknown>)['bpc-157']);
}

async function mount(view: unknown): Promise<{
  host: HTMLElement;
  act: typeof import('react').act;
  close: () => Promise<void>;
}> {
  FrontEndCoverage.ensureDom();
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(view as never);
  });
  return {
    host,
    act,
    close: async () => {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe('024/FR-006 guide insight widgets', () => {
  test('024/AC-006.2 opens every insight tab, slider, and trial arm', async () => {
    const insights = insightsOf();
    const page = await mount(createElement('div', null, [
      createElement(RiskTiers, {
        key: 'risk',
        sideEffects: insights.sideEffects,
        mistakes: insights.mistakes,
      }),
      createElement(ProtocolStudio, { key: 'protocol', insights }),
      createElement(CycleSimulator, { key: 'cycle', insights }),
      createElement(ResultProjector, { key: 'result', projection: insights.projection }),
      createElement(TrialExplorer, { key: 'trials', trials: insights.trials }),
      createElement(IncidenceChart, { key: 'incidence', sideEffects: insights.sideEffects }),
    ]));
    const tabs = [...page.host.querySelectorAll('[role="tab"]')];
    await tabs.reduce(async (previous, tab) => {
      await previous;
      await page.act(async () => {
        (tab as HTMLElement).click();
      });
    }, Promise.resolve());
    const ranges = [...page.host.querySelectorAll('input[type="range"]')];
    await ranges.reduce(async (previous, item) => {
      await previous;
      const range = item;
      if (!(range instanceof HTMLInputElement)) throw new Error('Missing control');
      await page.act(async () => {
        range.value = range.max || '2';
        range.dispatchEvent(new Event('input', { bubbles: true }));
        range.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }, Promise.resolve());
    const weight = page.host.querySelector('input[inputmode="decimal"]');
    if (weight instanceof HTMLInputElement) {
      await page.act(async () => {
        FrontEndCoverage.writeField(weight, '80');
      });
    }
    const buttons = [...page.host.querySelectorAll('button')].slice(0, 24);
    expect(buttons.length).toBeGreaterThan(0);
    await buttons.reduce(async (previous, button) => {
      await previous;
      await page.act(async () => {
        button.click();
      });
    }, Promise.resolve());
    expect(page.host.textContent ?? '').toMatch(/Riscos|Protocolos|ciclo|Antes|Ensaios/iu);
    await page.close();
  });
});
