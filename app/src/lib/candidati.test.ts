import { describe, expect, test } from 'vitest';
import testo from '../dati/comuni.txt?raw';
import { comuneEsatto, leggiComuni } from './comuni';
import { candidati, datiCandidato, linkMappa, linkSito, type Attivita } from './candidati';

const comuni = leggiComuni(testo, ['40100']);
const bologna = comuneEsatto(comuni, 'Bologna')!;
const casalecchio = comuneEsatto(comuni, 'Casalecchio di Reno')!;
const a = (fonte: string, comune: string, altro: Partial<Attivita> = {}): Attivita => ({ fonte, nome: fonte, tipologia: 'macelleria', comune, ...altro });
const elenco = [a('n1', 'Bologna', { cap: '40137' }), a('n2', 'Bologna'), a('n3', 'Casalecchio di Reno'), a('n4', 'Imola')];
const trova = (scelti: typeof comuni.elenco, zone: string[] | null) =>
  candidati('BO', elenco, comuni, scelti, zone && new Set(zone)).map((c) => `${c.fonte} ${c.cap}`);

describe('ricerca di nuovi clienti', () => {
  test('il CAP è quello della mappa, altrimenti quello del comune', () => {
    expect(trova([bologna, casalecchio], null)).toEqual(['n1 40137', 'n2 40100', 'n3 40033']);
  });
  test('un agente vede solo le sue zone, e il CAP generico copre tutta la città', () => {
    expect(trova([bologna, casalecchio], ['40100'])).toEqual(['n1 40137', 'n2 40100']);
    expect(trova([bologna, casalecchio], ['40033'])).toEqual(['n3 40033']);
  });
  test('una provincia diversa non c’entra, anche con un comune omonimo', () => {
    expect(candidati('MI', elenco, comuni, [bologna], null)).toEqual([]);
  });
  test('il sito finisce nelle note, la fonte resta', () => {
    const [c] = candidati('BO', [a('w9', 'Bologna', { sito: 'www.esempio.it' })], comuni, [bologna], null);
    expect(datiCandidato(c)).toMatchObject({ fonte: 'w9', cap: '40100', provincia: 'BO', note: 'Sito: www.esempio.it\nMappa: https://www.openstreetmap.org/way/9' });
  });
  test('si aprono solo indirizzi web', () => {
    expect(linkSito('www.esempio.it')).toBe('https://www.esempio.it/');
    expect(linkSito('javascript:alert(1)')).toBeNull();
    expect(linkSito('non un sito')).toBeNull();
    expect(linkMappa('w12')).toBe('https://www.openstreetmap.org/way/12');
  });
});
