// Dati sugli ordini di ogni cliente e lavoro di ogni agente.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const migrazione = new URL('../../supabase/migrations/20261223120000_clienti_e_agenti.sql', import.meta.url);
let t;
let admin, rossi, verdi, prodotto;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  verdi = await t.creaUtente({ nome: 'Luca Verdi' });
  await t.come(admin, 'select assegna_cap($1, $2)', [rossi, '40033']);
  await t.sql(`update config set email_ufficio_ordini = 'ordini@esempio.it', email_mittente = 'crm@esempio.it'`);
  // Mortadella Classica 13 kg a 16 €/kg: 208 € a pezzo.
  prodotto = (await t.sql(`select id from prodotti where nome = 'Mortadella Classica' and peso_kg = 13`)).rows[0].id;
});
after(async () => { await t?.chiudi(); });

const uno = async (chi, q, p) => Object.values((await t.come(chi, q, p)).rows[0])[0];
async function nuovoCliente(nome, piva) {
  const { id } = await uno(rossi, 'select inserisci_opportunita($1)', [JSON.stringify({ nome, cap: '40033' })]);
  return uno(rossi, 'select segna_vinta($1, $2)', [id, JSON.stringify({ ragione_sociale: nome, partita_iva: piva, indirizzo: 'Via Roma 1' })]);
}
/** Prepara e invia; "quando" è la data dell'invio. */
async function invia(o, quando) {
  const { invio } = await uno(rossi, 'select prepara_invio($1)', [o]);
  await t.sql(`select concludi_invio($1, 'inviato')`, [invio]);
  await t.sql('update invii_ordine set concluso_il = $2 where id = $1', [invio, quando]);
  await t.sql('update ordini set inviato_il = $2 where id = $1', [o, quando]);
}
async function ordina(cliente, pezzi, quando) {
  const o = await uno(rossi, 'select nuovo_ordine($1)', [cliente]);
  await t.come(rossi, 'select salva_riga($1, null, $2, $3)', [o, prodotto, pezzi]);
  if (quando) await invia(o, quando);
  return o;
}
const dati = async (chi, cliente) =>
  (await t.come(chi, `select n_ordini n, ultimo_ordine::text ultimo, ordine_medio::float medio, giorni_riacquisto::float giorni
    from clienti_elenco where id = $1`, [cliente])).rows[0];
const lavoro = async (chi, id, dal = null) =>
  (await t.come(admin, 'select * from lavoro_agenti($1)', [dal])).rows.find((r) => r.agente_id === id);

test('ultimo ordine, ordine medio e riacquisto: solo ordini inviati', async () => {
  const c = await nuovoCliente('Da Mario', '12345678903');
  assert.deepEqual(await dati(rossi, c), { n: 0, ultimo: null, medio: null, giorni: null }, 'la bozza non conta');
  await ordina(c, 1, '2026-01-01T10:00:00Z');
  assert.deepEqual(await dati(rossi, c), { n: 1, ultimo: '2026-01-01', medio: 208, giorni: null }, 'riacquisto solo dal secondo');
  await ordina(c, 2, '2026-01-11T10:00:00Z');
  // Le 23:30 UTC del 30 sono già il 31 in Italia.
  await ordina(c, 3, '2026-01-30T23:30:00Z');
  await ordina(c, 9);
  assert.deepEqual(await dati(rossi, c), { n: 3, ultimo: '2026-01-31', medio: 416, giorni: 15 });
  await ordina(c, 2, '2026-01-31T09:00:00Z');
  assert.deepEqual(await dati(rossi, c), { n: 4, ultimo: '2026-01-31', medio: 416, giorni: 15 }, 'stesso giorno: un solo acquisto');
});

test('un ordine riaperto non conta finché non riparte, poi conta una volta con la prima data', async () => {
  const c = await nuovoCliente('Bottega Due', '00000000018');
  await ordina(c, 1, '2026-02-01T10:00:00Z');
  const o = await ordina(c, 1, '2026-02-11T10:00:00Z');
  await t.come(admin, 'select riapri_ordine($1)', [o]);
  assert.equal((await dati(rossi, c)).n, 1);
  await t.come(rossi, 'select salva_riga($1, null, $2, 2)', [o, prodotto]);
  await invia(o, '2026-02-20T10:00:00Z');
  assert.deepEqual(await dati(rossi, c), { n: 2, ultimo: '2026-02-11', medio: 416, giorni: 10 });
});

test('si ordina e si filtra per ogni dato', async () => {
  const nomi = async (coda) => (await t.come(admin, `select ragione_sociale n from clienti_elenco ${coda}`)).rows.map((r) => r.n);
  assert.deepEqual(await nomi('where giorni_riacquisto >= 12'), ['Da Mario']);
  assert.deepEqual(await nomi(`where ultimo_ordine <= '2026-02-01'`), ['Da Mario']);
  assert.deepEqual(await nomi('where ordine_medio >= 416 order by ultimo_ordine desc'), ['Bottega Due', 'Da Mario']);
});

test('lavoro degli agenti, con e senza periodo', async () => {
  const { id } = await uno(rossi, 'select inserisci_opportunita($1)', [JSON.stringify({ nome: 'Aperta', cap: '40033', volume_stimato_kg: '80' })]);
  await t.come(rossi, `select registra_azione($1, 'visita', 'Assaggio')`, [id]);
  const r = await lavoro(admin, rossi);
  assert.equal(r.opportunita_in_corso, 1);
  assert.equal(Number(r.volume_kg), 80);
  assert.equal(r.azioni, 1);
  assert.ok(r.ultima_azione);
  assert.equal(r.vinte, 2);
  assert.equal(r.clienti, 2);
  assert.equal(r.ordini, 6);
  assert.equal(Number(r.totale), 8 * 208 + 4 * 208);
  assert.equal(Number(r.ordine_medio), 416);
  const feb = await lavoro(admin, rossi, '2026-02-05');
  assert.equal(feb.ordini, 1);
  assert.equal(Number(feb.totale), 624);
  assert.equal(feb.opportunita_in_corso, 1, 'le opportunità in corso non dipendono dal periodo');
  const v = await lavoro(admin, verdi);
  assert.deepEqual([v.opportunita_in_corso, v.clienti, v.ordini, Number(v.totale), v.ordine_medio], [0, 0, 0, 0, null]);
  assert.equal(await lavoro(admin, admin), undefined, 'chi non vende non compare');
  const el = (await t.come(admin, 'select * from ordini_inviati_agente($1, $2)', [rossi, '2026-02-05'])).rows;
  assert.equal(el.length, 1);
  assert.equal(Number(el[0].totale), 624);
});

test('ogni agente vede solo i dati dei propri clienti', async () => {
  const c = (await t.sql(`select id from clienti where ragione_sociale = 'Da Mario'`)).rows[0].id;
  assert.equal((await t.come(verdi, 'select * from clienti_elenco')).rowCount, 0);
  assert.equal(await uno(verdi, 'select n_ordini from _dati_ordini_cliente($1)', [c]), 0);
  await assert.rejects(t.come(rossi, 'select * from lavoro_agenti()'), /riservata/);
  await assert.rejects(t.come(rossi, 'select * from ordini_inviati_agente($1)', [rossi]), /riservata/);
  await assert.rejects(t.come(admin, 'select * from lavoro_agenti()', [], { aal: 'aal1' }), /riservata/);
  await assert.rejects(t.come(rossi, 'select * from _ordini_inviati'), /permission denied/);
  for (const q of ['clienti_elenco', '_ordini_inviati', 'lavoro_agenti()', '_dati_ordini_cliente(1)']) {
    await assert.rejects(t.anonimo(`select * from ${q}`), /permission denied/, q);
  }
});

test('chi segue il cliente ne corregge i dati; le bozze si aggiornano, gli ordini inviati no', async () => {
  const f = 'select modifica_cliente($1, $2)';
  const c = await nuovoCliente('Sbaliato', '00000000026');
  const sede = (await t.sql('select id from sedi_cliente where cliente_id = $1', [c])).rows[0].id;
  const inviato = await ordina(c, 1, '2026-03-01T10:00:00Z');
  const { id: opp } = await uno(rossi, 'select inserisci_opportunita($1)', [JSON.stringify({ nome: 'Seconda sede', cap: '40033', partita_iva: '00000000026' })]);
  const giusti = { ragione_sociale: ' Sbagliato  Srl ', partita_iva: 'IT 00000000034', sedi: [{ id: sede, nome: 'Negozio', indirizzo: 'Via Po 2', cap: '20121', comune: 'Milano', provincia: 'mi' }] };

  await assert.rejects(t.come(verdi, f, [c, JSON.stringify(giusti)]), /non è tuo/);
  await assert.rejects(t.anonimo(f, [c, JSON.stringify(giusti)]), /permission denied/);
  await assert.rejects(t.come(rossi, 'update clienti set ragione_sociale = $1', ['X']), /permission denied/);
  await assert.rejects(t.come(rossi, f, [c, JSON.stringify({ ...giusti, partita_iva: '12345678903' })]), /già di un altro cliente/);
  await assert.rejects(t.come(rossi, f, [c, JSON.stringify({ ...giusti, partita_iva: '12345678900' })]), /non è corretta/);
  await assert.rejects(t.come(rossi, f, [c, JSON.stringify({ ...giusti, ragione_sociale: ' ' })]), /ragione sociale/);
  await assert.rejects(t.come(rossi, f, [c, JSON.stringify({ ...giusti, sedi: [{ ...giusti.sedi[0], cap: '12' }] })]), /5 cifre/);
  const altra = (await t.sql('select id from sedi_cliente where cliente_id <> $1 limit 1', [c])).rows[0].id;
  await assert.rejects(t.come(rossi, f, [c, JSON.stringify({ ...giusti, sedi: [{ ...giusti.sedi[0], id: altra }] })]), /non c'è più/);
  assert.equal((await t.sql('select ragione_sociale r from clienti where id = $1', [c])).rows[0].r, 'Sbaliato', 'un errore non lascia modifiche a metà');

  await t.come(rossi, f, [c, JSON.stringify(giusti)]);
  assert.deepEqual((await t.sql('select ragione_sociale r, partita_iva p from clienti where id = $1', [c])).rows[0], { r: 'Sbagliato Srl', p: '00000000034' });
  assert.deepEqual((await t.sql('select nome, indirizzo, cap, comune, provincia, principale from sedi_cliente where id = $1', [sede])).rows[0],
    { nome: 'Negozio', indirizzo: 'Via Po 2', cap: '20121', comune: 'Milano', provincia: 'MI', principale: true });
  const ordini = (await t.sql('select id, ragione_sociale r, partita_iva p, consegna from ordini where cliente_id = $1 order by id', [c])).rows;
  assert.deepEqual([ordini[0].r, ordini[0].p, ordini[0].consegna], ['Sbagliato Srl', '00000000034', 'Negozio, Via Po 2, 20121 Milano (MI)']);
  const spedito = ordini.find((o) => o.id === inviato);
  assert.deepEqual([spedito.r, spedito.p], ['Sbaliato', '00000000026']);
  assert.equal((await t.sql('select partita_iva p from opportunita where id = $1', [opp])).rows[0].p, '00000000034');
  assert.equal((await t.sql(`select count(*)::int n from audit_log where tabella = 'clienti' and azione = 'UPDATE' and utente_id = $1 and record_id = $2`, [rossi, String(c)])).rows[0].n, 1);

  await t.come(admin, f, [c, JSON.stringify({ ...giusti, ragione_sociale: 'Corretto dal titolare', sedi: [] })]);
  assert.equal((await t.come(rossi, 'select ragione_sociale r from clienti_elenco where id = $1', [c])).rows[0].r, 'Corretto dal titolare');
});

test('se il cliente cambia agente, il nuovo vede lo storico; gli ordini restano a chi li ha fatti', async () => {
  const c = (await t.sql(`select id from clienti where ragione_sociale = 'Da Mario'`)).rows[0].id;
  await t.come(admin, 'select cambia_agente_cliente($1, $2)', [c, verdi]);
  assert.equal((await dati(verdi, c)).n, 4);
  assert.equal(await dati(rossi, c), undefined);
  assert.equal((await lavoro(admin, rossi)).ordini, 7);
  assert.equal((await lavoro(admin, verdi)).ordini, 0);
  assert.equal((await lavoro(admin, verdi)).clienti, 1);
});

test('migrazione ripetibile', async () => {
  await t.sql(readFileSync(migrazione, 'utf8'));
  assert.equal((await t.come(admin, 'select * from clienti_elenco')).rowCount, 3);
});
