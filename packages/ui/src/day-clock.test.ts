import { describe, expect, it } from 'bun:test';
import DayClock from './day-clock';

describe('guide timing clock', () => {
  it('finds the named moments in clock order', () => {
    expect(DayClock.moments('Aplicar à noite, antes de dormir, ou pela manhã em jejum.'))
      .toEqual([
        { label: 'Manhã', hour: 7 },
        { label: 'Noite', hour: 20 },
        { label: 'Antes de dormir', hour: 22.5 },
      ]);
    expect(DayClock.moments('Sem horário citado.')).toEqual([]);
  });
  it('reads food notes', () => {
    expect(DayClock.food('Em jejum, com estômago vazio.')).toEqual(['jejum']);
    expect(DayClock.food('Tomar com a refeição.')).toEqual(['com refeição']);
    expect(DayClock.food('Nada.')).toEqual([]);
    expect(DayClock.food('Longe da comida.')).toEqual(['longe da comida']);
  });
  it('reads an any-hour allowance', () => {
    expect(DayClock.anytime('Em qualquer hora do dia.')).toBe(true);
    expect(DayClock.anytime('À noite.')).toBe(false);
  });
  it('places midnight at the top and runs clockwise', () => {
    expect(DayClock.point(0, 50)).toEqual({ x: 100, y: 50 });
    expect(DayClock.point(6, 50)).toEqual({ x: 150, y: 100 });
    expect(DayClock.point(12, 50)).toEqual({ x: 100, y: 150 });
    expect(DayClock.point(24, 50, 60)).toEqual({ x: 60, y: 10 });
  });
  it('draws arcs and wraps past midnight', () => {
    expect(DayClock.arc(0, 6, 50)).toBe('M100 50A50 50 0 0 1 150 100');
    expect(DayClock.arc(18, 6, 50)).toBe('M50 100A50 50 0 0 1 150 100');
    expect(DayClock.arc(6, 23, 50)).toMatch(/ 0 1 1 /u);
  });
  it('spaces modelled doses and caps the count', () => {
    expect(DayClock.doses(2)).toEqual([8, 20]);
    expect(DayClock.doses(3, 6)).toEqual([6, 14, 22]);
    expect(DayClock.doses(0)).toEqual([]);
    expect(DayClock.doses(12)).toHaveLength(6);
  });
  it('formats hours', () => {
    expect(DayClock.label(22.5)).toBe('22:30');
    expect(DayClock.label(7)).toBe('07:00');
  });
});
