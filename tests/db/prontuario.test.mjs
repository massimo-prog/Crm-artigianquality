// Prontuario di vendita: bozze, pubblicazione e permessi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const migrazione = new URL('../../supabase/migrations/20261223210000_prontuario.sql', import.meta.url);
let t;
let admin, rossi, magazzino;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  magazzino = await t.creaUtente({ nome: 'Magazzino', ruolo: 'logistica' });
});
after(async () => {
  await t?.chiudi();
});

const elenco = async (chi) => (await t.come(chi, 'select * from prontuario_elenco()')).rows;
const salva = async (chi, id, p, o) =>
  (await t.come(chi, 'select salva_scheda_prontuario($1, $2) as id', [id, JSON.stringify(p)], o)).rows[0].id;
const scheda = (altro) => ({ sezione: 'obiezioni', titolo: 'Prova', risposta: 'Risposta', ...altro });

test('le prime schede sono tutte bozze: le vede solo l’amministratore', async () => {
  const tutte = await elenco(admin);
  assert.deepEqual([...new Set(tutte.map((s) => s.sezione))].sort(), ['confronti', 'obiezioni', 'punti_forti']);
  assert.ok(tutte.every((s) => !s.pubblicata));
  assert.deepEqual(await elenco(rossi), []);
});

test('pubblica solo le bozze senza niente da confermare', async () => {
  const pronte = (await elenco(admin)).filter((s) => !s.da_verificare).length;
  await assert.rejects(t.come(rossi, 'select pubblica_prontuario()'), /riservata/);
  assert.equal((await t.come(admin, 'select pubblica_prontuario() as n')).rows[0].n, pronte);
  const viste = await elenco(rossi);
  assert.equal(viste.length, pronte);
  assert.ok(viste.every((s) => s.da_verificare === null));
  assert.ok((await elenco(admin)).length > pronte);
});

test('una scheda con qualcosa da confermare non si pubblica e la nota non arriva agli agenti', async () => {
  await assert.rejects(salva(admin, null, scheda({ da_verificare: 'Chiedere', pubblicata: true })), /da confermare/);
  const id = await salva(admin, null, scheda({ da_verificare: 'Chiedere' }));
  assert.ok(!(await elenco(rossi)).some((s) => s.id === id));
  await salva(admin, id, scheda({ titolo: ' Corretta ', da_verificare: ' ', pubblicata: true }));
  assert.equal((await elenco(rossi)).find((s) => s.id === id).titolo, 'Corretta');
  await salva(admin, id, scheda({ pubblicata: false }));
  assert.ok(!(await elenco(rossi)).some((s) => s.id === id));
  await t.come(admin, 'select togli_scheda_prontuario($1)', [id]);
  await assert.rejects(salva(admin, id, scheda()), /non esiste più/);
});

test('controlla i campi', async () => {
  await assert.rejects(salva(admin, null, scheda({ titolo: ' ' })), /titolo/);
  await assert.rejects(salva(admin, null, scheda({ risposta: '' })), /risposta/);
  await assert.rejects(salva(admin, null, scheda({ sezione: 'x' })), /sezione/);
  await assert.rejects(salva(admin, null, scheda({ risposta: 'x'.repeat(2001) })), /troppo lungo/);
});

test('scrive solo l’amministratore; logistica e visitatori non leggono', async () => {
  await assert.rejects(salva(rossi, null, scheda()), /riservata/);
  await assert.rejects(salva(admin, null, scheda(), { aal: 'aal1' }), /riservata/);
  await assert.rejects(t.come(rossi, 'select togli_scheda_prontuario(1)'), /riservata/);
  await assert.rejects(t.come(rossi, 'select * from prontuario'), /permission denied/);
  await assert.rejects(elenco(magazzino), /non permessa/);
  await assert.rejects(t.anonimo('select * from prontuario_elenco()'), /permission denied/);
});

test('eseguire la migrazione una seconda volta non tocca le schede', async () => {
  const prima = await elenco(admin);
  await t.sql(readFileSync(migrazione, 'utf8'));
  assert.deepEqual(await elenco(admin), prima);
});

test('la correzione sugli estratti vegetali aggiorna le bozze ma non le schede toccate a mano', async () => {
  const file = readFileSync(new URL('../../supabase/migrations/20261223220000_prontuario_estratti.sql', import.meta.url), 'utf8');
  const nitriti = (await elenco(admin)).find((s) => s.titolo === 'I nitriti fanno male?');
  assert.match(nitriti.risposta, /spinacio/);
  assert.ok(!nitriti.pubblicata && nitriti.da_verificare);

  assert.match((await elenco(admin)).find((s) => s.titolo === 'Da dove viene il tartufo?').risposta, /Cagli/);

  // Tabella come dopo il primo file, con una scheda già corretta dall'amministratore.
  await t.sql('delete from prontuario');
  await t.sql(readFileSync(migrazione, 'utf8'));
  const classica = (await elenco(admin)).find((s) => s.titolo.startsWith('Classica:'));
  await salva(admin, classica.id, scheda({ sezione: 'punti_forti', titolo: classica.titolo, risposta: 'Scritta a mano' }));
  await t.sql(file);
  const dopo = await elenco(admin);
  assert.equal(dopo.find((s) => s.id === classica.id).risposta, 'Scritta a mano');
  assert.ok(dopo.some((s) => s.titolo === 'Senza nitriti aggiunti è sicura?'));
  await t.sql(file);
  assert.deepEqual(await elenco(admin), dopo);

  // Dopo una versione precedente del file, eseguita dall'SQL Editor.
  await t.sql(`update prontuario set risposta = 'Versione precedente', aggiornata_il = clock_timestamp() where titolo = 'I nitriti fanno male?'`);
  await t.sql(file);
  assert.match((await elenco(admin)).find((s) => s.titolo === 'I nitriti fanno male?').risposta, /senza nitriti e nitrati aggiunti/);
});
