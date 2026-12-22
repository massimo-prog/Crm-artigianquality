import { describe, expect, test } from 'vitest';
import { leggiCsv, leggiRighe } from './importa';

describe('leggiRighe', () => {
  test('riconosce i titoli in qualsiasi ordine, anche dopo un’intestazione', () => {
    const [r] = leggiRighe([
      ['Contatti Fiera Cibus', null],
      ['CAP', 'Ragione sociale', 'Città', 'Prov.', 'Partita IVA', 'E-mail', 'Tel.'],
      [40121, 'Macelleria Da Mario', 'Bologna', 'bo', 1234567897, 'a@b.it', '051 1'],
    ]);
    expect(r.riga).toBe(3);
    expect(r.dati).toMatchObject({
      nome: 'Macelleria Da Mario', cap: '40121', comune: 'Bologna', provincia: 'BO',
      partita_iva: '01234567897', email: 'a@b.it', telefono: '051 1', tipologia: 'macelleria',
    });
  });
  test('con “Azienda” e “Nome”, il nome è quello della persona', () => {
    const [r] = leggiRighe([['Nome', 'Cognome', 'Azienda', 'CAP'], ['Anna', 'Neri', 'Enoteca Uva', '40100']]);
    expect(r.dati).toMatchObject({ nome: 'Enoteca Uva', referente: 'Anna Neri', tipologia: 'enoteca' });
  });
  test('CAP con gli zeri tolti da Excel e righe vuote saltate', () => {
    const r = leggiRighe([['Nome', 'CAP'], ['A', 118], ['', ''], ['B', '']]);
    expect(r.map((x) => [x.riga, x.dati.cap])).toEqual([[2, '00118'], [4, '']]);
  });
  test('senza titoli: nome, tipo, CAP', () => {
    expect(leggiRighe(leggiCsv('Il Borgo; Salumeria; 10122'))[0].dati).toMatchObject({ nome: 'Il Borgo', tipologia: 'salumeria', cap: '10122' });
  });
  test('usa le categorie aggiunte dall’amministratore', () => {
    const t = (tipo: string, nome = 'X') =>
      leggiRighe([['Nome', 'Tipo', 'CAP'], [nome, tipo, '40100']], ['Ristorante', 'GDO', 'macelleria', 'altro'])[0].dati.tipologia;
    expect([t('ristoranti'), t('gdo'), t('', 'Ristorante Da Ugo'), t('Macelleria'), t('Enoteca'), t('Hotel')])
      .toEqual(['Ristorante', 'GDO', 'Ristorante', 'macelleria', 'altro', 'altro']);
  });
  test('spiega cosa manca', () => {
    expect(() => leggiRighe([['a', 'b']])).toThrow(/Non trovo le colonne/);
    expect(() => leggiRighe([['Nome', 'Telefono'], ['A', '1']])).toThrow(/CAP/);
  });
});

describe('leggiCsv', () => {
  test('virgolette, separatori e a capo dentro un campo', () => {
    expect(leggiCsv('Nome;Note\r\n"Rossi; figli";"dice ""sì""\nrichiamare"')).toEqual([['Nome', 'Note'], ['Rossi; figli', 'dice "sì"\nrichiamare']]);
    expect(leggiCsv('Nome\tCAP\nA, B\t40100')[1]).toEqual(['A, B', '40100']);
  });
});
