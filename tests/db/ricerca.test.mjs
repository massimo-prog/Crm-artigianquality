// Ricerca di nuovi clienti: chi può usarla, doppioni, zone, attività scartate.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

let t, admin, rossi, bianchi, logistica;
const riga = (fonte, nome, altro = {}) => ({ fonte, nome, tipologia: 'macelleria', cap: '40033', ...altro });
const aggiungi = async (chi, righe, agente = null) =>
  (await t.come(chi, 'select aggiungi_candidati($1, $2) as r', [JSON.stringify(righe), agente])).rows[0].r;
const controlla = async (chi, righe) =>
  Object.fromEntries((await t.come(chi, 'select * from controlla_candidati($1)', [JSON.stringify(righe)])).rows.map((r) => [r.fonte, r.esito]));
const scarta = (chi, fonte, si = true) => t.come(chi, 'select scarta_candidato($1, $2)', [fonte, si]);

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Ada Admin', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Rossi' });
  bianchi = await t.creaUtente({ nome: 'Bianchi' });
  logistica = await t.creaUtente({ nome: 'Lia', ruolo: 'logistica' });
  await t.sql(`insert into zone_cap (cap, agente_id) values ('40033', $1), ('40100', $1), ('40033', $2)`, [rossi, bianchi]);
});
after(() => t.chiudi());

test('nasce spenta, e la accende solo l’amministratore', async () => {
  for (const chi of [admin, rossi]) await assert.rejects(controlla(chi, []), /è spenta/);
  await assert.rejects(aggiungi(rossi, [riga('n1', 'Prima')]), /è spenta/);
  await t.come(rossi, 'update config set ricerca_clienti = true');
  assert.equal((await t.sql('select ricerca_clienti from config')).rows[0].ricerca_clienti, false);
  await t.come(admin, 'update config set ricerca_clienti = true where id');
  assert.deepEqual(await controlla(rossi, [riga('n1', 'Prima')]), {});
});

test('logistica e visitatori non la usano, e la tabella degli scarti non si legge', async () => {
  await assert.rejects(controlla(logistica, []), /non permessa/);
  await assert.rejects(t.anonimo(`select * from controlla_candidati('[]')`), /permission denied/);
  await assert.rejects(t.come(rossi, 'select * from candidati_scartati'), /permission denied/);
});

test('l’agente aggiunge solo nelle sue zone e l’opportunità è sua', async () => {
  const r = await aggiungi(rossi, [
    riga('n10', 'Macelleria Uno', { telefono: '051 1' }), riga('w11', 'In città', { cap: '40137' }),
    riga('n12', 'Lontana', { cap: '20100' }), riga('boh', 'Senza fonte'), riga('n13', 'Senza cap', { cap: '' }),
  ], bianchi);
  assert.equal(r.inserite, 2);
  assert.deepEqual(r.saltate.map((s) => s.nome), ['Lontana', 'Senza fonte', 'Senza cap']);
  assert.match(r.saltate[0].motivo, /non è nelle tue zone/);
  const { rows } = await t.sql(`select agente_id, stato, provenienza, telefono from opportunita where fonte_id = 'n10'`);
  assert.deepEqual(rows, [{ agente_id: rossi, stato: 'assegnata', provenienza: 'OpenStreetMap', telefono: '051 1' }]);
});

test('l’amministratore le lascia libere o le assegna, e può annullare quelle libere', async () => {
  const libere = await aggiungi(admin, [riga('n20', 'Libera'), riga('n21', 'Scoperta', { cap: '20100' })]);
  assert.equal(libere.inserite, 2);
  assert.equal((await t.come(bianchi, `select 1 from opportunita where fonte_id in ('n20', 'n21')`)).rowCount, 1);
  await aggiungi(admin, [riga('n22', 'Di Bianchi')], bianchi);
  assert.equal((await t.sql(`select agente_id from opportunita where fonte_id = 'n22'`)).rows[0].agente_id, bianchi);
  await assert.rejects(aggiungi(admin, [riga('n23', 'X')], logistica), /agente attivo/);
  assert.equal((await t.come(admin, 'select annulla_importazione($1) as n', [libere.importazione_id])).rows[0].n, 2);
});

test('clienti e opportunità già presenti si riconoscono e non si duplicano', async () => {
  const piva = '00743110157';
  await t.sql(`insert into clienti (partita_iva, ragione_sociale, agente_id) values ($1, 'Verdi Carni Srl', $2)`, [piva, bianchi]);
  await t.sql(`insert into sedi_cliente (cliente_id, nome, cap) select id, 'Da Verdi', '40033' from clienti where partita_iva = $1`, [piva]);
  await t.sql(`insert into opportunita (nome, cap) values ('Macelleria a mano', '40033')`);
  const righe = [
    riga('n10', 'Ha cambiato nome'), riga('n30', 'macelleria  A MANO'), riga('n31', 'Da Verdi'), riga('n32', 'VERDI CARNI S.R.L.'),
    riga('n33', 'Altro nome', { partita_iva: piva }), riga('n34', 'Da Verdi', { cap: '20100' }), riga('n35', 'Nuova'),
  ];
  assert.deepEqual(await controlla(rossi, righe), { n10: 'aperta', n30: 'aperta', n31: 'cliente', n32: 'cliente', n33: 'cliente' });
  const r = await aggiungi(admin, righe);
  assert.equal(r.inserite, 2);
  assert.equal(r.saltate.length, 5);
  // Due negozi diversi con lo stesso nome generico.
  assert.equal((await aggiungi(rossi, [riga('n37', 'Alimentari'), riga('n38', 'Alimentari')])).inserite, 2);
  assert.deepEqual(await controlla(rossi, [riga('n39', 'Alimentari')]), {});
  // Due volte la stessa nella stessa chiamata.
  assert.equal((await aggiungi(rossi, [riga('n36', 'Doppia'), riga('n36', 'Doppia')])).inserite, 1);
});

test('una persa si segnala ma si può riprovare', async () => {
  await t.come(rossi, `select segna_persa(id, 'chiuso') from opportunita where fonte_id = 'n10'`);
  assert.deepEqual(await controlla(rossi, [riga('n10', 'Macelleria Uno')]), { n10: 'persa' });
  assert.equal((await aggiungi(rossi, [riga('n10', 'Macelleria Uno')])).inserite, 1);
  assert.deepEqual(await controlla(rossi, [riga('n10', 'Macelleria Uno')]), { n10: 'aperta' });
});

test('chi scarta non la rivede; se scarta l’amministratore vale per tutti', async () => {
  const r = [riga('n40', 'Chiusa')];
  await scarta(rossi, 'n40');
  await scarta(rossi, 'n40');
  assert.deepEqual(await controlla(rossi, r), { n40: 'scartata' });
  assert.deepEqual(await controlla(bianchi, r), {});
  await scarta(rossi, 'n40', false);
  assert.deepEqual(await controlla(rossi, r), {});

  await scarta(admin, 'n40');
  assert.deepEqual(await controlla(bianchi, r), { n40: 'esclusa' });
  await scarta(bianchi, 'n40', false); // un agente non può annullare la scelta dell'amministratore
  assert.deepEqual(await controlla(bianchi, r), { n40: 'esclusa' });
  assert.match((await aggiungi(bianchi, r)).saltate[0].motivo, /esclusa/);
  await scarta(admin, 'n40', false);
  assert.equal((await aggiungi(bianchi, r)).inserite, 1);
});

test('la migrazione si può rieseguire e non spegne la ricerca', async () => {
  await t.sql(readFileSync(new URL('../../supabase/migrations/20261223160000_ricerca_clienti.sql', import.meta.url), 'utf8'));
  assert.equal((await t.sql('select ricerca_clienti from config')).rows[0].ricerca_clienti, true);
});

test('5000 attività si controllano in fretta anche con molte opportunità', async () => {
  await t.sql(`insert into opportunita (nome, cap) select 'Negozio ' || i, '40033' from generate_series(1, 5000) i`);
  const righe = Array.from({ length: 5000 }, (_, i) => riga(`n${1000 + i}`, `Negozio ${i + 2501}`));
  const inizio = Date.now();
  assert.equal(Object.keys(await controlla(rossi, righe)).length, 2500);
  assert.ok(Date.now() - inizio < 4000, `${Date.now() - inizio} ms`);
});
