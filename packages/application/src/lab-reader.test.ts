import { deflateSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'bun:test';
import LabReader from './lab-reader';

// 001/FR-040, 002/FR-014: the reading is produced on our own backend, from the text the file
// itself carries; health content never leaves for an outside model.

const reader = new LabReader({ inflate: (bytes) => inflateSync(bytes) });

const pdfWith = (text: string, compress = false): Buffer => {
  const stream = `BT /F1 12 Tf (${text}) Tj ET`;
  const body = compress ? deflateSync(Buffer.from(stream, 'latin1')).toString('latin1') : stream;
  const dictionary = compress ? '<< /Filter /FlateDecode /Length 1 >>' : '<< /Length 1 >>';
  return Buffer.from(
    `%PDF-1.4\n1 0 obj ${dictionary}\nstream\n${body}\nendstream\nendobj\ntrailer<</Root 1 0 R>>\n`,
    'latin1',
  );
};

describe('LabReader (001/FR-040)', () => {
  it('reads analyte lines and the collection date from an uncompressed PDF', () => {
    const reading = reader.read({
      contentType: 'application/pdf',
      bytes: pdfWith('Colesterol total: 185 mg/dL\nTestosterona total: 612 ng/dL\nColeta 2026-12-01'),
    });
    expect(reading.values).toEqual([
      { analyte: 'Colesterol total', value: '185', unit: 'mg/dL' },
      { analyte: 'Testosterona total', value: '612', unit: 'ng/dL' },
    ]);
    expect(reading.collectedOn).toBe('2026-12-01');
  });

  it('reads a FlateDecode content stream', () => {
    const reading = reader.read({
      contentType: 'application/pdf',
      bytes: pdfWith('Hemoglobina glicada: 5,4 %', true),
    });
    expect(reading.values).toEqual([{ analyte: 'Hemoglobina glicada', value: '5,4', unit: '%' }]);
  });

  it('reads a Brazilian collection date', () => {
    const reading = reader.read({
      contentType: 'application/pdf',
      bytes: pdfWith('Data: 03/12/2026\nTSH: 2,1 mUI/L'),
    });
    expect(reading.collectedOn).toBe('2026-12-03');
  });

  it('drops stream noise and repeats, and a photo proposes nothing', () => {
    const noisy = reader.read({
      contentType: 'application/pdf',
      bytes: pdfWith('TSH: 2,1 mUI/L\nTSH: 2,1 mUI/L\n1 0 2 3'),
    });
    expect(noisy.values).toEqual([{ analyte: 'TSH', value: '2,1', unit: 'mUI/L' }]);
    const photo = reader.read({
      contentType: 'image/jpeg',
      bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
    });
    expect(photo).toEqual({ collectedOn: null, values: [] });
  });

  it('undoes octal escapes and keeps the ones outside the printable range', () => {
    const reading = reader.read({
      contentType: 'application/pdf',
      bytes: pdfWith('Colesterol total\\072 185 mg/dL\nAB\\400CD: 1 mg/L'),
    });
    expect(reading.values).toEqual([
      { analyte: 'Colesterol total', value: '185', unit: 'mg/dL' },
      { analyte: 'CD', value: '1', unit: 'mg/L' },
    ]);
  });

  it('drops a name without a letter pair and caps the reading at forty values', () => {
    const letter = (index: number) => String.fromCharCode(65 + (index % 26))
      + String.fromCharCode(65 + Math.floor(index / 26));
    const lines = Array.from(
      { length: 45 },
      (_, index) => `Analito ${letter(index)}: ${index + 1} mg/dL`,
    );
    const reading = reader.read({
      contentType: 'application/pdf',
      bytes: pdfWith(`A : 5 mg/L\n${lines.join('\n')}`),
    });
    expect(reading.values.some((entry) => entry.analyte === 'A')).toBe(false);
    expect(reading.values).toHaveLength(40);
  });
});
