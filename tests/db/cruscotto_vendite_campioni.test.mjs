// Campioni con il loro esito, vendite per prodotto e zona, cruscotto dell'amministratore.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const CLASSICA = 'Mortadella Classica', MORA = 'Mortadella Mora Mora', ROSA = 'Salame Rosa Antica Tradizione';
const quantita = new URL('../../supabase/migrations/20261228100000_quantita_campioni.sql', import.meta.url);
let t, admin, rossi, verdi, logistica;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  verdi = await t.creaUtente({ nome: 'Luca Verdi' });
  logistica = await t.creaUtente({ nome: 'Magazzino', ruolo: 'logistica' });
  for (const a of [rossi, verdi]) for (const c of ['40033', '41012']) await t.come(admin, 'select assegna_cap($1, $2)', [a, c]);
  await t.sql(`update config set email_ufficio_ordini = 'ordini@esempio.it', email_mittente = 'crm@esempio.it'`);
});
after(async () => { await t?.chiudi(); });

const uno = async (chi, q, p) => Object.values((await t.come(chi, q, p)).rows[0])[0];
const tra = async (n) => (await t.sql('select (_oggi() + $1::int)::text g', [n])).rows[0].g;
const PIVE = ['00000000018', '00000000026', '00000000034', '00000000042', '00000000059', '00000000067', '00000000075'];
const BO = { cap: '40033', comune: 'Casalecchio di Reno', provincia: 'BO' };
const MO = { cap: '41012', comune: 'Carpi', provincia: 'MO' };
const nuovaOpp = async (chi, nome, luogo = BO) => (await uno(chi, 'select inserisci_opportunita($1)', [JSON.stringify({ nome, ...luogo })])).id;
const vinci = (chi, opp, nome, luogo = BO, piva = PIVE.shift()) =>
  uno(chi, 'select segna_vinta($1, $2)', [opp, JSON.stringify({ ragione_sociale: nome, partita_iva: piva, ...luogo })]);
const campioni = (chi, { opp = null, cliente = null, prodotti = [CLASSICA], giorniFa = 0, passo = null }) =>
  uno(chi, 'select registra_campioni($1, $2, $3, _oggi() - $4::int, $5, $6)', [opp, cliente, prodotti, giorniFa, 'Assaggio al banco', passo]);
async function ordina(chi, cliente, righe, giorniFa = 0) {
  const bozza = (await t.sql(`select id from ordini where cliente_id = $1 and stato = 'bozza'`, [cliente])).rows[0]?.id;
  const o = bozza ?? await uno(chi, 'select nuovo_ordine($1)', [cliente]);
  for (const [nome, peso, pezzi] of righe) {
    await t.come(chi, 'select salva_riga($1, null, (select id from prodotti where nome = $2 and peso_kg = $3), $4)', [o, nome, peso, pezzi]);
  }
  const { invio } = await uno(chi, 'select prepara_invio($1)', [o]);
  await t.sql(`select concludi_invio($1, 'inviato')`, [invio]);
  await t.sql(`update invii_ordine set concluso_il = now() - make_interval(days => $2) where id = $1`, [invio, giorniFa]);
  return o;
}
const elenco = async (chi, extra = {}) => (await t.come(chi, 'select * from campioni_elenco($1, null, $2, $3)', [extra.agente ?? null, extra.opp ?? null, extra.cliente ?? null])).rows;
const riepilogo = (chi, agente = null) => uno(chi, 'select campioni_riepilogo($1)', [agente]);
const vendite = (chi, { agente = null, dal = null, provincia = null } = {}) => uno(chi, 'select vendite_prodotti($1, $2, $3)', [agente, dal, provincia]);

let gino, oppGino;
test('i campioni di un’opportunità diventano ordine quando il nuovo cliente ordina', async () => {
  oppGino = await nuovaOpp(rossi, 'Da Gino');
  await t.come(rossi, 'select promemoria_opportunita($1, _oggi(), $2)', [oppGino, 'Portare i campioni']);
  await campioni(rossi, { opp: oppGino, prodotti: [MORA, ROSA], giorniFa: 3 });
  assert.equal((await t.sql('select testo from promemoria')).rows[0].testo, 'Portare i campioni', 'campioni di prima del promemoria: resta');
  await t.sql('delete from campioni');
  await campioni(rossi, { opp: oppGino, prodotti: [MORA, ROSA, MORA.toUpperCase()], passo: await tra(7) });
  assert.equal((await t.sql('select testo from promemoria')).rows[0].testo, 'Sentire com\'è andato l\'assaggio');
  let [c] = await elenco(rossi);
  assert.deepEqual([c.nome, c.prodotti, c.ordine_id, c.persa], ['Da Gino', [MORA, ROSA], null, false]);
  const ev = (await t.come(rossi, `select note from azioni where opportunita_id = $1 order by id desc limit 1`, [oppGino])).rows[0].note;
  assert.equal(ev, `Campioni dati: ${MORA}, ${ROSA}. Assaggio al banco`);

  gino = await vinci(rossi, oppGino, 'Da Gino');
  assert.equal((await elenco(rossi))[0].ordine_id, null, 'la bozza non conta');
  const o = await ordina(rossi, gino, [[CLASSICA, 13, 2]]);
  [c] = await elenco(rossi, { cliente: gino });
  assert.equal(c.ordine_id, o, 'vale anche se compra altro');
  assert.deepEqual(await riepilogo(rossi), {
    consegne: 1, campioni: 2, kg: 0.6, attivita: 1, ordinato: 1,
    prodotti: [{ nome: MORA, attivita: 1, comprato: 0, kg: 0.3 }, { nome: ROSA, attivita: 1, comprato: 0, kg: 0.3 }],
  });
  await assert.rejects(campioni(rossi, { opp: oppGino }), /ancora aperta, o sul cliente/);
});

test('per chi è già cliente serve un ordine con un prodotto assaggiato', async () => {
  await campioni(rossi, { cliente: gino, prodotti: [MORA] });
  await ordina(rossi, gino, [[CLASSICA, 7, 1]]);
  const suo = async () => (await elenco(rossi)).find((c) => c.cliente_id === gino);
  assert.equal((await suo()).ordine_id, null);
  const o = await ordina(rossi, gino, [[MORA, 1.2, 5]]);
  assert.equal((await suo()).ordine_id, o);
  const r = await riepilogo(rossi);
  assert.deepEqual([r.consegne, r.attivita, r.ordinato], [2, 1, 1], 'la stessa attività conta una volta');
  assert.deepEqual(r.prodotti.find((p) => p.nome === MORA), { nome: MORA, attivita: 1, comprato: 1, kg: 0.6 }, 'i kg contano ogni consegna');
  assert.deepEqual([r.campioni, r.kg], [3, 0.9]);
  assert.deepEqual((await elenco(rossi)).map((c) => Number(c.kg)), [0.3, 0.6]);
  // Un ordine riaperto non conta finché non riparte.
  await t.come(admin, 'select riapri_ordine($1)', [o]);
  assert.equal((await suo()).ordine_id, null);
  const { invio } = await uno(rossi, 'select prepara_invio($1)', [o]);
  await t.sql(`select concludi_invio($1, 'inviato')`, [invio]);
});

test('sede nuova di un cliente: gli ordini delle altre sedi non contano', async () => {
  const opp = await nuovaOpp(rossi, 'Da Gino Carpi', MO);
  await campioni(rossi, { opp });
  await vinci(rossi, opp, 'Da Gino', MO, '00000000018');
  const altra = await uno(rossi, 'select nuovo_ordine($1, (select id from sedi_cliente where cliente_id = $1 and principale))', [gino]);
  await t.come(rossi, 'select salva_riga($1, null, (select id from prodotti where nome = $2 and peso_kg = 13), 1)', [altra, CLASSICA]);
  const { invio } = await uno(rossi, 'select prepara_invio($1)', [altra]);
  await t.sql(`select concludi_invio($1, 'inviato')`, [invio]);
  assert.equal((await elenco(rossi, { opp }))[0].ordine_id, null);
  const o = await ordina(rossi, gino, [[ROSA, 7, 3]]);
  assert.equal((await elenco(rossi, { opp }))[0].ordine_id, o);
});

test('regole della registrazione', async () => {
  await assert.rejects(campioni(rossi, { cliente: gino, prodotti: [] }), /almeno un prodotto/);
  await assert.rejects(campioni(rossi, { cliente: gino, prodotti: ['Prosciutto'] }), /non è più nel listino/);
  await assert.rejects(campioni(rossi, { cliente: gino, giorniFa: -1 }), /nel futuro/);
  await assert.rejects(campioni(rossi, {}), /a chi hai dato/);
  await assert.rejects(campioni(verdi, { cliente: gino }), /non è tuo/);
  await assert.rejects(campioni(logistica, { cliente: gino }), /non è tuo|non permessa/);
  const id = await campioni(rossi, { cliente: gino, prodotti: [ROSA] });
  await assert.rejects(t.come(verdi, 'select togli_campioni($1)', [id]), /non è tuo/);
  await t.come(rossi, 'select togli_campioni($1)', [id]);
  await t.come(rossi, 'select togli_campioni($1)', [id]);
  assert.equal((await elenco(rossi)).some((c) => c.id === id), false);
  assert.match((await t.sql('select note from azioni order by id desc limit 1')).rows[0].note, /^Tolti i campioni del/);
});

test('vendite per prodotto, provincia e comune', async () => {
  const opp = await nuovaOpp(verdi, 'Enoteca Verdi', MO);
  const enoteca = await vinci(verdi, opp, 'Enoteca Verdi', MO);
  await ordina(verdi, enoteca, [[MORA, 13, 4], [MORA, 1.2, 10]], 100);
  const tutte = await vendite(admin);
  assert.deepEqual(tutte.province.map((p) => [p.zona, Number(p.kg), p.clienti]), [['MO', 85, 2], ['BO', 52, 1]]);
  const mora = tutte.prodotti.find((p) => p.nome === MORA);
  assert.deepEqual([Number(mora.kg), mora.clienti, mora.formati.map((f) => [Number(f.peso_kg), f.pezzi])], [70, 2, [[13, 4], [1.2, 15]]]);
  assert.equal(tutte.non_venduti.length, 6);
  assert.deepEqual(tutte.comuni, []);

  const bo = await vendite(admin, { provincia: 'BO' });
  assert.deepEqual(bo.prodotti.map((p) => p.nome), [CLASSICA, MORA]);
  assert.deepEqual(bo.comuni.map((c) => [c.zona, c.migliori[0].nome]), [['Casalecchio di Reno', CLASSICA]]);
  assert.equal(bo.province.length, 2, 'l’elenco delle province resta intero');

  assert.equal((await vendite(admin, { dal: await tra(-90) })).province.find((p) => p.zona === 'MO').clienti, 1);
  assert.deepEqual((await vendite(admin, { agente: verdi })).province.map((p) => p.zona), ['MO']);
  assert.deepEqual((await vendite(verdi)).province.map((p) => Number(p.kg)), [64]);
  await assert.rejects(vendite(verdi, { agente: rossi }), /solo i tuoi dati/);
  await assert.rejects(vendite(logistica), /solo i tuoi dati/);
});

test('cosa un cliente ha comprato, assaggiato e non ancora provato', async () => {
  await campioni(rossi, { cliente: gino, prodotti: ['Mortadella Simona al Pistacchio'] });
  const r = (await t.come(rossi, 'select * from prodotti_cliente($1)', [gino])).rows;
  assert.equal(r.length, 9);
  assert.deepEqual(r.filter((p) => p.ordini > 0).map((p) => p.nome), [CLASSICA, ROSA, MORA]);
  assert.ok(r.find((p) => p.nome === 'Mortadella Simona al Pistacchio').assaggiato_il);
  assert.ok(r.find((p) => p.nome === ROSA).assaggiato_il, 'anche dai campioni dell’opportunità');
  await assert.rejects(t.come(verdi, 'select * from prodotti_cliente($1)', [gino]), /non è tuo/);
});

test('cruscotto: solo l’amministratore, solo il mese scelto', async () => {
  const persa = await nuovaOpp(verdi, 'Persa ora');
  await t.come(verdi, 'select segna_persa($1, $2)', [persa, 'Prezzo troppo alto']);
  const vecchia = await nuovaOpp(verdi, 'Persa prima');
  await t.come(verdi, 'select segna_persa($1, $2)', [vecchia, 'Non risponde']);
  await t.sql(`update opportunita set chiusa_il = chiusa_il - interval '2 months' where id = $1`, [vecchia]);
  const d = await uno(admin, 'select cruscotto()');
  assert.deepEqual(d.perse.map((o) => [o.nome, o.agente, o.motivo]), [['Persa ora', 'Luca Verdi', 'Prezzo troppo alto']]);
  assert.equal(d.vinte.length, 3);
  assert.deepEqual(d.nuovi.map((c) => c.nome).sort(), ['Da Gino', 'Enoteca Verdi']);
  const prima = await uno(admin, `select cruscotto((_oggi() - interval '2 months')::date)`);
  assert.deepEqual(prima.perse.map((o) => o.nome), ['Persa prima']);
  for (const chi of [rossi, logistica]) await assert.rejects(t.come(chi, 'select cruscotto()'), /amministratore/);
  await assert.rejects(t.come(admin, 'select cruscotto()', [], { aal: 'aal1' }), /amministratore|verifica/);
});

test('i campioni seguono il cliente; tabelle e funzioni interne chiuse', async () => {
  assert.equal((await elenco(verdi)).length, 0);
  assert.equal((await elenco(admin)).length, 4);
  assert.equal((await elenco(admin, { agente: verdi })).length, 0);
  await assert.rejects(elenco(rossi, { agente: verdi }), /solo i tuoi dati/);
  await t.come(admin, 'select cambia_agente_cliente($1, $2)', [gino, verdi]);
  assert.equal((await elenco(verdi)).length, 2, 'quelli dati al cliente');
  assert.equal((await elenco(rossi)).length, 2, 'quelli delle opportunità restano a chi le ha vinte');
  for (const q of ['select * from campioni', 'select * from campioni_prodotti', 'delete from campioni', 'select * from _campioni_visibili(null, null)', 'select * from _ordini_dopo_campione(1)']) {
    await assert.rejects(t.come(rossi, q), /permission denied/);
  }
  await assert.rejects(t.anonimo('select campioni_riepilogo()'), /permission denied/);
});

test('migrazione ripetibile, con i campioni al loro posto', async () => {
  const conta = async () => (await t.sql('select (select count(*) from campioni) a, (select count(*) from campioni_prodotti) b')).rows[0];
  const prima = await conta();
  // Come sul database vero: la quantità arriva dopo, quando i campioni ci sono già.
  await t.sql('alter table campioni_prodotti drop column peso_kg');
  for (let i = 0; i < 2; i++) await t.sql(readFileSync(quantita, 'utf8'));
  assert.equal((await t.sql('select bool_and(peso_kg = 0.3) ok from campioni_prodotti')).rows[0].ok, true);
  assert.deepEqual(await conta(), prima);
});
