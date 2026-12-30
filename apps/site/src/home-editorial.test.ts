import { describe, expect, test } from 'bun:test';
import { createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { UiLocaleProvider } from '@x-nurse/ui';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { HomeBody } from './components/home-body';
import { HomeOpening } from './components/home-opening';
import { HomePlate, type HomeFood } from './components/home-plate';
import { SiteLocaleProvider } from './components/site-locale-provider';
import { TrainingLinks } from './components/training-links';
import type { HomeDomain } from './lib/home-domains';

// 005/FR-050, FR-053 (XNU-555): the parts of the home page that answer a visitor.

async function mount(view: ReactNode) {
  FrontEndCoverage.ensureDom();
  const { act } = await import('react');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(createElement(
      SiteLocaleProvider,
      { locale: 'pt', children: createElement(UiLocaleProvider, { locale: 'pt', children: view }) },
    ));
  });
  return {
    host,
    click: (button: Element | null | undefined) => act(async () => {
      (button as HTMLButtonElement).click();
    }),
    close: async () => {
      await act(async () => { root.unmount(); });
      host.remove();
    },
  };
}

const domain = (kind: HomeDomain['kind'], count: number): HomeDomain => ({
  kind, href: `/${kind}`, label: kind, count, unit: 'fichas',
});

const food = (id: string, calories: number): HomeFood => ({
  id,
  name: id,
  source: 'Arroz Branco',
  category: 'Grãos',
  href: `/pt/foods/${id}`,
  macros: {
    calories, protein: 1, carbohydrate: 2, fat: 3,
  },
});

const word = (host: HTMLElement, name: string) => [...host.querySelectorAll('h1 button')]
  .find((button) => button.textContent === name);

describe('the opening of the home page (005/FR-050)', () => {
  const spec = { plate: {}, vial: ['X-Coach', '', 'X-Coach'] as const };
  const opening = (domains: HomeDomain[]) => createElement(HomeOpening, {
    spec,
    domains,
    labels: [
      {
        act: 'eat', anchor: 'main', name: 'Salmão', fact: '20 g', href: '/pt/foods/1',
      },
      {
        act: 'train', anchor: 'bar', name: 'Supino', fact: 'Peito', href: '/pt/exercises/1',
      },
    ],
    children: null,
  });

  test('AC-050.2 a verb chooses the scene, its labels, and its shelf', async () => {
    const page = await mount(opening([domain('food', 3), domain('peptide', 2), domain('exercise', 1)]));
    const { host } = page;
    const shown = () => [...host.querySelectorAll<HTMLElement>('[data-bench-label]')]
      .filter((label) => !label.hidden).map((label) => label.dataset.benchLabel);
    expect(host.querySelector('h1')?.textContent).toBe('O que você come, toma e treina. Um só coach.');
    expect(shown()).toEqual(['main']);
    // The first picture of the default page does not wait for the layout.
    const eager = [...host.querySelectorAll<HTMLImageElement>('img[loading="eager"]')];
    expect(eager.map((image) => image.src)).toEqual([expect.stringContaining('bench-eat-dark')]);
    await page.click(word(host, 'treina'));
    expect(host.querySelector('[data-bench]')?.getAttribute('data-bench')).toBe('train');
    expect(word(host, 'treina')?.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('[data-shelf="train"]')?.getAttribute('data-chosen')).toBe('true');
    expect(shown()).toEqual(['bar']);
    await page.close();
  });

  test('a verb without a published catalog is only a word', async () => {
    const page = await mount(opening([domain('food', 3)]));
    expect(page.host.querySelectorAll('h1 button')).toHaveLength(1);
    expect(page.host.querySelector('h1')?.textContent).toContain('toma e treina');
    expect(page.host.querySelectorAll('[data-shelf]')).toHaveLength(1);
    await page.close();
  });
});

describe('the plate of the home page (005/AC-053.2)', () => {
  test('adds up what is served, and stops when the dish is full', async () => {
    const foods = Array.from({ length: 9 }, (_, index) => food(`f${index}`, 100));
    const page = await mount(createElement(HomePlate, { foods, total: 447, href: '/pt/foods' }));
    const { host } = page;
    const calories = () => host.querySelector('[data-testid="home-plate-totals"] dd')?.textContent;
    const buttons = () => [...host.querySelectorAll('button[aria-pressed]')];
    expect(calories()).toBe('400');
    await page.click(buttons()[0]);
    expect(calories()).toBe('300');
    await [0, 4, 5, 6, 7, 8].reduce(async (before, index) => {
      await before;
      await page.click(buttons()[index]);
    }, Promise.resolve());
    expect(calories()).toBe('700');
    expect(host.textContent).toContain('447 alimentos');
    await page.close();
  });
});

describe('the body of the home page (005/AC-053.3)', () => {
  test('shows the exercises of the chosen muscle, and nothing without one', async () => {
    const group = (muscle: 'chest' | 'back', name: string) => ({
      muscle, total: 1, exercises: [{ name, href: `/pt/exercises/${name}`, equipment: 'Barra' }],
    });
    const page = await mount(createElement(HomeBody, {
      groups: [group('chest', 'Supino'), group('back', 'Remada')], color: '#fb923c', list: '/pt/exercises',
    }));
    const { host } = page;
    const list = () => host.querySelector('[data-testid="home-body-exercises"]')?.textContent;
    expect(list()).toContain('Supino');
    await page.click(host.querySelectorAll('[aria-label="Grupo muscular"] button')[1]);
    expect(list()).toContain('Remada');
    expect(list()).not.toContain('Supino');
    expect(host.querySelector('a[href^="/pt/exercises#"]')?.textContent).toContain('1 exercício: costas');
    await page.close();
    const empty = await mount(createElement(HomeBody, { groups: [], color: '#fb923c', list: '/' }));
    expect(empty.host.textContent).toBe('');
    await empty.close();
  });
});

describe('the training links of the home page (005/FR-053, 007/FR-009)', () => {
  const content = {
    exercises: [{
      name: 'Supino', normalizedName: 'supino reto', primaryMuscle: null, equipment: null,
    }],
    programs: [{ id: 'p1', title: 'Força base', volume: null }],
  };
  const links = async (body: boolean, domains: HomeDomain[]) => {
    const page = await mount(createElement(TrainingLinks, {
      content, domains, body, locale: 'pt',
    }));
    const found = [...page.host.querySelectorAll('a')].map((link) => link.getAttribute('href'));
    await page.close();
    return found;
  };

  test('list the exercises when no muscle is confirmed, and only then', async () => {
    const both = [domain('exercise', 1), domain('program', 1)];
    const programs = ['/program', '/pt/programs/p1'];
    expect(await links(true, both)).toEqual(programs);
    expect(await links(false, both)).toEqual(['/exercise', '/pt/exercises/supino%20reto', ...programs]);
    expect(await links(false, [])).toEqual([]);
  });
});
