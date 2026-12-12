import { describe, expect, it } from 'bun:test';
import {
  applicationAreas, bodySites, faqTopic, faqTopics, figureMarks, mentionsRotation, needleAngles,
} from './guide-topics';

describe('faq topics', () => {
  it('classifies by the question first, then the answer, else general', () => {
    expect(faqTopic('Como reconstituir o frasco?').id).toBe('preparo');
    expect(faqTopic('Posso guardar fora?', 'Mantenha na geladeira.').id).toBe('armazenamento');
    expect(faqTopic('Onde ficam as referências?', 'Na seção de citações.').id).toBe('geral');
  });

  it('lists present topics in rule order with counts', () => {
    expect(faqTopics([
      { q: 'Quais os efeitos colaterais?', a: '' },
      { q: 'Qual a dose?', a: '' },
      { q: 'Qual a dose máxima?', a: '' },
      { q: 'Onde ficam as referências?', a: '' },
    ])).toEqual([
      { id: 'dose', label: 'Dose', count: 2 },
      { id: 'seguranca', label: 'Segurança', count: 1 },
      { id: 'geral', label: 'Geral', count: 1 },
    ]);
  });
});

describe('body map', () => {
  it('returns named sites in the order the text names them', () => {
    expect(bodySites('Alterne entre coxa, abdômen e glúteo.').map((site) => site.label))
      .toEqual(['Coxa', 'Abdômen', 'Glúteo']);
    expect(bodySites('Aplicação no deltoide.')[0]).toMatchObject({ label: 'Braço', side: 'costas' });
    expect(bodySites('sem local')).toEqual([]);
  });

  it('lists every documented subcutaneous area and marks the ones the record cites', () => {
    const areas = applicationAreas('Aplicação subcutânea: pince a pele do abdômen ou coxa.');
    expect(areas.map((area) => area.label)).toEqual([
      'Abdômen', 'Coxa', 'Flanco', 'Braço', 'Glúteo',
    ]);
    expect(areas.filter((area) => area.cited).map((area) => area.label)).toEqual([
      'Abdômen', 'Coxa',
    ]);
    expect(applicationAreas('Aplicar no deltoide.').map((area) => area.label)).toEqual(['Braço']);
  });

  it('draws a bilateral area on both sides and keeps the abdomen on the midline', () => {
    const marks = figureMarks(applicationAreas('Aplicação subcutânea no abdômen.'));
    expect(marks.filter((mark) => mark.label === 'Abdômen')).toHaveLength(1);
    expect(marks.filter((mark) => mark.label === 'Coxa').map((mark) => mark.cx).sort((a, b) => a - b))
      .toEqual([87, 113]);
    expect(marks.filter((mark) => mark.label === 'Glúteo')).toHaveLength(2);
    expect(marks.filter((mark) => mark.caption)).toHaveLength(5);
  });

  it('reads stated needle angles and rotation', () => {
    expect(needleAngles('Insira a 45° ou 90 graus; repita a 45º. Não 5°.')).toEqual([45, 90]);
    expect(needleAngles('sem ângulo')).toEqual([]);
    expect(needleAngles('agulha em ângulo de 45–90°, aspire')).toEqual([45, 90]);
    expect(needleAngles('entre 30 e 45 graus')).toEqual([30, 45]);
    expect(mentionsRotation('Faça rodízio dos locais.')).toBe(true);
    expect(mentionsRotation('Aplicar no abdômen.')).toBe(false);
  });
});
