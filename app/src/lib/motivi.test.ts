import { expect, test } from 'vitest';
import { componiMotivo, contaMotivi } from './motivi';

test('il motivo scelto e il dettaglio diventano un testo solo', () => {
  expect(componiMotivo('Non risponde', '')).toBe('Non risponde');
  expect(componiMotivo('Prezzo troppo alto', ' paga 9 euro ')).toBe('Prezzo troppo alto: paga 9 euro');
  expect(componiMotivo('', 'Ha chiuso')).toBe('Ha chiuso');
});

test('i motivi si contano, quelli scritti a mano stanno in fondo', () => {
  expect(contaMotivi(['Ha chiuso', 'Trasloca', null, 'Non risponde', 'Prezzo troppo alto: paga 9 euro', 'Prezzo troppo alto'])).toEqual([
    ['Prezzo troppo alto', 2], ['Non risponde', 1], ['Altro motivo', 3],
  ]);
  expect(contaMotivi([])).toEqual([]);
});
