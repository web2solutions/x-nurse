import { createElement } from 'react';
import { describe, expect, test } from 'bun:test';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { MoleculeThumb } from './components/UI/scenes/molecule-thumb';

const sdf = `Example
 calculated

  3  2  0  0  0  0            999 V2000
    0.0000    0.0000    0.0000 O   0  0
    3.0000    4.0000    0.0000 C   0  0
    3.0000    4.0000    2.0000 H   0  0
  1  2  2  0
  2  3  1  0
M  END
$$$$`;

describe('024/FR-006 molecule thumb', () => {
  test('024/AC-006.2 loads a published structure onto the card', async () => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const source = `data:text/plain,${encodeURIComponent(sdf)}`;
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(createElement(MoleculeThumb, {
        source,
        poster: createElement('span', null, 'poster'),
      }));
    });
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-molecule="live"]');
    expect(host.querySelector('canvas')).not.toBeNull();
    const card = host.querySelector('[data-molecule]');
    card?.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, clientX: 40, clientY: 40, pointerType: 'mouse',
    }));
    card?.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    expect(host.textContent ?? '').toContain('poster');
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
