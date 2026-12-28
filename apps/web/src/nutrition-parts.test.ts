import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import type { EvolutionView, PlanView } from '@x-nurse/contracts';
import { act, createElement, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';

type Shown = { host: HTMLElement; close: () => Promise<void> };

async function show(view: ReactNode): Promise<Shown> {
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root: Root = createRoot(host);
  await act(async () => { root.render(createElement(MemoryRouter, null, view)); });
  return {
    host,
    close: async () => {
      await act(async () => { root.unmount(); });
      host.remove();
    },
  };
}

const textOf = async (view: ReactNode): Promise<string> => {
  const { host, close } = await show(view);
  const text = host.textContent ?? '';
  await close();
  return text;
};

const today = '2026-12-27';
const amounts = {
  calories: 1800, protein: 120, carbohydrate: 160, fat: 60,
};

/** A period of the evolution, with only what these parts read. */
const period = (change: Record<string, unknown>): EvolutionView => ({
  today,
  summary: {
    from: '2026-12-01', to: today, weight: null, intake: { mean: { calories: 1900 } },
  },
  weights: [],
  weightGoal: null,
  ...change,
} as unknown as EvolutionView);

const moved = (first: number, last: number, spanDays = 20) => ({
  summary: {
    from: '2026-12-01',
    to: today,
    intake: { mean: { calories: 1900 } },
    weight: {
      first: { weightKg: first },
      last: { weightKg: last },
      changeKg: Math.round((last - first) * 10) / 10,
      spanDays,
    },
  },
  weights: [{ localDay: today, weightKg: last, mean7: last }],
});

describe('029 the parts of the nutrition screens that depend on what was recorded', () => {
  beforeAll(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
  });

  afterAll(() => { document.body.replaceChildren(); });

  test('FR-050 the answer says how the weight moved and how far the target is', async () => {
    const { ResultAnswer } = await import('./pages/nutrition/result-answer');
    const say = (change: Record<string, unknown>) => textOf(createElement(ResultAnswer, {
      view: period(change), run: async () => null, busy: false,
    }));
    const lost = await say({ ...moved(80, 78), weightGoal: { weightKg: 75, setOn: today } });
    expect(lost).toMatch(/Seu peso caiu 2(,0)? kg em 20 dias\./u);
    expect(lost).toMatch(/Faltam 3(,0)? kg para o peso-alvo de 75(,0)? kg\./u);
    expect(lost).toContain('Alvo 75');
    const reached = await say({ ...moved(80, 74), weightGoal: { weightKg: 75, setOn: today } });
    expect(reached).toMatch(/O peso-alvo de 75(,0)? kg foi atingido\./u);
    const gained = await say(moved(70, 71, 1));
    expect(gained).toMatch(/Seu peso subiu 1(,0)? kg em 1 dia\./u);
    expect(gained).toContain('Defina um peso-alvo em Marcas');
    expect(await say(moved(70, 70))).toContain('Seu peso ficou igual em 20 dias.');
  });

  test('FR-050 a weight is asked for here only when it would make a second day', async () => {
    const { ResultAnswer } = await import('./pages/nutrition/result-answer');
    const asks = async (change: Record<string, unknown>) => {
      const { host, close } = await show(createElement(ResultAnswer, {
        view: period(change), run: async () => null, busy: false,
      }));
      const here = host.querySelector('[data-testid="result-weight"]') !== null;
      expect(host.querySelector('[data-testid="result-weight-other"]') === null).toBe(here);
      await close();
      return here;
    };
    const one = (localDay: string) => ({ weights: [{ localDay, weightKg: 80, mean7: 80 }] });
    expect(await asks({})).toBe(true);
    expect(await asks(one('2026-12-20'))).toBe(true);
    expect(await asks(one(today))).toBe(false);
  });

  test('FR-050 a weight that was refused says so', async () => {
    const { ResultAnswer } = await import('./pages/nutrition/result-answer');
    const { host, close } = await show(createElement(ResultAnswer, {
      view: period({}), run: async () => 'O peso não foi salvo.', busy: false,
    }));
    const field = host.querySelector<HTMLInputElement>('[data-testid="result-weight"]')!;
    await act(async () => { FrontEndCoverage.writeField(field, '79'); });
    await act(async () => {
      field.form!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('O peso não foi salvo.');
    await close();
  });

  test('FR-054 each mark of the time line has its words', async () => {
    const { EvolutionRail, markText } = await import('./pages/nutrition/evolution-rail');
    const localDay = today;
    const target = { kind: 'target', localDay, calories: 2000 } as const;
    expect(markText({ ...target, previousCalories: null })).toBe('Primeira meta: 2.000 kcal');
    expect(markText({ ...target, previousCalories: 1800 })).toBe('Meta mudou de 1.800 para 2.000 kcal');
    expect(markText({ kind: 'photo', localDay, count: 1 })).toBe('Foto de progresso');
    expect(markText({ kind: 'lab', localDay, count: 3 })).toBe('3 resultados de exame');

    const rail = (expenditure: Record<string, unknown>, more = {}) => textOf(createElement(
      EvolutionRail,
      {
        view: period({
          expenditure, days: [], checkIns: [], ...more,
        }),
        chosen: today,
        onChoose: () => undefined,
        marks: [],
        run: async () => null,
        busy: false,
      },
    ));
    expect(await rail({
      kcal: 2345, loggedDays: 20, missingDays: 0, missingWeightDays: 0, weightSpanDays: 20,
    }, moved(80, 78))).toMatch(/2\.345 kcal por dia.*1\.900 kcal em média em 20 dias/u);
    expect(await rail({
      kcal: null, loggedDays: 13, missingDays: 1, missingWeightDays: 4, weightSpanDays: 10,
    })).toMatch(/Falta registrar 1 dia\..*Faltam 4 dias entre/u);
  });

  test('FR-045 the eating window follows the pointer, and only while it is held', async () => {
    const { FastingClock } = await import('./pages/nutrition/fasting-clock');
    const starts: number[] = [];
    const { host, close } = await show(createElement(FastingClock, {
      start: 12, meals: [{ name: 'meal', hour: 13 }], onStart: (start) => { starts.push(start); },
    }));
    const dial = host.querySelector<SVGSVGElement>('[data-testid="fasting-dial"]')!;
    dial.getBoundingClientRect = () => ({
      left: 0, top: 0, width: 240, height: 240,
    } as DOMRect);
    dial.setPointerCapture = () => undefined;
    const at = (hour: number) => {
      const angle = (hour / 24) * 2 * Math.PI - Math.PI / 2;
      return { clientX: 120 + 92 * Math.cos(angle), clientY: 120 + 92 * Math.sin(angle) };
    };
    const send = (type: string, hour: number) => act(async () => {
      dial.dispatchEvent(new window.PointerEvent(type, {
        bubbles: true, pointerId: 1, ...at(hour),
      }));
    });
    await send('pointermove', 15);
    expect(starts).toEqual([]);
    await send('pointerdown', 14);
    await send('pointermove', 16);
    expect(starts).toEqual([12, 14]);
    await send('pointerup', 16);
    await send('pointermove', 18);
    await send('pointerdown', 6);
    await send('pointercancel', 6);
    await send('pointermove', 9);
    // Outside the window, the middle of the window goes to the pointer.
    expect(starts).toEqual([12, 14, 2]);
    await close();
  });

  test('FR-021 a day of the plan says what was eaten, what is ahead, and what is missing', async () => {
    const { PlanDayPanel } = await import('./pages/nutrition/plan-day');
    const day = (change: Record<string, unknown>) => ({
      localDay: today, meals: [], planned: amounts, target: null, logged: null, ...change,
    } as unknown as PlanView['days'][number]);
    const placed: string[] = [];
    const panel = (one: PlanView['days'][number], held: boolean) => createElement(PlanDayPanel, {
      day: one,
      today,
      still: false,
      held: held ? { name: 'Prato' } as never : null,
      onPlace: (slot) => { placed.push(slot); },
      onEdit: () => undefined,
    });
    const open = await show(panel(day({
      logged: { consumed: amounts, ahead: 320, meals: [] },
    }), true));
    expect(open.host.querySelector('[data-testid="plan-ahead"]')?.textContent).toContain('320 kcal');
    expect(open.host.querySelector('a[href="/nutricao/avaliacao"]')).not.toBeNull();
    const place = open.host.querySelector<HTMLElement>('[data-testid^="plan-place-"]')!;
    expect(place.textContent).toBe('Pôr o prato aqui');
    await act(async () => { place.click(); });
    expect(placed).toEqual([place.dataset.testid!.replace('plan-place-', '')]);
    await open.close();
    const past = await show(panel(day({ localDay: '2026-12-20' }), false));
    expect(past.host.querySelector('[data-testid="plan-meal-lunch"]')).not.toBeNull();
    expect(past.host.querySelector('[data-testid^="plan-edit-"]')).toBeNull();
    expect(past.host.querySelector('[data-testid^="plan-place-"]')).toBeNull();
    expect(past.host.querySelector('a[href="/nutricao/avaliacao"]')).toBeNull();
    await past.close();
  });
});
