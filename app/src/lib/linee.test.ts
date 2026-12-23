import { expect, test } from 'vitest';
import { lineaDi } from './linee';

test('ogni prodotto ha la foto e la fascetta della sua linea', () => {
  expect(lineaDi('Mortadella Classica')?.foto).toBe('classica');
  expect(lineaDi('Mortadella Simona Ricetta Classica')?.foto).toBe('simona');
  expect(lineaDi('Mortadella Galliani Tradizione Bologna')?.foto).toBe('galliani');
  expect(lineaDi('Mortadella Galliani al Tartufo')?.foto).toBe('galliani-tartufo');
  expect(lineaDi('Mortadella Galliani al Tartufo')?.colore).toBe(lineaDi('Mortadella Galliani al Pistacchio')?.colore);
  expect(lineaDi('Salame Rosa Antica Tradizione')?.foto).toBe('salame-rosa');
});

test('un prodotto nuovo resta senza fascetta e senza foto', () => {
  expect(lineaDi('Ciccioli')).toBeNull();
});
