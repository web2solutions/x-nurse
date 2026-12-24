import { createElement } from 'react';
import { describe, expect, test } from 'bun:test';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import {
  CatalogGlyph, CatalogHero, FoodCategoryPhoto, StackPhaseArt, foodPhoto,
} from './components/catalog-art';

const types = ['peptide', 'steroid', 'SARM', 'supplement', 'supply'] as const;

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

describe('024/FR-006 catalog art', () => {
  test('024/AC-006.2 renders every catalog hero, glyph, stack, and food photo', async () => {
    const heroes = await mount(createElement(
      'div',
      null,
      types.map((type) => createElement(CatalogHero, { key: type, type })),
    ));
    expect(heroes.host.querySelectorAll('[data-catalog-art]').length).toBe(types.length);
    await heroes.close();

    const glyphs = await mount(createElement(
      'div',
      null,
      types.map((type) => createElement(CatalogGlyph, { key: type, type })),
    ));
    expect(glyphs.host.querySelectorAll('[data-catalog-glyph]').length).toBe(types.length);
    await glyphs.close();

    const stack = await mount(createElement(StackPhaseArt, null));
    expect(stack.host.querySelector('[data-catalog-art="stack"]')).not.toBeNull();
    await stack.close();

    expect(foodPhoto('Carnes')).toBe('/catalog-art/carnes.jpg');
    expect(foodPhoto('sem-foto')).toBeNull();

    const supplement = await mount(createElement(FoodCategoryPhoto, { category: 'Suplementos' }));
    expect(supplement.host.querySelector('[data-food-art="Suplementos"]')).not.toBeNull();
    await supplement.close();

    const meat = await mount(createElement(FoodCategoryPhoto, { category: 'Carnes' }));
    expect(meat.host.querySelector('[data-food-art="Carnes"]')).not.toBeNull();
    await meat.close();

    const fallback = await mount(createElement(FoodCategoryPhoto, { category: 'sem-foto' }));
    expect(fallback.host.querySelector('[data-food-art="Carnes"]')).not.toBeNull();
    await fallback.close();
  });
});
