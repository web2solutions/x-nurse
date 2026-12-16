import { describe, expect, it } from 'bun:test';
import { cycleSpan, guideBlocks, guideKindLabel } from './guide-blocks';

const empty = {
  halfLife: null,
  primaryRoute: null,
  doseFrequency: null,
  cycleMinWeeks: null,
  cycleMaxWeeks: null,
  hasGuideRanges: false,
  hasGuideCycle: false,
  hasSubcutaneousTier: false,
};

describe('guide blocks', () => {
  it('opens Faixas and Ciclo for a steroid that already published a cycle and a frequency', () => {
    const blocks = guideBlocks({
      ...empty,
      halfLife: '1D',
      primaryRoute: 'Oral',
      doseFrequency: 'once-daily',
      cycleMinWeeks: 4,
      cycleMaxWeeks: 8,
    });
    expect(guideKindLabel('steroid')).toBe('esteroides');
    expect(blocks.showRanges).toBe(true);
    expect(blocks.showCycle).toBe(true);
    expect(blocks.frequency).toBe('Uma vez ao dia');
    expect(blocks.route).toBe('Oral');
    expect(blocks.halfLife).toBe('1D');
    expect(blocks.cycle).toBe('4–8 semanas');
    expect(blocks.showPlanner).toBe(false);
  });

  it('keeps an oral off the subcutaneous planner', () => {
    const blocks = guideBlocks({
      ...empty,
      primaryRoute: 'oral',
      hasGuideRanges: true,
    });
    expect(blocks.showPlanner).toBe(false);
    expect(blocks.showRanges).toBe(true);
  });

  it('opens the planner when a peptide already has a subcutaneous tier', () => {
    const blocks = guideBlocks({ ...empty, hasSubcutaneousTier: true });
    expect(guideKindLabel('peptide')).toBe('peptídeos');
    expect(blocks.showPlanner).toBe(true);
    expect(blocks.showRanges).toBe(false);
    expect(blocks.showCycle).toBe(false);
  });

  it('labels the other catalogs and drops an inverted week span', () => {
    expect(guideKindLabel('SARM')).toBe('SARMs');
    expect(guideKindLabel('supplement')).toBe('suplementos');
    expect(guideKindLabel('supply')).toBe('insumos');
    expect(guideKindLabel('blend')).toBe('blends');
    expect(cycleSpan(8, 4)).toBe('');
    expect(cycleSpan(6, 6)).toBe('6 semanas');
    expect(cycleSpan(null, 6)).toBe('');
  });
});
