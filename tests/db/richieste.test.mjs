// Richieste di ogni genere: sconto maggiore per un cliente e richieste libere.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const migrazione = new URL('../../supabase/migrations/20261223170000_richieste_di_ogni_genere.sql', import.meta.url);
let t;
let admin, rossi, verdi, logistica, cliente, altroCliente, prodotto;

const uno = async (chi, q, p) => Object.values((await t.come(chi, q, p)).rows[0])[0];
async function vinci(nome, piva) {
  const { id } = await uno(rossi, 'select inserisci_opportunita($1)', [JSON.stringify({ nome, cap: '40033' })]);
  return uno(rossi, 'select segna_vinta($1, $2)', [id, JSON.stringify({ ragione_sociale: nome, partita_iva: piva, indirizzo: 'Via Roma 1' })]);
}

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  verdi = await t.creaUtente({ nome: 'Luca Verdi' });
  logistica = await t.creaUtente({ nome: 'Magazzino', ruolo: 'logistica' });
  await t.come(admin, 'select assegna_cap($1, $2)', [rossi, '40033']);
  cliente = await vinci('Da Mario', '12345678903');
  altroCliente = await vinci('Bottega Due', '00000000018');
  await t.sql(`update config set email_ufficio_ordini = 'ordini@esempio.it', email_mittente = 'crm@esempio.it'`);
  prodotto = (await t.sql('select id from prodotti order by id limit 1')).rows[0].id;
});
after(async () => { await t?.chiudi(); });

const sconto = (chi, c, s, m = 'Grande cliente') => uno(chi, 'select richiedi_sconto_cliente($1, $2, $3)', [c, s, m]);
const altro = (chi, o, m = 'Dettagli') => uno(chi, 'select richiedi_altro($1, $2)', [o, m]);
const decidi = (id, ok, nota = null, chi = admin) => t.come(chi, 'select decidi_richiesta($1, $2, null, $3)', [id, ok, nota]);
const nuovo = (c) => uno(rossi, 'select nuovo_ordine($1)', [c]);
const riga = (o, s, r = null, pezzi = 1) => uno(rossi, 'select salva_riga($1, $2, $3, $4, $5)', [o, r, prodotto, pezzi, s]);
const daApprovare = async (o) => (await t.sql('select sconti_da_approvare n from ordini_elenco where id = $1', [o])).rows[0].n;
const max = async (c) => (await t.come(admin, 'select sconto_max::float s from clienti_elenco where id = $1', [c])).rows[0].s;

test('richiesta libera: la vede solo chi la fa e l’amministratore, che risponde', async () => {
  await assert.rejects(altro(rossi, ' '), /cosa ti serve/);
  await assert.rejects(altro(rossi, 'x'.repeat(101)), /troppo lungo/);
  await assert.rejects(altro(rossi, 'Campioni', ' '), /dettagli/);
  await assert.rejects(t.anonimo(`select richiedi_altro('x', 'y')`), /permission denied/);
  const id = await altro(rossi, '  Campioni   per fiera ', 'Dieci pezzi');
  assert.equal((await t.come(verdi, 'select 1 from richieste')).rowCount, 0);
  assert.equal((await t.come(logistica, 'select 1 from richieste')).rowCount, 0);
  await assert.rejects(decidi(id, true, null, rossi), /riservata/);
  await decidi(id, true, 'Partono lunedì');
  const q = (await t.come(rossi, 'select dati, stato, nota_decisione from richieste where id = $1', [id])).rows[0];
  assert.deepEqual(q, { dati: { oggetto: 'Campioni per fiera' }, stato: 'approvata', nota_decisione: 'Partono lunedì' });
  await assert.rejects(decidi(id, false), /già stata decisa/);
});

test('sconto maggiore: controlli della richiesta', async () => {
  await assert.rejects(sconto(verdi, cliente, 20), /non è tuo/);
  await assert.rejects(sconto(rossi, cliente, 101), /tra 0 e 100/);
  await assert.rejects(sconto(rossi, cliente, null), /tra 0 e 100/);
  await assert.rejects(sconto(rossi, cliente, 15), /puoi già fare sconti fino al 15%/);
  await assert.rejects(sconto(rossi, cliente, 20, ' '), /motivo/);
  await assert.rejects(t.anonimo('select richiedi_sconto_cliente(1, 20, $1)', ['x']), /permission denied/);
});

test('sconto maggiore: vale per quel cliente e fino a quella percentuale', async () => {
  const bozza = await nuovo(cliente);
  await riga(bozza, 20);
  const troppo = await nuovo(cliente);
  await riga(troppo, 25);
  const altra = await nuovo(altroCliente);
  await riga(altra, 20);

  const no = await sconto(rossi, cliente, 20);
  await assert.rejects(sconto(rossi, cliente, 22), /già una richiesta di sconto/);
  await decidi(no, false, 'Troppo');
  assert.equal(await max(cliente), null);
  assert.equal(await daApprovare(bozza), 1);

  await decidi(await sconto(rossi, cliente, 20), true);
  assert.equal(await max(cliente), 20);
  assert.equal(await daApprovare(bozza), 0, 'vale anche per la bozza già scritta');
  assert.equal(await daApprovare(troppo), 1);
  assert.equal(await daApprovare(altra), 1);

  const o = await nuovo(cliente);
  const r = await riga(o, 20);
  assert.equal(await daApprovare(o), 0);
  const p = await uno(rossi, 'select prepara_invio($1)', [o]);
  await t.sql(`select concludi_invio($1, 'fallito')`, [p.invio]);
  await riga(o, 20.5, r);
  await assert.rejects(uno(rossi, 'select prepara_invio($1)', [o]), /oltre il 15%/);
  // Oltre, resta l'approvazione dell'ordine.
  await decidi(await uno(rossi, 'select richiedi_sconto($1, $2)', [o, 'Solo stavolta']), true);
  assert.equal(await daApprovare(o), 0);
  assert.equal(await max(cliente), 20);

  await assert.rejects(sconto(rossi, cliente, 20), /fino al 20%/);
  await assert.rejects(t.come(rossi, 'update clienti set sconto_max = 90'), /permission denied/);
});

test('lo toglie solo l’amministratore, e poi torna il tetto', async () => {
  await assert.rejects(t.come(rossi, 'select togli_sconto_cliente($1)', [cliente]), /riservata/);
  await t.come(admin, 'select togli_sconto_cliente($1)', [cliente]);
  const o = await nuovo(cliente);
  await riga(o, 20);
  assert.equal(await daApprovare(o), 1);
});

test('sconto e cambio agente dello stesso cliente possono aspettare insieme', async () => {
  const s = await sconto(rossi, cliente, 30);
  const c = await uno(rossi, 'select richiedi_cambio_agente($1, $2)', [cliente, 'Lontano']);
  await assert.rejects(uno(rossi, 'select richiedi_cambio_agente($1, $2)', [cliente, 'Lontano']), /già una richiesta/);
  await t.come(admin, 'select decidi_richiesta($1, true, $2)', [c, verdi]);
  await decidi(s, true);
  assert.equal(await max(cliente), 30);
});

test('eseguire la migrazione una seconda volta non cambia i dati', async () => {
  const foto = async () => (await t.sql(`select (select jsonb_agg(to_jsonb(c) order by id) from clienti c) c,
    (select jsonb_agg(to_jsonb(q) order by id) from richieste q) q`)).rows;
  const prima = await foto();
  await t.sql(readFileSync(migrazione, 'utf8'));
  assert.deepEqual(await foto(), prima);
  await decidi(await altro(rossi, 'Ancora'), false);
});
