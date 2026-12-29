import {
  afterEach, beforeAll, describe, expect, mock, test,
} from 'bun:test';
import {
  act, createElement, useSyncExternalStore, type ReactNode,
} from 'react';
import type { FoodPage } from '@x-nurse/contracts';
import ListSelection from './lib/list-selection';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { SiteLocaleProvider } from './components/site-locale-provider';
import type { FoodOption, FoodQuery } from './lib/food-list';
import type { PlateFood } from './lib/food-scenes';

// 023/FR-002 (T-030): the opening of the food list, with the address as its only state.

const pushed: string[] = [];
const listeners = new Set<() => void>();
let address = '/pt/foods';
const move = (href: string) => {
  address = href;
  if (typeof window !== 'undefined') window.location.href = new URL(href, 'http://site.test').href;
  listeners.forEach((listener) => listener());
};

mock.module('./lib/address', () => ({
  useAddress: () => ListSelection.query(useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => address,
  ).split('?')[1] ?? ''),
  openPage: (href: string) => { pushed.push(href); window.history.pushState(null, '', href); },
  selects: () => false,
}));

mock.module('./lib/native-list-selection', () => ({
  applyNativeSelection: async () => { throw new Error('Native form submission is a browser proof'); },
}));

mock.module('next/navigation', () => ({
  useRouter: () => ({ push: (href: string) => { pushed.push(href); } }),
  usePathname: () => '/pt/foods',
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => address,
  ).split('?')[1] ?? ''),
}));

const pages = new Map<string, FoodPage | null | Error>();
const asked: string[] = [];
mock.module('./lib/browser-api', () => ({
  BROWSER_API_URL: 'http://127.0.0.1:1',
  browserApi: {
    publicFoodPage: async (id: string) => {
      asked.push(id);
      const page = pages.get(id) ?? null;
      if (page instanceof Error) throw page;
      return page;
    },
    session: async () => null,
  },
}));

const query: FoodQuery = {
  q: '', categoria: 'Carnes', dieta: '', glicemia: '', ordem: 'proteina', vista: 'grade',
};
const foods: PlateFood[] = Array.from({ length: 12 }, (_, index) => ({
  id: `food-${index + 1}`,
  name: `Corte ${index + 1}`,
  category: 'Carnes',
  href: `/pt/foods/food-${index + 1}`,
  macros: {
    calories: 100, protein: 24 - index, carbohydrate: 1, fat: 3,
  },
}) as PlateFood);
const pageOf = (vitaminC: number) => ({
  fields: [{ field: 'vitaminC', conflict: false, values: [{ kind: 'working', value: vitaminC }] }],
}) as unknown as FoodPage;

const open: (() => Promise<void>)[] = [];

async function mount(view: ReactNode): Promise<HTMLElement> {
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(createElement(SiteLocaleProvider, { locale: 'pt', children: view }));
  });
  open.push(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
  });
  return host;
}

const press = (node: Element | null | undefined) => act(async () => {
  node!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
});
const key = (node: Element, name: string, more: KeyboardEventInit = {}) => act(async () => {
  node.dispatchEvent(new KeyboardEvent('keydown', {
    key: name, bubbles: true, cancelable: true, ...more,
  }));
});
const type = (field: HTMLInputElement, text: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
  field.dispatchEvent(new Event('input', { bubbles: true }));
});
const button = (host: Element, text: string) => [...host.querySelectorAll('button')]
  .find((one) => (one.getAttribute('aria-label') ?? one.textContent ?? '').includes(text));

describe('the opening of the food list (023/FR-002)', () => {
  beforeAll(() => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.history.pushState = (_state: unknown, _title: string, href?: string | URL | null) => {
      move(String(href));
    };
  });

  afterEach(async () => {
    await open.splice(0).reduce(async (chain, close) => {
      await chain;
      await close();
    }, Promise.resolve());
    pushed.length = 0;
    asked.length = 0;
    pages.clear();
    address = '/pt/foods';
  });

  const board = async (searched: PlateFood | null = null, current?: string, prefetched = true) => {
    const selected = new URL(address, 'http://site.test');
    if (!selected.searchParams.has('categoria')) selected.searchParams.set('categoria', query.categoria);
    window.location.href = current ?? selected.href;
    const { FoodBoard } = await import('./components/guides/food-board');
    const { foodMeasure } = await import('./lib/food-reading');
    return mount(createElement(FoodBoard, {
      foods,
      measure: foodMeasure('proteina'),
      color: '#7ddc5a',
      cut: 'cut',
      query,
      searched,
      micronutrients: prefetched ? { 'food-1': { vitaminC: 45 } } : {},
    }));
  };

  test('005/T-071 a stale food collection does not start an amounts read', async () => {
    await [
      'q=another-collection',
      'categoria=Carnes&alimento=food-2',
      'categoria=Carnes&inicio=11',
    ].reduce(async (chain, search) => {
      await chain;
      await board(null, `http://site.test/pt/foods?${search}`, false);
      expect(asked, search).toEqual([]);
      await open.pop()!();
    }, Promise.resolve());
  });

  test('AC-002.5, AC-002.7 pages the list, focuses a food, and gives the list back', async () => {
    pages.set('food-3', pageOf(9));
    const host = await board();
    const desktop = host.querySelector('[data-board="desktop"]')!;
    const phone = host.querySelector('[data-board="phone"]')!;
    expect(desktop.querySelectorAll('ol[aria-label="Alimentos"] > li')).toHaveLength(10);
    expect(phone.querySelectorAll('ol[aria-label="Alimentos"] > li')).toHaveLength(5);

    await press(button(desktop, 'Próximos alimentos'));
    expect(address).toBe('/pt/foods?categoria=Carnes&inicio=11');
    expect(desktop.querySelectorAll('ol[aria-label="Alimentos"] > li')).toHaveLength(2);
    await press(button(desktop, 'Alimentos anteriores'));
    expect(address).toBe('/pt/foods?categoria=Carnes');

    await press(button(desktop, 'Corte 3'));
    expect(address).toBe('/pt/foods?categoria=Carnes&alimento=food-3');
    expect(host.querySelector('[data-focused]')?.getAttribute('data-focused')).toBe('true');
    expect(desktop.querySelectorAll('[data-need]')).toHaveLength(23);
    expect(desktop.querySelector('[data-need="vitaminC"]')?.textContent).toContain('9 / 90 mg');
    expect(desktop.querySelector('a[href="/pt/foods/food-3"]')?.textContent).toContain('Abrir ficha completa');

    await press(button(desktop, 'Voltar à lista'));
    expect(address).toBe('/pt/foods?categoria=Carnes');
    expect(desktop.querySelector('ol [aria-current="true"]')?.textContent).toContain('Corte 3');
    await press(button(desktop, 'Ver 12 vitaminas'));
    await press(button(phone, 'Voltar à lista'));
    await press(button(phone, 'Ver 12 vitaminas'));
    expect(address).toContain('alimento=food-3');
    expect(asked).toEqual(['food-3']);
  });

  test('AC-002.8 says that a read failed, and tries it again', async () => {
    const host = await board();
    const desktop = host.querySelector('[data-board="desktop"]')!;
    await press(button(desktop, 'Corte 2'));
    expect(desktop.querySelector('[role="status"]')?.textContent).toContain('Não foi possível carregar');
    pages.set('food-2', new Error('down'));
    await press(button(desktop, 'Tentar de novo'));
    expect(desktop.querySelector('[role="status"]')?.textContent).toContain('Não foi possível carregar');
    pages.set('food-2', pageOf(90));
    await press(button(desktop, 'Tentar de novo'));
    expect(desktop.querySelector('[data-need="vitaminC"]')?.textContent).toContain('100%');
  });

  test('AC-002.6 changes the food in focus from the row, also when the filters leave it out', async () => {
    address = '/pt/foods?categoria=Carnes&alimento=other';
    const host = await board({ ...foods[0]!, id: 'other', name: 'Alface' });
    const desktop = host.querySelector('[data-board="desktop"]')!;
    expect(desktop.textContent).toContain('Alface');
    await press(button(desktop.querySelector('[aria-label="Alimentos da lista"]')!, 'Corte 1'));
    expect(address).toContain('alimento=food-1');
  });

  test('AC-002.6 fills the row with the names that fit, and pages the others', async () => {
    const { NameStrip } = await import('./components/guides/name-strip');
    const observers: (() => void)[] = [];
    const before = globalThis.ResizeObserver;
    globalThis.ResizeObserver = function observer(measure: () => void) {
      observers.push(measure);
      return { observe: () => undefined, disconnect: () => undefined };
    } as unknown as typeof ResizeObserver;
    const sizes: Record<string, (this: HTMLElement) => number> = {
      clientWidth: () => 300,
      clientHeight: () => 44,
      // Three names share the row, and the others wrap under it.
      offsetTop() {
        return this.tagName === 'LI' && [...this.parentElement!.children].indexOf(this) > 2 ? 50 : 0;
      },
    };
    const own = Object.keys(sizes).map((name) => (
      [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)] as const
    ));
    Object.entries(sizes).forEach(([name, get]) => {
      Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get });
    });
    try {
      const chosen: string[] = [];
      const host = await mount(createElement(NameStrip, {
        items: foods, nouns: 'Alimentos', chosen: 'food-1', onChoose: (id: string) => { chosen.push(id); },
      }));
      const row = () => host.querySelector('[data-name-strip]')!.getAttribute('data-name-strip');
      expect(row()).toBe('1-3');
      expect(button(host, 'Alimentos anteriores')?.disabled).toBe(true);
      await press(button(host, 'Próximos alimentos'));
      expect(row()).toBe('4-6');
      await press(button(host, 'Alimentos anteriores'));
      expect(row()).toBe('1-3');
      await press(button(host, 'Corte 2'));
      expect(chosen).toEqual(['food-2']);
      await act(async () => observers.at(-1)!());
      const last = await mount(createElement(NameStrip, {
        items: foods, nouns: 'Alimentos', chosen: 'food-12', onChoose: () => undefined,
      }));
      // The end of the list goes back until the row is full.
      expect(last.querySelector('[data-name-strip]')!.getAttribute('data-name-strip')).toBe('10-12');
    } finally {
      globalThis.ResizeObserver = before;
      own.forEach(([name, descriptor]) => {
        if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor);
        else Reflect.deleteProperty(HTMLElement.prototype, name);
      });
    }
  });

  test('AC-002.2 suggests foods, puts one in focus, and searches the typed text', async () => {
    const { FoodSearch } = await import('./components/guides/food-search');
    const suggestions = [
      { id: 'a', name: 'Pão de queijo', group: 'Grãos' },
      { id: 'b', name: 'Queijo minas', group: 'Laticínios' },
      { id: 'c', name: 'Miniqueijo', group: 'Laticínios' },
    ];
    const host = await mount(createElement(FoodSearch, { query, foods: suggestions }));
    const field = host.querySelector<HTMLInputElement>('input[name="q"]')!;
    const names = () => [...host.querySelectorAll('[role="option"]')].map((one) => one.textContent);
    await type(field, 'queijo');
    expect(names()).toEqual(['Queijo minasLaticínios', 'Pão de queijoGrãos', 'MiniqueijoLaticínios']);
    await key(field, 'ArrowUp');
    expect(host.querySelector('[aria-selected="true"]')?.textContent).toContain('Miniqueijo');
    await key(field, 'ArrowDown');
    expect(host.querySelector('[aria-selected="true"]')?.textContent).toContain('Queijo minas');
    const send = () => act(async () => {
      host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await send();
    expect(pushed).toEqual(['/pt/foods?categoria=Carnes&alimento=b']);
    await type(field, ' pão ');
    await send();
    expect(pushed.at(-1)).toBe('/pt/foods?q=p%C3%A3o&categoria=Carnes');
    await type(field, 'nada disso');
    expect(names()).toEqual(['Nenhum alimento com esse nome.']);
    await key(field, 'Escape');
    expect(names()).toEqual([]);
    await type(field, 'miniq');
    await press(host.querySelector('[role="option"]'));
    expect(pushed.at(-1)).toBe('/pt/foods?categoria=Carnes&alimento=c');
  });

  test('AC-002.1 a choice opens, moves over what is free, and leads to the counted address', async () => {
    const { ListChoice } = await import('./components/guides/list-choice');
    const option = (value: string, count: number | null, chosen = false): FoodOption => ({
      value, label: value || 'Todos', count, href: `/pt/foods?categoria=${value}`, chosen,
    });
    const host = await mount(createElement(ListChoice, {
      name: 'categoria',
      label: 'Grupo',
      options: [option('', null, true), option('Bebidas', 3), option('Doces', 0), option('Frutas', 2)],
    }));
    const field = host.querySelector('[role="combobox"]')!;
    const expanded = () => field.getAttribute('aria-expanded');
    const active = () => host.querySelector(`#${CSS.escape(field.getAttribute('aria-activedescendant') ?? 'none')}`)?.textContent;
    await key(field, 'ArrowDown');
    expect([expanded(), active()]).toEqual(['true', 'Todos']);
    await key(field, 'ArrowDown');
    await key(field, 'ArrowDown');
    // Doces has no food, so the arrows pass over it and a press does nothing.
    expect(active()).toBe('Frutas2');
    await press(host.querySelectorAll('[role="option"]')[2]);
    expect([expanded(), pushed.length]).toEqual(['true', 0]);
    await key(field, 'ArrowUp');
    expect(active()).toBe('Bebidas3');
    await key(field, 'End');
    expect(active()).toBe('Frutas2');
    await key(field, 'Home');
    expect(active()).toBe('Todos');
    await key(field, 'f', { ctrlKey: true });
    expect(active()).toBe('Todos');
    await key(field, 'f');
    expect(active()).toBe('Frutas2');
    await key(field, 'Escape');
    expect(expanded()).toBe('false');
    await key(field, 'b');
    await key(field, 'Enter');
    expect(pushed).toEqual(['/pt/foods?categoria=Bebidas']);
    await press(field);
    await press(host.querySelectorAll('[role="option"]')[0]);
    expect(pushed).toHaveLength(1);
    await press(field);
    await act(async () => {
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(expanded()).toBe('false');
    await press(field);
    await key(field, 'Tab');
    expect(expanded()).toBe('false');
  });

  test('AC-002.10 the panel of the diets opens under its button, inside the screen', async () => {
    const { DietInfo } = await import('./components/guides/diet-info');
    const host = await mount(createElement(DietInfo, {
      label: 'O que é cada dieta', notes: [{ slug: 'vegana', name: 'Vegana', summary: 'Só plantas.' }],
    }));
    const panel = host.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(panel.textContent).toBe('VeganaSó plantas.');
    await act(async () => {
      panel.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'open' }));
    });
    expect([panel.style.left, panel.style.top]).toEqual(['8px', '248px']);
  });

  test('023/FR-002 leaving focus for an empty result never reads an unmounted root', async () => {
    const { FoodBoard } = await import('./components/guides/food-board');
    const { foodMeasure } = await import('./lib/food-reading');
    function ChangingResult() {
      const current = useSyncExternalStore(
        (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
        () => address,
      );
      return createElement(FoodBoard, {
        foods: current.includes('q=missing') ? [] : foods,
        measure: foodMeasure('proteina'),
        color: '#7ddc5a',
        cut: current,
        query,
        searched: null,
        micronutrients: {},
      });
    }
    move('/pt/foods?alimento=food-1');
    const host = await mount(createElement(ChangingResult));
    expect(host.querySelector('[data-focused="true"]')).not.toBeNull();
    await act(async () => move('/pt/foods?q=missing'));
    expect(host.querySelector('[data-testid="food-board"]')).toBeNull();
  });
  test('023/T-033 food suggestion focus retains expansion from the current address', async () => {
    const { FoodSearch } = await import('./components/guides/food-search');
    move('/pt/foods?categoria=Carnes&mostrar=72&inicio=11');
    const host = await mount(createElement(FoodSearch, {
      query, foods: [{ id: 'food-12', name: 'Frango publicado', group: 'Carnes' }],
    }));
    const field = host.querySelector<HTMLInputElement>('input[name="q"]')!;
    await type(field, 'frango');
    await press(host.querySelector('[role="option"]'));
    const href = new URL(pushed.at(-1)!, 'http://site.test');
    expect(href.searchParams.get('mostrar')).toBe('72');
    expect(href.searchParams.get('categoria')).toBe('Carnes');
    expect(href.searchParams.get('alimento')).toBe('food-12');
    expect(href.searchParams.has('inicio')).toBe(false);
  });

  test('005/T-063 spaced completion never appends a trimmed suffix to raw text', async () => {
    const { FoodSearch } = await import('./components/guides/food-search');
    const host = await mount(createElement(FoodSearch, {
      query, foods: [{ id: 'food-1', name: 'Frango publicado', group: 'Carnes' }],
    }));
    const field = host.querySelector<HTMLInputElement>('input[name="q"]')!;
    await [' fran', 'fran ', '  fran  '].reduce(async (chain, text) => {
      await chain;
      await type(field, text);
      field.setSelectionRange(text.length, text.length);
      expect(host.querySelector('span.invisible.whitespace-pre') === null).toBe(true);
      await key(field, 'ArrowRight');
      expect(field.value).toBe(text);
      expect(host.querySelector('[role="option"]')?.textContent?.includes('Frango publicado')).toBe(true);
    }, Promise.resolve());
    await type(field, 'Fran');
    field.setSelectionRange(4, 4);
    await key(field, 'ArrowRight');
    expect(field.value).toBe('Frango publicado');
  });
});
