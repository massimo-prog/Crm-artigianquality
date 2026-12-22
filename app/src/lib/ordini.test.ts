import { describe, expect, it } from 'vitest';
import { imponibile, numero } from './ordini';

describe('imponibile', () => {
  it('pezzi × peso × prezzo al kg', () => expect(imponibile(2, 13, 16, 0)).toBe(416));
  it('applica lo sconto', () => expect(imponibile(3, 1.2, 27, 12.5)).toBe(85.05));
  it('arrotonda il mezzo centesimo per eccesso come il database', () => expect(imponibile(1, 1.2, 15.5, 12.5)).toBe(16.28));
  it('sconto totale', () => expect(imponibile(5, 7, 12, 100)).toBe(0));
});

describe('numero', () => {
  it('accetta la virgola', () => expect(numero(' 12,5 ')).toBe(12.5));
  it('rifiuta il resto', () => ['', 'abc', '-3', '1,2,3', '1.000,50'].forEach((s) => expect(numero(s)).toBeNaN()));
});
