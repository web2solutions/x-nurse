import {
  afterEach, beforeAll, describe, expect, mock, spyOn, test,
} from 'bun:test';
import {
  act, createElement, useSyncExternalStore, type ReactNode,
} from 'react';
import ListSelection from './lib/list-selection';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { SiteLocaleProvider } from './components/site-locale-provider';
import { readQuery } from './lib/catalog-query';
import type { FoodOption } from './lib/food-list';
import type { PeptideRow } from './lib/peptide-list';

// 005/FR-029 (T-060): the opening of the peptide list, with the address as its only state.

const pushed: string[] = [];
const listeners = new Set<() => void>();
let address = '/pt/peptides';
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
  usePathname: () => '/pt/peptides',
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => address,
  ).split('?')[1] ?? ''),
}));

type Page = {
  what: string;
  how: string;
  effects: (string | { text: string; system: 'cardiovascular' | null })[];
  timeline: { label: string; text: string; span: { from: number; to: number; unit: 'semana' } | null }[];
  expectation: string;
};
const pages = new Map<string, Page | null | Error>();
const asked: string[] = [];
const pageOf = (
  summary: string,
  mechanism?: string,
  reading: Partial<Omit<Page, 'timeline'>> & {
    timeline?: { label: string; text: string; span?: { from: number; to: number; unit: 'semana' } | null }[];
  } = {},
): Page => ({
  what: summary,
  how: mechanism ?? '',
  effects: reading.effects ?? [],
  timeline: (reading.timeline ?? []).map((one) => ({ span: null, ...one })),
  expectation: reading.expectation ?? '',
});
const blankPage = pageOf('');
const fetched = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const slug = /\/(?:peptideos|peptides)\/texto\/([\w-]+)\.json$/u.exec(String(input))?.[1]
    ?? /\/peptides\/texto\/([\w-]+)\.json$/u.exec(String(input))?.[1];
  if (!slug) return fetched(input);
  asked.push(slug);
  const page = pages.has(slug) ? pages.get(slug) : blankPage;
  if (page instanceof Error) throw page;
  if (!page) return new Response(null, { status: 404 });
  return Response.json(page);
}) as typeof fetch;

const row = (at: number, change: Partial<PeptideRow> = {}): PeptideRow => ({
  id: `p-${at}`,
  name: `Peptídeo ${at}`,
  href: `/pt/peptides/p-${at}`,
  goal: { key: 'recuperacao', label: 'Recuperação e lesões', color: '#34d399' },
  route: 'Subcutânea',
  amount: '10 mg',
  life: { text: '30 min', share: 0.34 },
  halfLife: '30 min',
  grade: 'A',
  form: 'vial',
  formLabel: 'Frasco',
  status: 'Sem aprovação da FDA',
  statusNote: 'Sem aprovação da FDA',
  storage: 'Geladeira, 2–8 °C',
  about: 'Peptídeo de teste para recuperação.',
  sequence: 'Gly-His-Lys',
  facts: [['Meia-vida', '30 min'], ['Via', 'Subcutânea']],
  ...change,
});
const rows = Array.from({ length: 12 }, (_, at) => row(at + 1));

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
const button = (host: Element, text: string) => [...host.querySelectorAll('button')]
  .find((one) => (one.getAttribute('aria-label') ?? one.textContent ?? '').includes(text));

describe('the opening of the peptide list (005/FR-029)', () => {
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
    address = '/pt/peptides';
  });

  const board = async (
    list: PeptideRow[] = rows,
    searched: PeptideRow | null = null,
    params: Record<string, string> = {},
  ) => {
    const { PeptideBoard } = await import('./components/guides/peptide-board');
    const query = readQuery(params, '/pt/peptides');
    const current = new URL(address, 'http://site.test');
    Object.entries(params).forEach(([key, value]) => current.searchParams.set(key, value));
    window.location.href = current.href;
    const host = await mount(createElement(PeptideBoard, { rows: list, query, searched }));
    return {
      host,
      desktop: host.querySelector('[data-board="desktop"]')!,
      phone: host.querySelector('[data-board="phone"]')!,
    };
  };

  test('005/T-070 defers a stale collection reading until semantic address fields agree', async () => {
    await ['ordem=nome', 'ordem=meia-vida', 'objetivo=forca', 'faixa=longos'].reduce(async (chain, selection) => {
      await chain;
      address = `/pt/peptides?${selection}`;
      const { host } = await board();
      expect(asked, selection).toEqual([]);
      await open.pop()!();
      expect(host.isConnected).toBe(false);
    }, Promise.resolve());
  });

  test('AC-029.9 pages the list, focuses a peptide, asks its text once, and gives the list back', async () => {
    pages.set('p-1', pageOf('', '', {
      effects: [
        { text: 'Perda de gordura', system: null },
        { text: 'O coração trabalha com menos esforço.', system: 'cardiovascular' },
      ],
      timeline: [{
        label: '4 a 6 semanas',
        text: 'Os efeitos podem ser observados em 4 a 6 semanas.',
        span: { from: 4, to: 6, unit: 'semana' },
      }, {
        label: '',
        text: 'Poucos dias.',
        span: null,
      }],
    }));
    pages.set('p-2', pageOf('', '', {
      effects: ['Menos dor'],
      timeline: [{ label: 'Dias 1-5', text: 'redução de edema' }],
    }));
    pages.set('p-7', pageOf('Peptídeo de teste.', 'Liga ao receptor.', {
      effects: ['Reparo'],
    }));
    const { host, desktop, phone } = await board();
    expect(desktop.querySelectorAll('ol[aria-label="Peptídeos"] > li')).toHaveLength(10);
    expect(phone.querySelectorAll('ol[aria-label="Peptídeos"] > li')).toHaveLength(5);
    expect(desktop.querySelector('[data-packs]')?.getAttribute('data-packs')).toBe('10');
    expect(phone.querySelector('[data-packs]')?.getAttribute('data-packs')).toBe('5');
    expect(desktop.querySelector('[data-front]')?.getAttribute('data-front')).toBe('p-1');
    expect(desktop.querySelector('[data-palco]')).toBeNull();
    expect(desktop.querySelector('[aria-label*="em 3D"]')).not.toBeNull();
    expect(desktop.querySelector('[role="tab"][aria-selected="true"]')?.textContent)
      .toBe('Efeitos esperados');
    expect(desktop.querySelector('[data-view="efeitos"]')?.textContent)
      .toContain('Perda de gordura');
    expect(desktop.querySelector('[data-view="efeitos"]')?.textContent)
      .not.toContain('Menos inchaço');
    await press(button(desktop, 'Próximo efeito'));
    expect(desktop.querySelector('[data-view="efeitos"]')?.textContent)
      .toContain('O coração trabalha com menos esforço.');
    await act(async () => {
      desktop.querySelector('[aria-label="Efeitos publicados"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(desktop.querySelector('[data-view="efeitos"]')?.textContent)
      .toContain('Perda de gordura');
    await act(async () => {
      desktop.querySelector('[aria-label="Efeitos publicados"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(desktop.querySelector('[data-view="efeitos"]')?.textContent)
      .toContain('O coração trabalha com menos esforço.');
    await press(button(desktop.querySelector('[data-view="efeitos"]')!, 'Voltar a câmera'));
    expect(desktop.querySelector('[data-view="efeitos"]')?.textContent)
      .not.toContain('O coração trabalha com menos esforço.');
    await press(button(desktop, 'Efeito 1 de 2'));
    expect(desktop.querySelector('[data-view="efeitos"]')?.textContent)
      .toContain('Perda de gordura');
    expect(desktop.querySelector('[data-view="linha"]')).toBeNull();
    expect(desktop.querySelector('[data-stage="effects"]')).not.toBeNull();
    expect(desktop.querySelector('[data-stage="timeline"]')).toBeNull();
    expect(desktop.querySelector('[data-view="efeitos"] [aria-label="Câmera"]')).not.toBeNull();
    expect(phone.querySelector('[data-view="efeitos"]')).not.toBeNull();
    expect(phone.querySelector('[data-stage="effects"]')).not.toBeNull();
    expect(phone.querySelector('[data-stage="timeline"]')).toBeNull();
    expect(phone.querySelector('[data-view="efeitos"] [aria-label="Câmera"]')).not.toBeNull();
    expect(asked).toEqual(['p-1', 'p-1']);

    await press(button(desktop, 'Linha do tempo'));
    expect(desktop.querySelector('[data-stage="timeline"]')).not.toBeNull();
    expect(desktop.querySelector('[data-stage="effects"]')).toBeNull();
    const untimed = desktop.querySelector('[data-timeline-timing="untimed"]');
    expect(untimed).not.toBeNull();
    expect(untimed?.querySelector('[data-timeline-label] [data-timeline-untimed]')).not.toBeNull();
    expect(untimed?.querySelector('[data-timeline-axis]')).toBeNull();
    await press(untimed?.querySelector('[data-timeline-untimed]'));
    expect(untimed?.querySelector('[role="tooltip"]')?.textContent).toContain('Poucos dias.');
    expect(desktop.querySelector('[data-view="linha"]')?.textContent)
      .toContain('Os efeitos podem ser observados em 4 a 6 semanas.');
    expect(desktop.querySelector('[data-view="linha"]')?.textContent).toContain('4');
    expect(desktop.querySelector('[data-view="linha"]')?.textContent).toContain('6');
    await press(button(desktop, 'Texto de 4 a 6 semanas'));
    expect(desktop.querySelector('[data-view="linha"] [role="tooltip"]')?.textContent)
      .toContain('Os efeitos podem ser observados em 4 a 6 semanas.');
    await press(desktop.querySelector('[data-view="linha"] [aria-label="4 a 6 semanas"]'));
    expect(desktop.querySelector('[data-view="linha"] [role="tooltip"]')).not.toBeNull();
    expect(desktop.querySelector('[data-view="linha"] [aria-label="Câmera"]')).not.toBeNull();
    await press(button(phone, 'Linha do tempo'));
    const phoneLine = phone.querySelector('[data-view="linha"]');
    const phoneStage = phoneLine?.querySelector('[data-stage="timeline"]');
    const phoneSpans = phoneStage?.querySelector('[aria-label="Prazos publicados"]');
    expect(phoneSpans?.textContent).toContain('Os efeitos podem ser observados em 4 a 6 semanas.');
    await press(button(phone, 'Texto de 4 a 6 semanas'));
    expect(phone.querySelector('[data-view="linha"] [role="tooltip"]')?.textContent)
      .toContain('Os efeitos podem ser observados em 4 a 6 semanas.');
    expect(phoneStage?.querySelector('[aria-label="Câmera"]')).not.toBeNull();

    await press(button(desktop.querySelector('ol[aria-label="Peptídeos"]')!, 'Peptídeo 2'));
    expect(address).toBe('/pt/peptides?frente=p-2');
    expect(desktop.querySelector('[data-front]')?.getAttribute('data-front')).toBe('p-2');
    expect(host.querySelector('[data-focused]')?.getAttribute('data-focused')).toBe('false');
    expect(desktop.querySelectorAll('ol[aria-label="Peptídeos"] > li')).toHaveLength(10);
    expect(desktop.querySelector('[role="tab"][aria-selected="true"]')?.textContent)
      .toBe('Linha do tempo');
    expect(desktop.querySelector('[data-view="linha"]')?.textContent).toContain('Dias 1-5');
    await press(button(desktop, 'Efeitos esperados'));
    expect(desktop.querySelector('[data-view="efeitos"]')?.textContent).toContain('Menos dor');
    await press(button(desktop, 'Abrir'));
    expect(address).toBe('/pt/peptides?item=p-2');
    expect(desktop.querySelector('[data-packs]')?.getAttribute('data-packs')).toBe('1');
    await press(button(desktop, 'Voltar à lista'));
    expect(address).toBe('/pt/peptides?frente=p-2');
    expect(desktop.querySelector('[data-packs]')?.getAttribute('data-packs')).toBe('10');

    await press(button(desktop, 'Próximos peptídeos'));
    expect(address).toBe('/pt/peptides?inicio=11');
    expect(desktop.querySelectorAll('ol[aria-label="Peptídeos"] > li')).toHaveLength(2);
    expect(desktop.querySelector('[data-packs]')?.getAttribute('data-packs')).toBe('2');
    expect(desktop.querySelector('[data-front]')?.getAttribute('data-front')).toBe('p-11');
    await press(button(desktop, 'Peptídeos anteriores'));
    expect(address).toBe('/pt/peptides');

    await press(button(desktop.querySelector('ol[aria-label="Peptídeos"]')!, 'Peptídeo 7'));
    expect(address).toBe('/pt/peptides?frente=p-7');
    await press(button(desktop, 'Abrir'));
    expect(address).toBe('/pt/peptides?item=p-7');
    expect(host.querySelector('[data-focused]')?.getAttribute('data-focused')).toBe('true');
    expect(desktop.querySelector('ol')).toBeNull();
    expect(desktop.textContent).toContain('Peptídeo de teste.');
    expect(desktop.textContent).toContain('Liga ao receptor.');
    expect(desktop.querySelector('a[href="/pt/peptides/p-7"]')?.textContent).toContain('Abrir ficha completa');

    await press(button(phone, 'Voltar à lista'));
    expect(address).toBe('/pt/peptides?frente=p-7&inicio=6');
    expect(phone.querySelector('ol [aria-current="true"]')?.textContent).toContain('Peptídeo 7');
  });

  test('AC-029.9 a shorter result keeps only its peptides on the stage', async () => {
    const { desktop } = await board(rows.slice(0, 3));
    expect(desktop.querySelector('[data-packs]')?.getAttribute('data-packs')).toBe('3');
    expect(desktop.querySelector('[data-front]')?.getAttribute('data-front')).toBe('p-1');
    expect(desktop.querySelectorAll('ol[aria-label="Peptídeos"] > li')).toHaveLength(3);
    expect(desktop.textContent).not.toContain('Peptídeo 4');
  });

  test('AC-029.9 says that the text did not load, and tries it again', async () => {
    pages.set('p-2', new Error('down'));
    const { desktop } = await board();
    await press(button(desktop.querySelector('ol[aria-label="Peptídeos"]')!, 'Peptídeo 2'));
    expect(desktop.querySelector('[role="alert"]')?.textContent).toContain('Não foi possível carregar');
    pages.set('p-2', null);
    await press(button(desktop, 'Tentar de novo'));
    expect(desktop.querySelector('[role="alert"]')).not.toBeNull();
    pages.set('p-2', pageOf('', '', { effects: ['Menos dor'] }));
    await press(button(desktop, 'Tentar de novo'));
    expect(desktop.querySelector('[role="alert"]')).toBeNull();
    expect(desktop.textContent).toContain('Menos dor');
    // A summary that only names the card is not an answer to "what is it".
    pages.set('p-2', pageOf('BPC é uma ficha de referência (peptídeo).'));
    await press(button(desktop, 'Abrir'));
    expect(desktop.textContent).not.toContain('O que é');
    expect(desktop.textContent).not.toContain('Como age');
  });

  test('AC-029.9 changes the peptide from the row, also when the filters leave it out', async () => {
    address = '/pt/peptides?item=fora';
    const { desktop } = await board(rows, row(99, { id: 'fora', name: 'De fora' }));
    expect(desktop.textContent).toContain('De fora');
    await press(button(desktop.querySelector('[aria-label="Peptídeos da lista"]')!, 'Peptídeo 1'));
    expect(address).toBe('/pt/peptides?item=p-1');
  });

  test('AC-029.10 says what is not published, and draws no bar for it', async () => {
    const { desktop, host } = await board([
      row(1, { life: null, sequence: null, facts: [] }),
      row(2, { life: { text: '15,2 min (ratos)', share: null } }),
    ], null, { categoria: 'recuperacao' });
    const [first, second] = [...desktop.querySelectorAll('ol > li')];
    expect(first!.textContent).not.toContain('não publicada');
    expect(second!.textContent).toContain('15,2 min (ratos)');
    expect(desktop.querySelectorAll('ol [style*="width"]')).toHaveLength(0);
    expect(second!.textContent).toContain('Recuperação e lesões · Frasco · Subcutânea · 10 mg · Sem aprovação da FDA');
    expect(desktop.textContent).toContain('Sem aprovação da FDA');
    expect(desktop.textContent).toContain('Geladeira, 2–8 °C');
    expect(desktop.textContent).toContain('Frasco');
    expect(desktop.textContent).toContain('Subcutânea');
    expect(desktop.textContent).not.toContain('Peptídeo de teste para recuperação.');
    expect(desktop.textContent).toContain('Efeitos esperados não publicados.');
    expect(desktop.textContent).toContain('Linha do tempo não publicada.');
    pages.set('p-8', pageOf('', '', { expectation: 'Os efeitos aparecem em poucos dias.' }));
    const again = await board([row(8)]);
    expect(again.desktop.textContent).toContain('Efeitos esperados não publicados.');
    await press(button(again.desktop, 'Linha do tempo'));
    expect(again.desktop.querySelector('[data-view="linha"]')?.textContent)
      .toContain('Os efeitos aparecem em poucos dias.');
    expect(desktop.querySelector('[aria-label*="em 3D"]')).not.toBeNull();
    expect(host.querySelector('[aria-label*="aminoácidos"]')).toBeNull();
    await press(button(desktop, 'Abrir'));
    expect(desktop.querySelector('[data-testid="item-panel"]')?.textContent)
      .not.toContain('Meia-vida');
  });

  test('an empty result has no board', async () => {
    const { PeptideBoard } = await import('./components/guides/peptide-board');
    const host = await mount(createElement(PeptideBoard, {
      rows: [], query: readQuery({}, '/pt/peptides'), searched: null,
    }));
    expect(host.children).toHaveLength(0);
  });

  test('AC-029.7, AC-029.8 the controls search, choose, and keep the other filters', async () => {
    const { PeptideControls } = await import('./components/guides/peptide-controls');
    const option = (value: string, label: string): FoodOption => ({
      value, label, count: value ? 1 : null, href: `/pt/peptides?via=${value}`, chosen: !value,
    });
    const host = await mount(createElement(PeptideControls, {
      query: readQuery({ evidencia: 'A' }, '/pt/peptides'),
      peptides: [{
        id: 'p-1', name: 'Peptídeo 1', group: 'Pele e estética', keywords: '', detail: '',
      }],
      goals: [option('', 'Todos'), option('pele', 'Pele e estética'), option('musculo', 'Músculo')],
      routes: [option('', 'Todas'), option('Oral', 'Oral'), option('Nasal', 'Nasal')],
      statuses: [option('', 'Todas')],
    }));
    // A choice with one way out is no choice.
    expect([...host.querySelectorAll('[role="combobox"]')].map((one) => (
      one.getAttribute('aria-label') ?? one.textContent
    )).join()).not.toContain('Situação');
    const purpose = host.querySelector('[aria-label="Objetivo"] a[href="/pt/peptides?via=pele"]');
    expect(purpose?.textContent).toContain('Pele e estética');
    expect(purpose?.textContent).toContain('1');
    expect(host.querySelectorAll('[data-controls] input[type="hidden"][name="evidencia"]'))
      .toHaveLength(4);
    const field = host.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'pep');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const key = (name: string) => act(async () => {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
    });
    await key('ArrowDown');
    await key('Enter');
    expect(pushed).toEqual(['/pt/peptides?evidencia=A&item=p-1']);
  });

  test('005/AC-029.9 leaving focus for an empty result never reads an unmounted root', async () => {
    const { PeptideBoard } = await import('./components/guides/peptide-board');
    function ChangingResult() {
      const current = useSyncExternalStore(
        (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
        () => address,
      );
      return createElement(PeptideBoard, {
        rows: current.includes('q=missing') ? [] : rows,
        query: readQuery({}, '/peptideos'),
        searched: null,
      });
    }
    move('/pt/peptides?item=p-1');
    const host = await mount(createElement(ChangingResult));
    expect(host.querySelector('[data-focused="true"]')).not.toBeNull();
    await act(async () => move('/pt/peptides?q=missing'));
    expect(host.querySelector('[data-testid="peptide-board"]')).toBeNull();
  });
  test('005/T-063 paging binds the published reading to the front of the new page', async () => {
    pages.set('p-2', pageOf('', '', { effects: ['Earlier peptide effect'] }));
    pages.set('p-11', pageOf('', '', { effects: ['New page peptide effect'] }));
    const { desktop, phone } = await board();
    await press(button(desktop.querySelector('ol[aria-label="Peptídeos"]')!, 'Peptídeo 2'));
    await press(button(desktop, 'Próximos peptídeos'));
    expect(desktop.querySelector('[data-front]')?.getAttribute('data-front')).toBe('p-11');
    expect(phone.querySelector('[data-front]')?.getAttribute('data-front')).toBe('p-11');
    expect(desktop.querySelector('[data-view="efeitos"]')?.textContent?.includes('New page peptide effect')).toBe(true);
    expect(phone.querySelector('[data-view="efeitos"]')?.textContent?.includes('New page peptide effect')).toBe(true);
    expect(asked.includes('p-11')).toBe(true);
  });

  test('005/T-063 only the active viewport front starts a reading through resize and history', async () => {
    const original = window.matchMedia;
    const media = Object.assign(new window.EventTarget(), {
      matches: false,
      media: '(min-width: 48rem)',
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
    });
    window.matchMedia = (query) => (
      query === media.media ? media as MediaQueryList : original.call(window, query)
    );
    try {
      pages.set('p-1', pageOf('', '', { effects: ['Phone page effect'] }));
      pages.set('p-7', pageOf('', '', { effects: ['Wide page effect'] }));
      address = '/pt/peptides?inicio=1&frente=p-7';
      const { desktop, phone } = await board();
      expect(phone.querySelector('[data-front]')?.getAttribute('data-front')).toBe('p-1');
      expect(phone.querySelector('[data-view="efeitos"]')?.textContent?.includes('Phone page effect')).toBe(true);
      expect(asked.includes('p-7')).toBe(false);
      await act(async () => { media.matches = true; media.dispatchEvent(new Event('change')); });
      expect(desktop.querySelector('[data-front]')?.getAttribute('data-front')).toBe('p-7');
      expect(desktop.querySelector('[data-view="efeitos"]')?.textContent?.includes('Wide page effect')).toBe(true);
      expect(new Set(asked)).toEqual(new Set(['p-1', 'p-7']));
      await act(async () => move('/pt/peptides'));
      expect(desktop.querySelector('[data-front]')?.getAttribute('data-front')).toBe('p-1');
      expect(desktop.querySelector('[data-view="efeitos"]')?.textContent?.includes('Phone page effect')).toBe(true);
    } finally {
      window.matchMedia = original;
    }
  });

  test('005/T-063 repeated effect sentences keep every pager occurrence across readings', async () => {
    const errors = spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      pages.set('p-1', pageOf('', '', { effects: ['Repeated sentence', 'Repeated sentence', 'Third sentence'] }));
      pages.set('p-2', pageOf('', '', { effects: ['Repeated sentence', 'Repeated sentence'] }));
      const { desktop } = await board();
      const controls = () => [...desktop.querySelectorAll('button[aria-label]')]
        .filter((one) => /^Efeito [0-9]+ de [0-9]+$/u.test(one.getAttribute('aria-label') ?? ''));
      expect(controls()).toHaveLength(3);
      await press(controls()[1]);
      expect(controls()[1]?.getAttribute('aria-current')).toBe('true');
      await press(button(desktop.querySelector('ol[aria-label="Peptídeos"]')!, 'Peptídeo 2'));
      expect(controls()).toHaveLength(2);
      await press(controls()[1]);
      expect(controls()[1]?.getAttribute('aria-current')).toBe('true');
      expect(errors.mock.calls.some((values) => values.map(String).join(' ').includes('same key'))).toBe(false);
    } finally {
      errors.mockRestore();
    }
  });
});
