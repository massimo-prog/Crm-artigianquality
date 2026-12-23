import { describe, expect, it } from 'vitest';
import { giorni, giorniFa } from './formato';

describe('giorni', () => {
  it('singolare e plurale, arrotondati', () => expect([1, 1.4, 21.6, 0].map(giorni)).toEqual(['1 giorno', '1 giorno', '22 giorni', '0 giorni']));
  it('conta indietro passando mese, anno e ora legale', () => {
    expect(giorniFa(30, '2027-01-15')).toBe('2026-12-16');
    expect(giorniFa(1, '2026-03-30')).toBe('2026-03-29');
  });
});
