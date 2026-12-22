import { describe, expect, test } from 'vitest';
import testo from '../dati/comuni.txt?raw';
import { ancheCompresi, cercaComuni, comuneEsatto, leggiComuni, nomeComune, nomeZona } from './comuni';

const c = leggiComuni(testo, ['40100', '42100', '09100', '34100', '19100']);
const primo = (t: string) => nomeComune(cercaComuni(c, t)[0]);

describe('città al posto dei CAP', () => {
  test('una città con più CAP usa quello generico, le altre il proprio', () => {
    expect(comuneEsatto(c, 'bologna')?.zone).toEqual(['40100']);
    expect(comuneEsatto(c, 'La Spezia')?.zone).toEqual(['19100']);
    expect(comuneEsatto(c, 'Casalecchio di Reno')?.zone).toEqual(['40033']);
  });
  test('Oristano e Gorizia non finiscono sotto Cagliari e Trieste', () => {
    expect(comuneEsatto(c, 'Oristano')?.zone).toEqual(['09170']);
    expect(comuneEsatto(c, 'Gorizia')?.zone).toEqual(['34170']);
  });
  test('trova il nome anche se scritto a metà, senza accenti o come si dice', () => {
    expect(primo('bolo')).toBe('Bologna (BO)');
    expect(primo('forli')).toBe('Forlì (FC)');
    expect(primo('reggio emilia')).toBe("Reggio nell'Emilia (RE)");
    expect(primo('Bozen')).toBe('Bolzano (BZ)');
    expect(cercaComuni(c, 'xyzxyz')).toEqual([]);
  });
  test('i comuni con lo stesso nome si distinguono dalla provincia', () => {
    expect(comuneEsatto(c, 'Castro')).toBeNull();
    expect(comuneEsatto(c, 'castro bg')?.prov).toBe('BG');
  });
  test('un CAP di più comuni li dice tutti', () => {
    const casio = comuneEsatto(c, 'Castel di Casio')!;
    expect(ancheCompresi(c, [casio])).toEqual(['Grizzana Morandi']);
    expect(nomeZona(c, '40030')).toBe('Castel di Casio, Grizzana Morandi · 40030');
    expect(nomeZona(c, '40100')).toBe('Bologna · 40100');
    expect(nomeZona(c, '99999')).toBe('99999');
  });
});
