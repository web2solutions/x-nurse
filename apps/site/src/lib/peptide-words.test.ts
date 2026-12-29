import { describe, expect, test } from 'bun:test';
import {
  amountLabel, halfLifeLabel, lifeNote, statusLabel, statusNote, storageLabel, vialLabel,
} from './peptide-words';

// 005/FR-029 (T-060): the facts of the peptide list in Portuguese, as the catalog publishes them.

describe('the words of the peptide list (005/FR-029)', () => {
  test('writes the half-life in Portuguese, and none when the catalog has none', () => {
    ([
      ['10-15 days', '10–15 dias'],
      ['1 day', '1 dia'],
      ['4-6 hours (estimated)', '4–6 h (estimado)'],
      ['15.2 minutes (rats, IV)', '15,2 min (em ratos, intravenosa)'],
      ['30 minutes (mice, IP)', '30 min (em camundongos, intraperitoneal)'],
      ['about 1 hour', 'cerca de 1 h'],
      ['2.3-4 hours (SC, approved labels)', '2,3–4 h (subcutânea, bulas aprovadas)'],
      ['1-6 minutes (plasma, Pitocin label)', '1–6 min (plasma, bula de Pitocin)'],
      ['minutes to low hours', 'de minutos a poucas horas'],
      ['~3HR (IR); weeks (depot)', '~3 h (liberação imediata); semanas (depósito)'],
      ['unknown', null], ['N/A', null], [null, null],
    ] as const).forEach(([raw, label]) => expect(halfLifeLabel(raw)).toBe(label));
  });

  test('AC-029.10 draws a bar only for one value measured in people', () => {
    const short = lifeNote('1.3 minutes')!;
    const long = lifeNote('10-15 days')!;
    expect(short).toEqual({ text: '1,3 min', share: 0.03 });
    expect(long).toEqual({ text: '10–15 dias', share: 1 });
    expect(lifeNote('2-3 hours')!.share).toBeGreaterThan(short.share!);
    expect(lifeNote('2-3 hours')!.share).toBeLessThan(long.share!);
    expect(lifeNote('15.2 minutes (rats, IV)')).toEqual({ text: '15,2 min (em ratos, intravenosa)', share: null });
    expect(lifeNote('30 minutes (mice, IP)')).toEqual({ text: '30 min (em camundongos, intraperitoneal)', share: null });
    expect(lifeNote('CJC-1295: 30 minutes (estimated); Ipamorelin: 2 hours')).toEqual({
      text: 'CJC-1295: 30 min (estimado); Ipamorelin: 2 h', share: null,
    });
    expect(lifeNote('less than 9 minutes (intravenous)')).toEqual({
      text: 'menos de 9 min (intravenosa)', share: null,
    });
    expect(lifeNote('unknown')).toBeNull();
  });

  test('writes the amount for the sheet and for a label', () => {
    ([
      ['10 mg', '10 mg', '10 mg'],
      ['1 mg/vial', '1 mg por frasco', '1 mg'],
      ['5 mg CJC-1295 + 5 mg Ipamorelin per vial', '5 mg CJC-1295 + 5 mg Ipamorelin por frasco', '5 mg + 5 mg'],
      ['10 IU (3.33 mg) per vial', '10 UI (3,33 mg) por frasco', '10 UI'],
      ['5.000 UI', '5.000 UI', '5.000 UI'],
      ['5 mg, 10 mg, or 15 mg per vial', '5 mg, 10 mg ou 15 mg por frasco', '5 mg, 10 mg, 15 mg'],
      ['3 mL prefilled pen (contains 250 mcg/mL, total 750 mcg)', 'Caneta pré-enchida de 3 mL (contém 250 mcg/mL, total de 750 mcg)', '3 mL'],
      [null, null, ''],
    ] as const).forEach(([raw, sheet]) => {
      expect(vialLabel(raw)).toBe(sheet);
      expect(amountLabel(raw)).toBe(sheet ?? '');
    });
  });

  test('tells the powder from the solution, and keeps the warnings', () => {
    ([
      ['Refrigerar 2–8°C / Refrigerate 2–8°C', 'Geladeira, 2–8 °C'],
      ['2–8°C (refrigerated); do not freeze', 'Geladeira, 2–8 °C; não congelar'],
      ['Refrigerate at 2-8°C; protect from light', 'Geladeira, 2–8 °C; longe da luz'],
      ['Store lyophilized powder at 2-8°C; protect from light and moisture', 'Geladeira, 2–8 °C; longe da luz e da umidade'],
      ['Refrigerate at 2–8°C after reconstitution; store lyophilized powder at room temperature', 'Pó em temperatura ambiente; com água, 2–8 °C'],
      ['2–8°C (refrigerated) after reconstitution; store lyophilized powder at room temperature (up to 25°C) away from light', 'Pó em temperatura ambiente até 25 °C; com água, 2–8 °C; longe da luz'],
      ['Store lyophilized powder at 2–25°C; store reconstituted solution at 2–8°C', 'Pó a 2–25 °C; com água, 2–8 °C'],
      ['Conforme o rótulo do lote', 'Conforme o rótulo do lote'],
      [null, null],
    ] as const).forEach(([raw]) => expect(storageLabel(raw)).toBe(raw));
  });

  test('joins the statuses that say the same, and shows a new one as published', () => {
    expect(statusLabel('Not FDA-approved')).toBe(statusLabel('Not an FDA-approved drug'));
    expect(statusLabel('FDA-approved product exists')).toBe('Existe produto aprovado pela FDA');
    expect(statusNote('FDA-approved product exists')).toBe('Existe produto aprovado pela FDA');
    expect(statusLabel(' Em análise ')).toBe('Em análise');
    expect(statusLabel(null)).toBe('');
  });
});
