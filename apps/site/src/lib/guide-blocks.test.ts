import { describe, expect, it } from 'bun:test';
import {
  compoundSections, cycleSpan, guideBlocks, guideKindLabel,
} from './guide-blocks';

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
    expect(guideKindLabel('supply')).toBe('controle de danos');
    expect(guideKindLabel('blend')).toBe('blends');
    expect(cycleSpan(8, 4)).toBe('');
    expect(cycleSpan(6, 6)).toBe('6 semanas');
    expect(cycleSpan(null, 6)).toBe('');
  });

  it('reads an oral steroid, a stacked SARM, an oral supply and Proviron as a compound card', () => {
    const oral = {
      type: 'steroid' as const,
      evidenceGrade: null,
      safetyGrade: null,
      hasSequence: false,
      hasProtocolTiers: false,
      reconstitutionRows: 0,
      hasSyringe: false,
      draws: false,
      titrationSteps: 0,
      onsetSteps: 0,
      rangeRows: 0,
    };
    const closed = {
      compound: true,
      wizard: false,
      grades: false,
      canvas: false,
      simulator: false,
      ranges: false,
    };
    expect(compoundSections(oral)).toEqual(closed);
    expect(compoundSections({ ...oral, type: 'SARM' }).compound).toBe(true);
    expect(compoundSections({ ...oral, type: 'supply' })).toEqual(closed);
    expect(compoundSections({ ...oral, draws: false }).canvas).toBe(false);
    expect(compoundSections({
      ...oral,
      type: 'supply',
      evidenceGrade: 'A',
      hasSequence: true,
      hasProtocolTiers: true,
      draws: true,
    }).compound).toBe(false);
    const opened = compoundSections({
      ...oral, reconstitutionRows: 1, draws: true, titrationSteps: 2, rangeRows: 1,
    });
    expect(opened.wizard).toBe(true);
    expect(opened.canvas).toBe(true);
    expect(opened.simulator).toBe(true);
    expect(opened.ranges).toBe(true);
    expect(compoundSections({ ...oral, type: 'peptide' }).compound).toBe(false);
  });
});
