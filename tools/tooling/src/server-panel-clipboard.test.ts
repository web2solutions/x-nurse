import {
  afterEach, describe, expect, it,
} from 'bun:test';
import copied from '../../../infra/server/panel/client/clipboard.ts';

const former = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
const give = (clipboard: unknown) => Object.defineProperty(navigator, 'clipboard', {
  configurable: true, value: clipboard,
});

describe('040/FR-032 — the copy button of a line', () => {
  afterEach(() => {
    if (former) Object.defineProperty(navigator, 'clipboard', former);
    else Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('copies the text', async () => {
    const kept: string[] = [];
    give({ writeText: async (text: string) => { kept.push(text); } });
    expect(await copied('linha')).toBe(true);
    expect(kept).toEqual(['linha']);
  });

  it.each([
    ['the browser has no clipboard', undefined],
    ['the browser refuses it', { writeText: () => Promise.reject(new Error('refused')) }],
  ])('says that it did not when %s', async (_, clipboard) => {
    give(clipboard);
    expect(await copied('linha')).toBe(false);
  });
});
