// Ruolo logistica, correzioni degli ordini inviati, fatturato e obiettivi.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { creaDatabase } from './helpers.mjs';

let t;
let admin, rossi, verdi, log, cliente, classica, mora;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  verdi = await t.creaUtente({ nome: 'Luca Verdi' });
  log = await t.creaUtente({ nome: 'Magazzino', ruolo: 'logistica' });
  await t.come(admin, 'select assegna_cap($1, $2)', [rossi, '40033']);
  await t.sql(`update config set email_ufficio_ordini = 'ordini@esempio.it', email_mittente = 'crm@esempio.it'`);
  const { id } = await uno(rossi, 'select inserisci_opportunita($1)', [JSON.stringify({ nome: 'Da Mario', cap: '40033' })]);
  cliente = await uno(rossi, 'select segna_vinta($1, $2)', [id, JSON.stringify({ ragione_sociale: 'Da Mario', partita_iva: '12345678903', indirizzo: 'Via Roma 1' })]);
  classica = await prodotto('Mortadella Classica', 13);
  mora = await prodotto('Mortadella Mora Mora', 1.2);
});
after(async () => { await t?.chiudi(); });

const uno = async (chi, q, p, o) => Object.values((await t.come(chi, q, p, o)).rows[0])[0];
const prodotto = async (nome, peso) => (await t.sql('select id from prodotti where nome = $1 and peso_kg = $2', [nome, peso])).rows[0].id;
const riga = (chi, o, prod, pezzi, sconto = 0, r = null, nota = null) =>
  uno(chi, 'select salva_riga($1, $2, $3, $4, $5, $6)', [o, r, prod, pezzi, sconto, nota]);
const ordine = async (id) => (await t.sql('select * from ordini_elenco where id = $1', [id])).rows[0];
const storico = async (chi, o) => (await t.come(chi, 'select testo, autore_nome from eventi_ordine where ordine_id = $1 order by id', [o])).rows;
const invia = async (chi, o) => {
  const { invio } = await uno(chi, 'select prepara_invio($1)', [o]);
  await t.sql(`select concludi_invio($1, 'inviato')`, [invio]);
};
async function inviato(pezzi = 2, sconto = 0, chi = rossi) {
  const o = await uno(rossi, 'select nuovo_ordine($1)', [cliente]);
  const r = await riga(chi, o, classica, pezzi, sconto);
  await invia(chi, o);
  return { o, r };
}
const fattura = (chi, o, imponibile, quando = null, totale = imponibile && Math.round(imponibile * 110) / 100) =>
  t.come(chi, 'select registra_fattura($1, $2, $3, $4)', [o, imponibile, totale, quando]);
const fatturato = async (chi, id, mese = null) => {
  const r = (await t.come(chi, 'select * from fatturato_agenti($1)', [mese])).rows.find((x) => x.agente_id === id);
  return r && [Number(r.mese), Number(r.anno), r.obiettivo_mese && Number(r.obiettivo_mese), r.obiettivo_anno && Number(r.obiettivo_anno)];
};
/** Un giorno (AAAA-MM-GG) nel passato recente, in Italia. */
const giorno = async (espr) => (await t.sql(`select (${espr})::date::text d from (select (now() at time zone 'Europe/Rome')::date as oggi) x`)).rows[0].d;

describe('Cosa vede la logistica', () => {
  test('solo gli ordini inviati, con righe, storico e nome dell\'agente', async () => {
    const bozza = await uno(rossi, 'select nuovo_ordine($1)', [cliente]);
    await riga(rossi, bozza, classica, 1);
    const { o } = await inviato();
    const { rows } = await t.come(log, 'select id, agente_nome, totale::float from ordini_elenco');
    assert.deepEqual(rows, [{ id: o, agente_nome: 'Marco Rossi', totale: 416 }]);
    assert.equal((await t.come(log, 'select * from ordini')).rowCount, 1);
    assert.equal((await t.come(log, 'select * from righe_ordine')).rowCount, 1);
    assert.equal((await t.come(log, 'select distinct ordine_id from eventi_ordine')).rowCount, 1);
    await t.come(admin, 'select riapri_ordine($1)', [o]);
    assert.equal((await t.come(log, 'select * from ordini_elenco')).rowCount, 0, 'un ordine riaperto non si spedisce');
    await invia(rossi, o);
    assert.equal((await t.come(log, 'select * from ordini_elenco')).rowCount, 1);
  });

  test('nient\'altro: ogni altra tabella è vuota o contiene solo dati generali', async () => {
    await t.come(rossi, `select richiedi_cap('40100', 'prova')`).catch(() => {});
    const { rows } = await t.sql(`select c.relname n from pg_class c where c.relnamespace = 'public'::regnamespace
      and c.relkind in ('r', 'v') and has_table_privilege('authenticated', c.oid, 'select') order by 1`);
    const visibili = [];
    for (const { n } of rows) if ((await t.come(log, `select 1 from ${n} limit 1`)).rowCount) visibili.push(n);
    assert.deepEqual(visibili, ['cap_generici', 'config', 'eventi_ordine', 'ordini', 'ordini_elenco', 'prodotti', 'profili', 'righe_ordine', 'tipologie']);
    assert.deepEqual((await t.come(log, 'select id from profili')).rows, [{ id: log }]);
    assert.equal((await t.come(log, 'select * from fatturato_agenti()')).rowCount, 0);
  });

  test('non fa il lavoro degli agenti né dell\'amministratore', async () => {
    const { o } = await inviato();
    for (const [q, p] of [
      ['select nuovo_ordine($1)', [cliente]],
      ['select prepara_invio($1)', [o]],
      ['select elimina_ordine($1)', [o]],
      ['select riapri_ordine($1)', [o]],
      ['select richiedi_modifica_ordine($1, $2)', [o, 'x']],
      ['select inserisci_opportunita($1)', [JSON.stringify({ nome: 'X', cap: '40033' })]],
      ['select salva_obiettivi($1, 2026, 1, 1)', [rossi]],
      ['select lavoro_agenti()', []],
      [`update ordini set fattura_imponibile = 1`, []],
      [`update righe_ordine set pezzi = 1`, []],
      [`insert into obiettivi (agente_id, anno) values ($1, 2026)`, [rossi]],
    ]) await assert.rejects(t.come(log, q, p), /permess|riservata|permission denied/, q);
    assert.equal((await t.come(log, `update profili set ruolo = 'amministratore'`)).rowCount, 0);
  });

  test('un account disattivato non vede e non fa nulla', async () => {
    const { o } = await inviato();
    await t.come(admin, 'update profili set attivo = false where id = $1', [log]);
    assert.equal((await t.come(log, 'select * from ordini_elenco')).rowCount, 0);
    await assert.rejects(fattura(log, o, 10), /riservata/);
    await t.come(admin, 'update profili set attivo = true where id = $1', [log]);
  });

  test('l\'amministratore crea la logistica, anche partendo da un account agente appena creato', async () => {
    const u = await t.creaUtente({ nome: 'Nuovo Magazzino' });
    await t.come(admin, `update profili set ruolo = 'logistica', anche_agente = true where id = $1`, [u]);
    assert.deepEqual((await t.sql('select ruolo, anche_agente from profili where id = $1', [u])).rows[0], { ruolo: 'logistica', anche_agente: false });
    await assert.rejects(t.come(admin, 'select assegna_cap($1, $2)', [u, '20121']), /agenti|generico/);
    await assert.rejects(t.come(admin, `update profili set ruolo = 'logistica' where id = $1`, [rossi]), /CAP assegnati|clienti/);
  });
});

describe('Correzioni', () => {
  test('righe, sede e note di un ordine inviato; tutto nello storico con chi l\'ha fatto', async () => {
    const { o, r } = await inviato(2);
    await riga(log, o, classica, 3, 0, r, 'Tagliata a metà');
    const nuova = await riga(log, o, mora, 5);
    await t.come(log, 'select togli_riga($1, $2)', [o, nuova]);
    const sede = (await t.sql(`insert into sedi_cliente (cliente_id, nome, cap) values ($1, 'Magazzino', '40100') returning id`, [cliente])).rows[0].id;
    assert.equal((await t.come(log, 'select * from sedi_ordine($1)', [o])).rowCount, 2);
    await assert.rejects(t.come(rossi, 'select * from sedi_ordine($1)', [o]), /riservata/);
    await t.come(log, 'select modifica_ordine($1, $2, $3)', [o, sede, 'Consegnare la mattina']);
    const e = await ordine(o);
    assert.deepEqual([e.stato, Number(e.totale), e.consegna, e.note], ['inviato', 624, 'Magazzino, 40100', 'Consegnare la mattina']);
    const s = (await storico(rossi, o)).filter((x) => x.testo.startsWith('Correzione'));
    assert.deepEqual(s.map((x) => x.testo), [
      'Correzione: Mortadella Classica 13 kg, 3 pz (Tagliata a metà). Prima: Mortadella Classica 13 kg, 2 pz',
      'Correzione: aggiunto Mortadella Mora Mora 1,2 kg, 5 pz',
      'Correzione: tolto Mortadella Mora Mora 1,2 kg, 5 pz',
      'Correzione: consegna a Magazzino, 40100. Prima: Da Mario, Via Roma 1, 40033',
      'Correzione delle note: Consegnare la mattina. Prima: nessuna',
    ]);
    assert.ok(s.every((x) => x.autore_nome === 'Magazzino'));
    await assert.rejects(t.come(log, 'select togli_riga($1, $2)', [o, r]), /unico prodotto/);
    await assert.rejects(riga(rossi, o, classica, 9, 0, r), /già stato inviato/, 'per l\'agente resta bloccato');
    await assert.rejects(riga(admin, o, classica, 9, 0, r), /già stato inviato/);
    await assert.rejects(t.sql('update righe_ordine set pezzi = 1 where id = $1', [r]), /non si modifica/);
  });

  test('non tocca bozze né ordini già spediti', async () => {
    const b = await uno(rossi, 'select nuovo_ordine($1)', [cliente]);
    await assert.rejects(riga(log, b, classica, 1), /da spedire/);
    const { o, r } = await inviato();
    await fattura(log, o, 400);
    await assert.rejects(riga(log, o, classica, 1, 0, r), /già spedito/);
    await t.come(log, 'select annulla_spedizione($1)', [o]);
    await riga(log, o, classica, 1, 0, r);
  });

  test('sconto: entro il tetto sì, oltre non lo alza, quello approvato resta', async () => {
    const { o, r } = await inviato(5, 30, admin);
    await assert.rejects(riga(log, o, classica, 5, 31, r), /solo l'amministratore/);
    await assert.rejects(riga(log, o, mora, 5, 16), /oltre il 15%/);
    await riga(log, o, mora, 5, 15);
    await riga(log, o, classica, 2, 30, r);
    assert.equal((await ordine(o)).sconti_da_approvare, 0);
  });
});

describe('Spedizione, fatturato e obiettivi', () => {
  test('il valore della fattura va nel mese e nell\'anno della sua data, all\'agente dell\'ordine', async () => {
    await t.sql('update ordini set stato = $1, fattura_imponibile = null, fattura_totale = null, fattura_data = null where stato = $2', ['inviato', 'fatturato']);
    const { o } = await inviato();
    for (const [v, d, e] of [[null, null, /valore della fattura/], [0, null, /valore/], [-5, null, /valore/], [10, await giorno('oggi + 1'), /futuro/], [10, await giorno('oggi - 400'), /anno/]]) {
      await assert.rejects(fattura(log, o, v, d), e);
    }
    await assert.rejects(fattura(log, o, 10, null, null), /con IVA/);
    await assert.rejects(fattura(log, o, 11, null, 10), /scambiati/);
    await assert.rejects(fattura(rossi, o, 10), /riservata/);
    await assert.rejects(t.anonimo('select registra_fattura($1, 10, 11)', [o]), /permission denied/);

    await fattura(log, o, 1234.56);
    const e = await ordine(o);
    assert.deepEqual([e.stato, e.fattura_imponibile, e.fattura_totale, !!e.spedito_il], ['fatturato', '1234.56', '1358.02', true]);
    assert.deepEqual(await fatturato(rossi, rossi), [1234.56, 1234.56, null, null]);

    // Correzione: sostituisce il valore, non lo somma.
    await fattura(log, o, 1000);
    assert.deepEqual(await fatturato(admin, rossi), [1000, 1000, null, null]);

    // Un'altra fattura, l'ultimo giorno dell'anno scorso se è ancora ammesso, sennò di un mese fa.
    const { o: o2 } = await inviato();
    const passato = await giorno(`date_trunc('month', oggi) - interval '1 day'`);
    await fattura(log, o2, 500, passato);
    const stessoAnno = passato.slice(0, 4) === (await giorno('oggi')).slice(0, 4);
    assert.deepEqual(await fatturato(admin, rossi), [1000, stessoAnno ? 1500 : 1000, null, null]);
    assert.equal((await fatturato(admin, rossi, passato))[0], 500, 'il mese scelto');

    await t.come(log, 'select annulla_spedizione($1)', [o]);
    assert.equal((await fatturato(admin, rossi))[0], 0);
    assert.deepEqual((await storico(rossi, o)).map((x) => x.testo.replace(/\d\d\/\d\d\/\d{4}/g, 'D')).slice(-3), [
      'Spedito e fatturato: 1.234,56 € senza IVA, 1.358,02 € con IVA, fattura del D',
      'Fattura corretta: 1.000,00 € senza IVA, 1.100,00 € con IVA, fattura del D. Prima: 1.234,56 € senza IVA, 1.358,02 € con IVA, fattura del D',
      'Spedizione annullata. Prima: 1.000,00 € senza IVA, 1.100,00 € con IVA, fattura del D',
    ]);
    await assert.rejects(t.come(log, 'select annulla_spedizione($1)', [o]), /cambiato/);
    // Il cliente cambia agente: il fatturato resta a chi ha fatto l'ordine.
    assert.deepEqual((await fatturato(admin, verdi)), [0, 0, null, null]);
  });

  test('una modifica in attesa si vede e si chiude con la spedizione', async () => {
    const { o } = await inviato();
    const q = await uno(rossi, 'select richiedi_modifica_ordine($1, $2)', [o, 'Ne vuole 3']);
    assert.equal(await uno(log, 'select modifica_chiesta from ordini_elenco where id = $1', [o]), true);
    assert.deepEqual((await t.come(log, 'select motivo from richieste')).rows, [{ motivo: 'Ne vuole 3' }]);
    await fattura(log, o, 10);
    assert.equal((await t.sql('select stato from richieste where id = $1', [q])).rows[0].stato, 'rifiutata');
    await t.come(log, 'select annulla_spedizione($1)', [o]);
  });

  test('gli obiettivi li scrive l\'amministratore, per anno; ogni agente vede solo i suoi', async () => {
    const anno = Number((await giorno('oggi')).slice(0, 4));
    const f = 'select salva_obiettivi($1, $2, $3, $4)';
    await assert.rejects(t.come(rossi, f, [rossi, anno, 1, 1]), /riservata/);
    await assert.rejects(t.come(admin, f, [rossi, anno, 0, 1]), /maggiori di zero/);
    await assert.rejects(t.come(admin, f, [log, anno, 1, 1]), /agente attivo/);
    await t.come(admin, f, [rossi, anno, 5000, 60000]);
    await t.come(admin, f, [rossi, anno + 1, 7000, null]);
    await t.come(admin, f, [verdi, anno, null, 9000]);
    assert.deepEqual((await fatturato(rossi, rossi)).slice(2), [5000, 60000]);
    assert.equal(await fatturato(rossi, verdi), undefined);
    assert.equal((await t.come(rossi, 'select * from obiettivi')).rowCount, 2);
    assert.deepEqual((await fatturato(admin, verdi)).slice(2), [null, 9000]);
    assert.deepEqual((await fatturato(admin, rossi, `${anno + 1}-01-01`)).slice(2), [7000, null]);
    await t.come(admin, f, [rossi, anno, 5500, 60000]);
    assert.equal((await fatturato(rossi, rossi))[2], 5500);
    await t.come(admin, f, [rossi, anno, null, null]);
    assert.deepEqual((await fatturato(rossi, rossi)).slice(2), [null, null]);
    assert.equal(await fatturato(admin, log), undefined, 'la logistica non è un agente');
  });
});
