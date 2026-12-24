import { createElement } from 'react';
import { describe, expect, test } from 'bun:test';
import { CalendarField, ClockField, Combobox } from '@x-nurse/ui';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';

async function mount(view: unknown): Promise<{
  host: HTMLElement;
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
    close: async () => {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe('024/FR-006 field widgets', () => {
  test('024/AC-006.2 types a day, a clock, and a searchable option', async () => {
    const { act } = await import('react');
    const calendar = await mount(createElement(CalendarField, {
      name: 'collectedOn',
      defaultValue: '2026-12-20',
      'aria-label': 'Dia',
    }));
    const day = calendar.host.querySelector('input:not([type="hidden"])') as HTMLInputElement | null;
    expect(day?.value).toContain('2026');
    await act(async () => {
      day?.focus();
    });
    const nextMonth = [...calendar.host.querySelectorAll('button')]
      .find((button) => button.textContent === 'Próximo mês');
    await act(async () => {
      nextMonth?.click();
    });
    const previous = [...calendar.host.querySelectorAll('button')]
      .find((button) => button.textContent === 'Mês anterior');
    await act(async () => {
      previous?.click();
    });
    const pick = [...calendar.host.querySelectorAll('button')]
      .find((button) => button.textContent === '15');
    await act(async () => {
      pick?.click();
    });
    await FrontEndCoverage.interact(calendar.host, act, 12);
    await calendar.close();

    const clock = await mount(createElement(ClockField, {
      name: 'hora',
      defaultValue: '08:00',
      'aria-label': 'Hora',
    }));
    const time = clock.host.querySelector('input:not([type="hidden"])') as HTMLInputElement | null;
    expect(time?.value).toContain('08');
    await FrontEndCoverage.interact(clock.host, act, 12);
    await clock.close();

    const combo = await mount(createElement(Combobox, {
      name: 'food',
      options: [
        { value: 'rice', label: 'Arroz branco' },
        { value: 'egg', label: 'Ovo de Galinha' },
      ],
      defaultValue: 'rice',
      'aria-label': 'Alimento',
    }));
    const food = combo.host.querySelector('input:not([type="hidden"])') as HTMLInputElement | null;
    expect(`${combo.host.textContent ?? ''} ${food?.value ?? ''}`).toMatch(/Arroz|rice/u);
    await FrontEndCoverage.interact(combo.host, act, 12);
    await combo.close();
  });
});
