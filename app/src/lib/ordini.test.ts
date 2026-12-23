import { describe, expect, it } from 'vitest';
import { imponibile, importo, importoScritto, numero } from './ordini';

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

describe('importo', () => {
  it('il punto separa le migliaia, la virgola i centesimi', () => {
    expect(importo('1.234')).toBe(1234);
    expect(importo('1.234,56')).toBe(1234.56);
    expect(importo('12.345.678,9')).toBe(12345678.9);
    expect(importo(' 1234,5 € ')).toBe(1234.5);
    expect(importo('1234.56')).toBe(1234.56);
  });
  it('rifiuta il resto', () => ['', 'abc', '-3', '1,234', '1,234.56', '12.34.567', '1.2345'].forEach((s) => expect(importo(s)).toBeNaN()));
  it('si riscrive com’era', () => {
    expect(importoScritto(1234.5)).toBe('1.234,50');
    expect(importo(importoScritto(60000))).toBe(60000);
    expect(importoScritto(null)).toBe('');
  });
});
