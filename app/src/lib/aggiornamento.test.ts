import { describe, expect, it } from 'vitest';
import { PAUSA_MS, puoRicaricare } from './aggiornamento';

describe('puoRicaricare', () => {
  it('subito, se nessuno ha ancora toccato la pagina', () => {
    expect(puoRicaricare(null, 1000)).toBe(true);
  });
  it('non mentre si usa l’app, ma dopo la pausa', () => {
    expect(puoRicaricare(1000, 1000 + PAUSA_MS - 1)).toBe(false);
    expect(puoRicaricare(1000, 1000 + PAUSA_MS)).toBe(true);
  });
});
