import { describe, expect, test } from 'vitest';
import testo from '../dati/comuni.txt?raw';
import { comuneEsatto, leggiComuni } from './comuni';
import { candidati, datiCandidato, distanza, linkMappa, linkNavigatore, nomeDistanza, perDistanza, linkSito, type Attivita } from './candidati';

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
  test('i più vicini per primi, chi non ha la posizione in fondo', () => {
    const negozi = [a('n1', 'Bologna'), a('n2', 'Bologna', { pos: [44.6, 11.3] }), a('n3', 'Bologna', { pos: [44.5, 11.34] })];
    expect(perDistanza(negozi, [44.494, 11.343]).map((x) => x.fonte)).toEqual(['n3', 'n2', 'n1']);
    expect(distanza([44.4938, 11.3426], [45.4642, 9.19])).toBeCloseTo(201, -1); // Bologna-Milano
    expect([0.004, 0.35, 0.97, 2.44, 38.2].map((x) => nomeDistanza(x).replace('\u00a0', ' '))).toEqual(['10 m', '350 m', '1 km', '2,4 km', '38 km']);
    expect(linkNavigatore([44.5, 11.34])).toBe('https://www.google.com/maps/dir/?api=1&destination=44.5,11.34');
  });
  test('si aprono solo indirizzi web', () => {
    expect(linkSito('www.esempio.it')).toBe('https://www.esempio.it/');
    expect(linkSito('javascript:alert(1)')).toBeNull();
    expect(linkSito('non un sito')).toBeNull();
    expect(linkMappa('w12')).toBe('https://www.openstreetmap.org/way/12');
  });
});
