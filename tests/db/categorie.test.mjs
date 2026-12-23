// Categorie delle opportunità gestite dall'amministratore.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const migrazione = new URL('../../supabase/migrations/20261223100000_categorie.sql', import.meta.url);
let t;
let admin, rossi;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  await t.come(admin, 'select assegna_cap($1, $2)', [rossi, '40033']);
});
after(async () => {
  await t?.chiudi();
});

const aggiungi = (chi, nome, o) => t.come(chi, 'select aggiungi_tipologia($1) as n', [nome], o);
const togli = (chi, nome) => t.come(chi, 'select togli_tipologia($1)', [nome]);
const attive = async (chi) => (await t.come(chi, 'select nome from tipologie where attiva order by nome')).rows.map((r) => r.nome);
const inserisci = async (nome, tipologia) => {
  const { rows } = await t.come(rossi, 'select inserisci_opportunita($1) as r', [JSON.stringify({ nome, tipologia, cap: '40033' })]);
  return rows[0].r.id;
};
const categoria = async (id) => (await t.sql('select tipologia from opportunita where id = $1', [id])).rows[0].tipologia;

test("l'amministratore aggiunge una categoria e l'agente la usa", async () => {
  assert.equal((await aggiungi(admin, '  Ristorante   pizzeria ')).rows[0].n, 'Ristorante pizzeria');
  assert.ok((await attive(rossi)).includes('Ristorante pizzeria'));
  assert.equal(await categoria(await inserisci('Da Ugo', 'ristorante pizzeria')), 'Ristorante pizzeria');
  assert.equal(await categoria(await inserisci('Boh', 'inesistente')), 'altro');
});

test('niente doppioni, nomi vuoti o troppo lunghi', async () => {
  await assert.rejects(aggiungi(admin, 'MACELLERIA'), /esiste già/);
  await assert.rejects(aggiungi(admin, ' '), /Scrivi il nome/);
  await assert.rejects(aggiungi(admin, 'x'.repeat(41)), /troppo lungo/);
});

test('solo l’amministratore le gestisce; senza accesso non si leggono', async () => {
  await assert.rejects(aggiungi(rossi, 'Hotel'), /riservata/);
  await assert.rejects(togli(rossi, 'enoteca'), /riservata/);
  await assert.rejects(aggiungi(admin, 'Hotel', { aal: 'aal1' }), /riservata/);
  await assert.rejects(t.come(admin, `insert into tipologie (nome) values ('x')`), /permission denied/);
  await assert.rejects(t.anonimo('select * from tipologie'), /permission denied/);
  await assert.rejects(t.anonimo(`select aggiungi_tipologia('x')`), /permission denied/);
});

test('tolta: sparisce dalla scelta, ma chi la usa la conserva anche se modificata', async () => {
  const id = await inserisci('Salumi Bassi', 'salumeria');
  await togli(admin, 'salumeria');
  assert.ok(!(await attive(rossi)).includes('salumeria'));
  await t.come(rossi, 'select modifica_opportunita($1, $2)', [id, JSON.stringify({ nome: 'Salumi Bassi', tipologia: 'salumeria', cap: '40033' })]);
  assert.equal(await categoria(id), 'salumeria');
  await aggiungi(admin, 'Salumeria');
  assert.ok((await attive(rossi)).includes('salumeria'), 'torna con il nome di prima');
  await togli(admin, 'enoteca'); // mai usata: cancellata
  assert.equal((await t.sql(`select 1 from tipologie where nome = 'enoteca'`)).rowCount, 0);
  await assert.rejects(togli(admin, 'altro'), /non si toglie/);
});

test("l'agente chiede una categoria: compare solo se l'amministratore approva", async () => {
  const chiedi = async (nome) => (await t.come(rossi, 'select richiedi_categoria($1) as id', [nome])).rows[0].id;
  const decidi = (id, si) => t.come(admin, 'select decidi_richiesta($1, $2)', [id, si]);
  await assert.rejects(chiedi('Bottega'), /esiste già/);
  await assert.rejects(t.anonimo(`select richiedi_categoria('x')`), /permission denied/);
  const hotel = await chiedi(' Hotel ');
  await assert.rejects(chiedi('hotel'), /già una richiesta/);
  assert.ok(!(await attive(rossi)).includes('Hotel'));
  await assert.rejects(t.come(rossi, 'select decidi_richiesta($1, true)', [hotel]), /riservata/);
  await decidi(hotel, true);
  assert.ok((await attive(rossi)).includes('Hotel'));

  const bar = await chiedi('Bar');
  await decidi(bar, false);
  assert.ok(!(await attive(rossi)).includes('Bar'));

  // Se intanto l'amministratore l'ha già aggiunta, si approva lo stesso.
  const gdo = await chiedi('GDO');
  await aggiungi(admin, 'Gdo');
  await decidi(gdo, true);
  assert.equal((await attive(rossi)).filter((n) => n.toLowerCase() === 'gdo').length, 1);
});

test('eseguire la migrazione una seconda volta non cambia le opportunità né le categorie aggiunte', async () => {
  const foto = async () => (await t.sql('select id, tipologia from opportunita order by id')).rows;
  const prima = await foto();
  await t.sql(readFileSync(migrazione, 'utf8'));
  assert.deepEqual(await foto(), prima);
  assert.ok((await attive(rossi)).includes('Ristorante pizzeria'));
});
