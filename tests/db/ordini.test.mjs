// Fase 3: listino, ordini, sconti, invio, blocco dopo l'invio, riaperture.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const migrazioni = ['20261223130000_note_prodotti', '20261223140000_logistica_e_obiettivi']
  .map((f) => new URL(`../../supabase/migrations/${f}.sql`, import.meta.url));

let t;
let admin, rossi, verdi, cliente, classica, mora;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  verdi = await t.creaUtente({ nome: 'Luca Verdi' });
  await t.come(admin, 'select assegna_cap($1, $2)', [rossi, '40033']);
  cliente = (await vinci('Da Mario', '12345678903')).cliente;
  classica = await prodotto('Mortadella Classica', 13);
  mora = await prodotto('Mortadella Mora Mora', 1.2);
});
after(async () => { await t?.chiudi(); });

const uno = async (chi, q, p) => Object.values((await t.come(chi, q, p)).rows[0])[0];
const prodotto = async (nome, peso) =>
  (await t.sql('select id from prodotti where nome = $1 and peso_kg = $2', [nome, peso])).rows[0].id;
async function vinci(nome, piva) {
  const { id } = await uno(rossi, 'select inserisci_opportunita($1)', [JSON.stringify({ nome, cap: '40033' })]);
  const c = await uno(rossi, 'select segna_vinta($1, $2)', [id, JSON.stringify({ ragione_sociale: nome, partita_iva: piva, indirizzo: 'Via Roma 1' })]);
  return { cliente: c, opp: id };
}
const nuovo = (chi = rossi) => uno(chi, 'select nuovo_ordine($1)', [cliente]);
const riga = (chi, o, prod, pezzi, sconto = 0, r = null) => uno(chi, 'select salva_riga($1, $2, $3, $4, $5)', [o, r, prod, pezzi, sconto]);
const ordine = async (id) => (await t.sql('select * from ordini_elenco where id = $1', [id])).rows[0];
const prepara = (chi, o) => uno(chi, 'select prepara_invio($1)', [o]);
const concludi = (i, esito = 'inviato') => t.sql('select concludi_invio($1, $2)', [i, esito]);
const invia = async (chi, o) => { const p = await prepara(chi, o); await concludi(p.invio); return p; };
const decidi = (id, ok, nota = null) => t.come(admin, 'select decidi_richiesta($1, $2, null, $3)', [id, ok, nota]);
const storico = async (chi, o) => (await t.come(chi, 'select testo from eventi_ordine where ordine_id = $1 order by id', [o])).rows.map((r) => r.testo);

describe('Listino', () => {
  test('27 voci, con i prezzi del listino', async () => {
    const { rows } = await t.sql(`select count(*)::int n, count(distinct nome)::int nomi from prodotti`);
    assert.deepEqual(rows[0], { n: 27, nomi: 9 });
    const p = (await t.sql(`select peso_kg::float p, prezzo_kg::float e from prodotti where nome like '%Galliani al Pistacchio' order by id`)).rows;
    assert.deepEqual(p, [{ p: 13, e: 14.5 }, { p: 7, e: 14.5 }, { p: 1.2, e: 15.5 }]);
  });
  test("lo cambia solo l'amministratore", async () => {
    const f = 'select salva_prodotto($1, $2, $3, $4, $5)';
    await assert.rejects(t.come(rossi, f, [classica, 'X', 13, 1, true]), /riservata all'amministratore/);
    await assert.rejects(t.come(rossi, 'update prodotti set prezzo_kg = 1'), /permission denied/);
    await assert.rejects(t.come(admin, f, [null, 'mortadella classica', 7, 16, true]), /già nel listino/);
    await assert.rejects(t.come(admin, f, [null, 'Nuova', 7, 0, true]), /prezzo al kg/);
    assert.equal((await t.come(rossi, 'select * from prodotti')).rowCount, 27);
  });
});

describe('Bozza', () => {
  test("dall'opportunità vinta nasce la bozza con la sede di consegna", async () => {
    const { rows } = await t.come(rossi, 'select * from ordini_elenco where cliente_id = $1', [cliente]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].stato, 'bozza');
    assert.ok(rows[0].opportunita_id);
    assert.equal(rows[0].consegna, 'Da Mario, Via Roma 1, 40033');
  });

  test('imponibile = pezzi × peso × prezzo × (1 − sconto), prezzo copiato', async () => {
    const o = await nuovo();
    await riga(rossi, o, classica, 2);
    const r = await riga(rossi, o, mora, 3, 12.5);
    let e = await ordine(o);
    assert.equal(Number(e.kg), 29.6);
    assert.equal(Number(e.totale), 416 + 85.05);
    await t.come(admin, `select salva_prodotto($1, 'Mortadella Mora Mora', 1.2, 30, true)`, [mora]);
    await riga(rossi, o, mora, 4, 12.5, r);
    e = await ordine(o);
    assert.equal(Number(e.totale), 416 + 113.4, 'resta il prezzo copiato');
    await t.come(admin, `select salva_prodotto($1, 'Mortadella Mora Mora', 1.2, 27, true)`, [mora]);
    await t.come(rossi, 'select togli_riga($1, $2)', [o, r]);
    assert.equal(Number((await ordine(o)).totale), 416);
  });

  test('nota di preparazione: si scrive, resta se manca, si toglie, arriva nell\'email', async () => {
    const o = await nuovo();
    const salva = (r, nota, pezzi = 1, prod = classica) => uno(rossi, 'select salva_riga($1, $2, $3, $4, 0, $5)', [o, r, prod, pezzi, nota]);
    const nota = async (r) => (await t.sql('select nota from righe_ordine where id = $1', [r])).rows[0].nota;
    const r = await salva(null, '  Tagliata a metà ');
    assert.equal(await nota(r), 'Tagliata a metà');
    await riga(rossi, o, classica, 2, 0, r);
    assert.equal(await nota(r), 'Tagliata a metà', 'app non aggiornata: la nota resta');
    await salva(r, 'Sottovuoto', 1, mora);
    assert.equal(await nota(r), 'Sottovuoto', 'anche cambiando prodotto');
    await salva(r, '', 1, mora);
    assert.equal(await nota(r), null);
    await salva(r, 'Sottovuoto', 1, mora);
    await t.sql(`update config set email_ufficio_ordini = 'ordini@esempio.it', email_mittente = 'crm@esempio.it'`);
    const p = await prepara(rossi, o);
    assert.equal(p.contenuto.righe[0].nota, 'Sottovuoto');
    await t.sql('update config set email_ufficio_ordini = null, email_mittente = null');
    await assert.rejects(t.come(verdi, `select salva_riga($1, $2, $3, 1, 0, 'x')`, [o, r, mora]), /non è tuo/);
  });

  test('righe sbagliate rifiutate', async () => {
    const o = await nuovo();
    await assert.rejects(riga(rossi, o, classica, 0), /maggiore di zero/);
    await assert.rejects(riga(rossi, o, classica, 1, 101), /tra 0 e 100/);
    await assert.rejects(riga(rossi, o, null, 1), /Scegli un prodotto/);
    await t.come(admin, `select salva_prodotto($1, 'Mortadella Classica', 13, 16, false)`, [classica]);
    await assert.rejects(riga(rossi, o, classica, 1), /Scegli un prodotto/);
    await t.come(admin, `select salva_prodotto($1, 'Mortadella Classica', 13, 16, true)`, [classica]);
    await assert.rejects(prepara(rossi, o), /Impostazioni/);
    await t.sql(`update config set email_ufficio_ordini = 'ordini@esempio.it', email_mittente = 'crm@esempio.it'`);
    await assert.rejects(prepara(rossi, o), /vuoto/);
    await t.come(rossi, 'select elimina_ordine($1)', [o]);
    assert.equal(await ordine(o), undefined);
  });

  test('un altro agente non vede e non tocca', async () => {
    const o = await nuovo();
    const r = await riga(rossi, o, classica, 1);
    for (const x of ['ordini', 'ordini_elenco', 'righe_ordine', 'eventi_ordine', 'invii_ordine']) {
      assert.equal((await t.come(verdi, `select * from ${x}`)).rowCount, 0, x);
      await assert.rejects(t.anonimo(`select * from ${x}`), /permission denied/);
    }
    await assert.rejects(nuovo(verdi), /non è tuo/);
    await assert.rejects(riga(verdi, o, classica, 1), /non è tuo/);
    await assert.rejects(t.come(verdi, 'select togli_riga($1, $2)', [o, r]), /non è tuo/);
    await assert.rejects(prepara(verdi, o), /non è tuo/);
    await assert.rejects(t.come(verdi, 'select elimina_ordine($1)', [o]), /non è tuo/);
    for (const q of [`update ordini set stato = 'inviato'`, 'delete from righe_ordine', `select concludi_invio(1, 'inviato')`, `select _riapri_ordine(1, 'x')`]) {
      await assert.rejects(t.come(rossi, q), /permission denied/, q);
    }
  });
});

describe('Invio', () => {
  test("inviato solo a email partita; poi l'ordine è bloccato", async () => {
    const o = await nuovo();
    const r = await riga(rossi, o, classica, 2, 15);
    const p = await prepara(rossi, o);
    assert.equal(p.oggetto, 'Nuovo ordine - Da Mario - Marco Rossi');
    assert.equal(p.destinatario, 'ordini@esempio.it');
    assert.equal(p.copia, 'marco.rossi@esempio.it');
    assert.equal(p.contenuto.totale, 353.6);
    assert.equal((await ordine(o)).stato, 'bozza');
    await assert.rejects(prepara(rossi, o), /in corso/, 'doppio tocco');
    await assert.rejects(riga(rossi, o, classica, 9), /in corso/);

    await concludi(p.invio, 'fallito');
    assert.equal((await ordine(o)).stato, 'bozza');
    await invia(rossi, o);
    const e = await ordine(o);
    assert.equal(e.stato, 'inviato');
    assert.ok(e.inviato_il);
    assert.deepEqual(await storico(rossi, o), [
      'Ordine creato', 'Invio non riuscito', 'Ordine inviato a ordini@esempio.it, in copia marco.rossi@esempio.it',
    ]);

    await assert.rejects(riga(rossi, o, classica, 3, 0, r), /già stato inviato/);
    await assert.rejects(t.come(rossi, 'select togli_riga($1, $2)', [o, r]), /già stato inviato/);
    await assert.rejects(t.come(rossi, 'select elimina_ordine($1)', [o]), /già stato inviato/);
    await assert.rejects(prepara(rossi, o), /già stato inviato/);
    await assert.rejects(t.sql('update righe_ordine set pezzi = 1 where id = $1', [r]), /non si modifica/);
  });

  test("un tentativo rimasto a metà si può ripetere e l'esito in ritardo non conta", async () => {
    const o = await nuovo();
    await riga(rossi, o, classica, 1);
    const p = await prepara(rossi, o);
    await t.sql(`update invii_ordine set iniziato_il = now() - interval '3 minutes' where id = $1`, [p.invio]);
    await invia(rossi, o);
    await concludi(p.invio);
    assert.equal((await ordine(o)).n_invii, 1);
  });

  test('richiesta di modifica, riapertura e rettifica', async () => {
    const o = await nuovo();
    const r = await riga(rossi, o, classica, 1);
    await assert.rejects(t.come(rossi, 'select richiedi_modifica_ordine($1, $2)', [o, 'x']), /ordine inviato/);
    await invia(rossi, o);
    await assert.rejects(t.come(rossi, 'select riapri_ordine($1)', [o]), /riservata/);
    const no = await uno(rossi, 'select richiedi_modifica_ordine($1, $2)', [o, 'Cambio idea']);
    await assert.rejects(t.come(rossi, 'select richiedi_modifica_ordine($1, $2)', [o, 'x']), /già una richiesta/);
    await decidi(no, false, 'Già in produzione');
    assert.equal((await ordine(o)).stato, 'inviato');
    const si = await uno(rossi, 'select richiedi_modifica_ordine($1, $2)', [o, 'Ne vuole 3']);
    await decidi(si, true);
    assert.equal((await ordine(o)).stato, 'bozza');
    await riga(rossi, o, classica, 3, 0, r);
    await assert.rejects(t.come(rossi, 'select elimina_ordine($1)', [o]), /non si elimina/);
    const p = await invia(rossi, o);
    assert.equal(p.oggetto, 'Ordine modificato - Da Mario - Marco Rossi');
    assert.equal(p.contenuto.modificato, true);
    assert.equal((await ordine(o)).n_invii, 2);
    assert.ok((await storico(rossi, o)).includes('Modifica non approvata: Già in produzione'));
  });

  test('spedito vuol dire fatturato, e un ordine fatturato non si riapre', async () => {
    const o = await nuovo();
    await riga(rossi, o, classica, 1);
    await assert.rejects(t.come(admin, 'select registra_fattura($1, 100, 110)', [o]), /non è tra quelli da spedire/);
    await invia(rossi, o);
    await assert.rejects(t.come(rossi, 'select registra_fattura($1, 100, 110)', [o]), /riservata/);
    await t.come(admin, 'select registra_fattura($1, 100, 110)', [o]);
    assert.equal((await ordine(o)).stato, 'fatturato');
    await assert.rejects(t.come(admin, 'select riapri_ordine($1)', [o]), /non ancora fatturato/);
    await t.come(admin, 'select annulla_spedizione($1)', [o]);
    assert.equal((await ordine(o)).stato, 'inviato');
    await t.come(admin, 'select riapri_ordine($1)', [o]);
  });
});

describe('Sconti', () => {
  const chiedi = (o, m = 'Grande cliente') => uno(rossi, 'select richiedi_sconto($1, $2)', [o, m]);

  test("15% si invia; 16% aspetta l'approvazione", async () => {
    const o = await nuovo();
    const r = await riga(rossi, o, classica, 5, 16);
    assert.equal((await ordine(o)).sconti_da_approvare, 1);
    await assert.rejects(prepara(rossi, o), /oltre il 15%/);
    const q = await chiedi(o);
    assert.equal(await chiedi(o, 'Aggiornata'), q, 'una sola richiesta, aggiornata');
    await decidi(q, false);
    await assert.rejects(prepara(rossi, o), /oltre il 15%/);
    await decidi(await chiedi(o), true);
    assert.equal((await ordine(o)).sconti_da_approvare, 0);
    await riga(rossi, o, classica, 6, 16, r);
    assert.equal((await ordine(o)).sconti_da_approvare, 0, 'più pezzi: resta approvato');
    await riga(rossi, o, classica, 6, 20, r);
    assert.equal((await ordine(o)).sconti_da_approvare, 1, 'sconto più alto: da approvare');
    await riga(rossi, o, classica, 1, 16, r);
    assert.equal((await ordine(o)).sconti_da_approvare, 1, 'meno pezzi: da approvare');
    await riga(rossi, o, classica, 1, 15, r);
    await invia(rossi, o);
    assert.equal((await ordine(o)).stato, 'inviato');
  });

  test("lo sconto scritto o inviato dall'amministratore è approvato", async () => {
    const o = await nuovo();
    await riga(admin, o, classica, 1, 30);
    assert.equal((await ordine(o)).sconti_da_approvare, 0);
    await riga(rossi, o, mora, 1, 30);
    const q = await chiedi(o);
    await invia(admin, o);
    assert.equal((await ordine(o)).stato, 'inviato');
    assert.notEqual((await t.sql('select stato from richieste where id = $1', [q])).rows[0].stato, 'in_attesa');
  });
});

test('cambio agente: passano le bozze, non gli ordini già inviati', async () => {
  const { cliente: c } = await vinci('Bottega Due', '00000000018');
  const bozza = (await t.sql('select id from ordini where cliente_id = $1', [c])).rows[0].id;
  const inviato = await uno(rossi, 'select nuovo_ordine($1)', [c]);
  await riga(rossi, inviato, classica, 1);
  await invia(rossi, inviato);
  await t.come(admin, 'select cambia_agente_cliente($1, $2)', [c, verdi]);
  assert.equal((await ordine(bozza)).agente_id, verdi);
  assert.equal((await ordine(inviato)).agente_id, rossi);
  assert.equal((await t.come(rossi, 'select ragione_sociale from ordini_elenco where id = $1', [inviato])).rows[0].ragione_sociale, 'Bottega Due');
});

test('nessuna funzione aperta ai visitatori; tutto in audit_log; migrazione ripetibile', async () => {
  const { rows } = await t.sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`);
  assert.deepEqual(rows, []);
  const tab = (await t.sql('select distinct tabella from audit_log')).rows.map((r) => r.tabella);
  for (const x of ['prodotti', 'ordini', 'righe_ordine']) assert.ok(tab.includes(x), x);
  const foto = async () => Promise.all(['prodotti', 'ordini', 'righe_ordine', 'eventi_ordine', 'invii_ordine', 'richieste', 'config'].map(async (x) =>
    (await t.sql(`select md5(string_agg(x::text, '' order by x::text)) h from ${x} x`)).rows[0].h));
  const prima = await foto();
  for (const m of migrazioni) await t.sql(readFileSync(m, 'utf8'));
  assert.deepEqual(await foto(), prima);
});
