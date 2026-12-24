import { expect, test } from 'bun:test';
import { act, createElement } from 'react';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { ColumnChart, LineChart, seriesColors } from './pages/nutrition/chart';

test('024/T-007 timeline clamps dates and separates hover from touch', async () => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  FrontEndCoverage.ensureDom();
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const from = '2026-12-01';
  const chosen = '2026-12-03';
  const to = '2026-12-05';
  const selected: string[] = [];
  const format = (n: number) => `${n} kg`;
  try {
    await act(async () => {
      root.render(createElement(LineChart, {
        label: 'Peso',
        slider: 'Dia 3',
        range: { from, to },
        reference: { name: 'Meta', value: 70 },
        series: [{
          name: 'Peso registrado',
          points: [{ day: from, value: 72 }, { day: to, value: 71 }],
          color: seriesColors[0],
          dots: true,
        }],
        chosen,
        format,
        onChoose: (day) => { selected.push(day); },
      }));
    });
    const slider = host.querySelector<HTMLElement>('[role="slider"]');
    if (!slider) throw new Error('Missing timeline');
    expect(slider.getAttribute('aria-valuenow')).toBe('3');
    expect(slider.getAttribute('aria-valuemax')).toBe('5');
    expect(slider.getAttribute('aria-valuetext')).toBe('Dia 3');
    const point = async (type: string, share: number, pointerType = 'mouse') => {
      const clientX = share * slider.getBoundingClientRect().width;
      await act(async () => {
        const event = new window.PointerEvent(type, { bubbles: true, clientX, pointerType });
        slider.dispatchEvent(event);
      });
    };
    await point('pointermove', 1);
    expect(slider.textContent).toContain('Peso registrado');
    expect(slider.textContent).toContain('71 kg');
    await point('pointermove', 0);
    expect(slider.textContent).toContain('72 kg');
    await point('pointerout', 0);
    expect(slider.textContent).not.toContain('Peso registrado');
    await point('pointermove', 1, 'touch');
    expect(slider.textContent).not.toContain('Peso registrado');
    expect(selected).toEqual([]);
    await point('pointerup', -0.2);
    await point('pointerup', 1.4, 'touch');
    await point('pointerup', 0.5);
    expect(selected).toEqual([from, to, chosen]);
    const key = async (name: string) => {
      const event = new window.KeyboardEvent('keydown', {
        key: name,
        bubbles: true,
        cancelable: true,
      });
      await act(async () => { slider.dispatchEvent(event); });
      return event.defaultPrevented;
    };
    expect(await key('Tab')).toBe(false);
    expect(await key('PageUp')).toBe(true);
    expect(await key('PageDown')).toBe(true);
    expect(await key('Home')).toBe(true);
    expect(await key('End')).toBe(true);
    expect(await key('ArrowRight')).toBe(true);
    expect(await key('ArrowDown')).toBe(true);
    expect(selected.slice(3)).toEqual([to, from, from, to, '2026-12-04', '2026-12-02']);
    await act(async () => {
      root.render(createElement(ColumnChart, {
        format,
        color: seriesColors[0],
        columns: [
          {
            key: from, label: '1', value: null, target: null, spoken: 'Sem medida', chosen: true,
          },
          {
            key: to,
            label: '5',
            value: 71,
            target: 70,
            spoken: '71 kg no dia 5',
            onChoose: () => { selected.push(to); },
          },
        ],
      }));
    });
    const bar = host.querySelector('.cursor-pointer');
    if (!bar) throw new Error('Missing chart column');
    expect(host.querySelector('p')?.textContent).toBe('Sem medida');
    await act(async () => {
      bar.dispatchEvent(new window.PointerEvent('pointerover', { bubbles: true }));
    });
    expect(host.querySelector('p')?.textContent).toBe('71 kg no dia 5');
    await act(async () => {
      bar.dispatchEvent(new window.PointerEvent('pointerup', { bubbles: true }));
      bar.dispatchEvent(new window.PointerEvent('pointerout', { bubbles: true }));
    });
    expect(selected.at(-1)).toBe(to);
    expect(host.querySelector('p')?.textContent).toBe('Sem medida');
  } finally {
    await act(async () => { root.unmount(); });
    host.remove();
  }
});
