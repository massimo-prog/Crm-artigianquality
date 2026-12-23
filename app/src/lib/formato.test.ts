import { describe, expect, it } from 'vitest';
import { giorni, giorniFa, giorniTra, giornoVicino } from './formato';

describe('giorni', () => {
  it('singolare e plurale, arrotondati', () => expect([1, 1.4, 21.6, 0].map(giorni)).toEqual(['1 giorno', '1 giorno', '22 giorni', '0 giorni']));
  it('conta indietro passando mese, anno e ora legale', () => {
    expect(giorniFa(30, '2027-01-15')).toBe('2026-12-16');
    expect(giorniFa(1, '2026-03-30')).toBe('2026-03-29');
  });
});

describe('giorni dell’agenda', () => {
  it('conta tra due date, anche passando l’ora legale', () => {
    expect(giorniTra('2026-12-23', '2027-01-10')).toBe(18);
    expect(giorniTra('2026-03-30', '2026-03-28')).toBe(-2);
  });
  it('scrive il giorno come lo si direbbe', () => {
    const da = '2026-12-31';
    expect(giornoVicino('2026-12-31', da)).toBe('oggi');
    expect(giornoVicino('2027-01-01', da)).toBe('domani');
    expect(giornoVicino('2027-01-10', da)).toBe('domenica 10/01/2027');
    expect(giornoVicino('2026-12-30', da)).toBe('30/12/2026');
  });
});
