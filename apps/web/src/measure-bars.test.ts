import { createElement } from 'react';
import { describe, expect, test } from 'bun:test';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { MeasureBars } from './measure-bars';

describe('024/FR-006 measure bars', () => {
  test('024/AC-006.2 renders labeled bars and the empty case', async () => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(createElement(MeasureBars, {
        caption: 'Macros',
        items: [
          {
            key: 'p', label: 'Proteína', value: 40, text: '40 g', testId: 'bar-p',
          },
          {
            key: 'c', label: 'Carbo', value: 0, text: '0 g',
          },
        ],
      }));
    });
    expect(host.textContent).toContain('Proteína');
    await act(async () => {
      root.render(createElement(MeasureBars, { caption: 'Vazio', items: [] }));
    });
    expect(host.textContent).toBe('');
    await act(async () => {
      root.render(createElement(MeasureBars, {
        caption: 'Escala',
        scale: 0,
        items: [{
          key: 'z', label: 'Zero', value: 3, text: '3',
        }],
      }));
    });
    expect(host.textContent).toContain('Zero');
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
