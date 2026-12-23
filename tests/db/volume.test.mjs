// Volume stimato in kg al mese, al posto del valore stimato in euro.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const migrazione = new URL('../../supabase/migrations/20261223110000_volume_stimato.sql', import.meta.url);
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

const inserisci = async (dati, motivo = null) =>
  (await t.come(rossi, 'select inserisci_opportunita($1, p_motivo => $2) as r', [JSON.stringify({ cap: '40033', ...dati }), motivo])).rows[0].r;
const kg = async (nome) =>
  (await t.come(rossi, 'select volume_stimato_kg::float as v from opportunita_elenco where nome = $1', [nome])).rows[0].v;

test('si inserisce, si legge e si modifica', async () => {
  const { id } = await inserisci({ nome: 'Uno', volume_stimato_kg: '150,5' });
  assert.equal(await kg('Uno'), 150.5);
  await t.come(rossi, 'select modifica_opportunita($1, $2)', [id, JSON.stringify({ nome: 'Uno', cap: '40033', volume_stimato_kg: '80' })]);
  assert.equal(await kg('Uno'), 80);
  await assert.rejects(inserisci({ nome: 'Due', volume_stimato_kg: 'tanto' }), /numero di kg/);
});

test('resta anche passando da una richiesta', async () => {
  await inserisci({ nome: 'Fuori', cap: '20121', volume_stimato_kg: '40' }, 'La conosco');
  const { rows } = await t.sql(`select id from richieste where stato = 'in_attesa'`);
  await t.come(admin, 'select decidi_richiesta($1, true)', [rows[0].id]);
  assert.equal(await kg('Fuori'), 40);
});

test('gli euro già scritti non diventano kg e restano nel database, anche dopo una modifica', async () => {
  const { id } = await inserisci({ nome: 'Vecchia' });
  await t.sql('update opportunita set valore_stimato = 1500 where id = $1', [id]);
  await t.sql(readFileSync(migrazione, 'utf8'));
  assert.equal(await kg('Vecchia'), null);
  await t.come(rossi, 'select modifica_opportunita($1, $2)', [id, JSON.stringify({ nome: 'Vecchia', cap: '40033', volume_stimato_kg: '30' })]);
  const { rows } = await t.sql('select valore_stimato::float as e, volume_stimato_kg::float as k from opportunita where id = $1', [id]);
  assert.deepEqual(rows, [{ e: 1500, k: 30 }]);
});

test('la vista ricreata rispetta ancora i permessi', async () => {
  await assert.rejects(t.anonimo('select * from opportunita_elenco'), /permission denied/);
  const altro = await t.creaUtente({ nome: 'Luca Verdi' });
  assert.equal((await t.come(altro, 'select * from opportunita_elenco')).rowCount, 0);
});
