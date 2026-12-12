import { describe, expect, it } from 'bun:test';
import {
  WIZARD_LENGTH, publishedSentences, wizardFromHash, wizardHash, wizardIndex, wizardMove,
} from './step-wizard';

describe('guide step wizard', () => {
  it('is four steps', () => {
    expect(WIZARD_LENGTH).toBe(4);
  });

  it('stays inside the four steps', () => {
    expect(wizardIndex(0)).toBe(0);
    expect(wizardIndex(3)).toBe(3);
    expect(wizardIndex(-1)).toBe(0);
    expect(wizardIndex(4)).toBe(3);
    expect(wizardIndex(Number.NaN)).toBe(0);
  });

  it('moves one step and stops at the ends', () => {
    expect(wizardMove(0, -1)).toBe(0);
    expect(wizardMove(0, 1)).toBe(1);
    expect(wizardMove(2, 1)).toBe(3);
    expect(wizardMove(3, 1)).toBe(3);
  });

  it('keeps published sentences intact, including amounts', () => {
    expect(publishedSentences('')).toEqual([]);
    expect(publishedSentences('Dose típica: 1–2 mg. Guardar refrigerado.')).toEqual([
      'Dose típica: 1–2 mg.',
      'Guardar refrigerado.',
    ]);
  });

  it('opens the dose step from the calculator anchor and the technique step from its anchor', () => {
    expect(wizardFromHash('#calculo=50-2-2000')).toBe(3);
    expect(wizardFromHash('#tecnica')).toBe(2);
    expect(wizardFromHash('#passo-2')).toBe(1);
    expect(wizardFromHash('#armazenamento')).toBe(0);
    expect(wizardHash('#armazenamento')).toBe(0);
    expect(wizardFromHash('#outro')).toBe(0);
    expect(wizardHash('#faixas')).toBeNull();
  });
});
