import { expect, test } from 'vitest';
import { cercaSchede, leggiFonti } from './prontuario';
import type { SchedaProntuario } from './tipi';

const scheda = (id: number, titolo: string, risposta: string): SchedaProntuario =>
  ({ id, sezione: 'obiezioni', titolo, risposta, approfondimento: null, evita: null, fonti: null, da_verificare: null, pubblicata: true });

test('cerca in tutta la scheda, senza accenti né maiuscole, e mette prima i titoli', () => {
  const s = [scheda(1, 'Costa troppo', 'Più qualità, meno nitriti'), scheda(2, 'I nitriti fanno male?', 'È permesso')];
  expect(cercaSchede(s, 'NITRITI').map((x) => x.id)).toEqual([2, 1]);
  expect(cercaSchede(s, 'qualita piu').map((x) => x.id)).toEqual([1]);
  expect(cercaSchede(s, 'tartufo')).toEqual([]);
  expect(cercaSchede(s, ' ')).toHaveLength(2);
});

test('le fonti diventano link solo se https', () => {
  expect(leggiFonti('Catalogo 2026\n\nFelsineo | https://www.felsineo.com/a\nhttps://b.it\nx | javascript:alert(1)')).toEqual([
    { nome: 'Catalogo 2026', url: null },
    { nome: 'Felsineo', url: 'https://www.felsineo.com/a' },
    { nome: 'https://b.it', url: 'https://b.it' },
    { nome: 'x | javascript:alert(1)', url: null },
  ]);
  expect(leggiFonti(null)).toEqual([]);
});
