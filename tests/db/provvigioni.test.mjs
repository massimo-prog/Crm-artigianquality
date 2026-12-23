// Provvigioni: maturano alla fattura, con aliquote e capo agente di quel giorno.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const MIGRAZIONE = new URL('../../supabase/migrations/20261223150000_provvigioni.sql', import.meta.url);
let t, admin, log, rossi, bianchi, verdi, oggi, scorso;

/** Un giorno (AAAA-MM-GG) calcolato da "oggi" in Italia. */
const giorno = async (espr) => (await t.sql(`select (${espr})::date::text d from (select (now() at time zone 'Europe/Rome')::date as oggi) x`)).rows[0].d;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
  log = await t.creaUtente({ nome: 'Magazzino', ruolo: 'logistica' });
  oggi = await giorno('oggi');
  scorso = await giorno(`date_trunc('month', oggi) - interval '1 day'`);
});
after(async () => { await t?.chiudi(); });

let piva = 10000000000;
/** Un ordine già inviato, pronto da fatturare. */
async function ordine(agente, nome = 'Da Mario') {
  const c = (await t.sql('insert into clienti (partita_iva, ragione_sociale, agente_id) values ($1, $2, $3) returning id', [String(piva++), nome, agente])).rows[0].id;
  return (await t.sql(`insert into ordini (cliente_id, agente_id, ragione_sociale, partita_iva, stato, n_invii, inviato_il)
    select id, agente_id, ragione_sociale, partita_iva, 'inviato', 1, now() from clienti where id = $1 returning id`, [c])).rows[0].id;
}
const fattura = (o, imponibile, quando = oggi) =>
  t.come(log, 'select registra_fattura($1, $2, $3, $4)', [o, imponibile, Math.round(imponibile * 110) / 100, quando]);
async function venduto(agente, imponibile, quando = oggi, nome) {
  const o = await ordine(agente, nome);
  await fattura(o, imponibile, quando);
  return o;
}
/** [fatturato, diretta, da sub-agenti, totale] */
const provv = async (chi, id, mese = null) => {
  const r = (await t.come(chi, 'select * from provvigioni_agenti($1)', [mese])).rows.find((x) => x.agente_id === id);
  return r && [r.fatturato, r.diretta, r.da_sub, r.totale].map(Number);
};
const dettaglio = async (chi, mese = null, agente = null) =>
  (await t.come(chi, 'select diretta, nome, imponibile::float, aliquota::float, provvigione::float from provvigioni_dettaglio($1, $2)', [mese, agente])).rows
    .map((r) => [r.diretta, r.nome, r.imponibile, r.aliquota, r.provvigione]);
const variazioni = async (chi, mese, agente = null) =>
  (await t.come(chi, 'select nome, ordine_id, prima_imponibile::float p, dopo_imponibile::float d from provvigioni_variazioni($1, $2)', [mese, agente])).rows
    .map((r) => [r.nome, r.ordine_id, r.p, r.d]);
let n = 0;
/** Agenti nuovi per ogni prova: un capo e il suo sub-agente. */
async function coppia() {
  n++;
  const capo = await t.creaUtente({ nome: `Capo ${n}` });
  return { capo, sub: await t.creaUtente({ nome: `Sub ${n}`, capo }) };
}

describe('Calcolo', () => {
  test('l\'esempio della specifica: 2.200 € al capo agente e 1.000 € al sub-agente', async () => {
    rossi = await t.creaUtente({ nome: 'Rossi' });
    bianchi = await t.creaUtente({ nome: 'Bianchi', capo: rossi });
    verdi = await t.creaUtente({ nome: 'Verdi' });
    await venduto(rossi, 15000);
    await venduto(rossi, 5000);
    await venduto(bianchi, 10000);
    assert.deepEqual(await provv(admin, rossi), [20000, 2000, 200, 2200]);
    assert.deepEqual(await provv(admin, bianchi), [10000, 1000, 0, 1000]);
    assert.deepEqual(await provv(admin, verdi), [0, 0, 0, 0]);
  });

  test('ordini inviati o spediti senza fattura non contano', async () => {
    const { capo } = await coppia();
    await ordine(capo);
    const o = await ordine(capo);
    await t.sql(`update ordini set stato = 'spedito' where id = $1`, [o]);
    assert.deepEqual(await provv(admin, capo), [0, 0, 0, 0]);
  });

  test('ogni riga è al centesimo e il totale è la somma delle righe', async () => {
    const { capo, sub } = await coppia();
    for (let i = 0; i < 3; i++) await venduto(sub, 10.05);
    assert.deepEqual(await provv(admin, sub), [30.15, 3.03, 0, 3.03]);
    assert.deepEqual((await dettaglio(admin, null, sub)).map((r) => r[4]), [1.01, 1.01, 1.01]);
    assert.deepEqual(await dettaglio(admin, null, capo), [[false, `Sub ${n}`, 30.15, 2, 0.6]]);
  });

  test('conta il mese della fattura; una correzione sostituisce, un annullamento toglie', async () => {
    const { capo } = await coppia();
    const o = await venduto(capo, 1000, scorso);
    assert.deepEqual(await provv(admin, capo), [0, 0, 0, 0]);
    assert.deepEqual(await provv(admin, capo, scorso), [1000, 100, 0, 100]);
    await fattura(o, 500, oggi);
    assert.deepEqual(await provv(admin, capo, scorso), [0, 0, 0, 0]);
    assert.deepEqual(await provv(admin, capo), [500, 50, 0, 50]);
    await t.come(log, 'select annulla_spedizione($1)', [o]);
    assert.deepEqual(await provv(admin, capo), [0, 0, 0, 0]);
  });
});

describe('Il passato non cambia', () => {
  test('una nuova aliquota vale per le fatture dalla sua data', async () => {
    const { capo, sub } = await coppia();
    await t.sql(`update aliquote set valida_dal = $2::date - 60 where agente_id = any ($1)`, [[capo, sub], scorso]);
    await venduto(capo, 1000, scorso);
    await venduto(sub, 1000, scorso);
    for (const a of [capo, sub]) await t.come(admin, 'insert into aliquote (agente_id, provvigione_diretta, provvigione_sub, valida_dal) values ($1, 12, 3, $2)', [a, oggi]);
    await venduto(capo, 1000);
    await venduto(sub, 1000);
    assert.deepEqual(await provv(admin, capo, scorso), [1000, 100, 20, 120]);
    assert.deepEqual(await provv(admin, capo), [1000, 120, 30, 150]);
    assert.deepEqual(await provv(admin, sub), [1000, 120, 0, 120]);
  });

  test('una fattura con data prima della prima aliquota usa la prima', async () => {
    const { capo, sub } = await coppia();
    await venduto(sub, 1000, scorso);
    assert.deepEqual(await provv(admin, sub, scorso), [1000, 100, 0, 100]);
    assert.deepEqual(await provv(admin, capo, scorso), [0, 0, 20, 20]);
  });

  test('cambiare capo agente vale da oggi; i mesi passati restano al capo di allora', async () => {
    const { capo, sub } = await coppia();
    const nuovo = await t.creaUtente({ nome: `Nuovo capo ${n}` });
    await t.sql('update capi_storico set dal = $2::date - 60 where agente_id = $1', [sub, scorso]);
    await venduto(sub, 1000, scorso);
    await venduto(sub, 1000);
    await t.come(admin, 'update profili set capo_agente_id = $2 where id = $1', [sub, nuovo]);
    assert.deepEqual([(await provv(admin, capo, scorso))[2], (await provv(admin, nuovo, scorso))[2]], [20, 0]);
    assert.deepEqual([(await provv(admin, capo))[2], (await provv(admin, nuovo))[2]], [0, 20]);
    await t.come(admin, 'update profili set capo_agente_id = null where id = $1', [sub]);
    assert.equal((await provv(admin, nuovo))[2], 0);
    assert.equal((await provv(admin, capo, scorso))[2], 20);
  });

  test('se il cliente cambia agente la provvigione resta a chi ha fatto l\'ordine', async () => {
    const { capo } = await coppia();
    const o = await venduto(capo, 1000);
    await t.sql('update clienti set agente_id = $1 where id = (select cliente_id from ordini where id = $2)', [verdi, o]);
    assert.deepEqual(await provv(admin, capo), [1000, 100, 0, 100]);
    assert.deepEqual(await provv(admin, verdi), [0, 0, 0, 0]);
  });

  test('una fattura cambiata a mese finito lascia traccia; nel mese in corso no', async () => {
    const { capo, sub } = await coppia();
    const cliente = `Bottega ${n}`;
    const o = await venduto(sub, 1000, scorso, cliente);
    await fattura(o, 800, scorso);
    await t.come(log, 'select annulla_spedizione($1)', [o]);
    assert.deepEqual(await variazioni(sub, scorso), [[cliente, o, 800, null], [cliente, o, 1000, 800], [cliente, o, null, 1000]]);
    assert.deepEqual((await variazioni(capo, scorso))[0], [`Sub ${n}`, null, 800, null], 'il capo non vede il cliente');
    assert.deepEqual(await variazioni(sub, oggi), []);
    await fattura(o, 700);
    await fattura(o, 600);
    assert.deepEqual(await variazioni(sub, oggi), []);
    // Spostata indietro: si vede in tutti e due i mesi.
    await fattura(o, 600, scorso);
    assert.deepEqual((await variazioni(sub, scorso))[0], [cliente, o, 600, 600]);
    assert.deepEqual(await variazioni(sub, oggi), [[cliente, o, 600, 600]]);
  });
});

describe('Chi vede cosa', () => {
  test('un agente vede solo le proprie, il capo agente i totali dei sub-agenti', async () => {
    assert.deepEqual((await t.come(rossi, 'select agente_id from provvigioni_agenti()')).rows, [{ agente_id: rossi }]);
    assert.deepEqual((await t.come(bianchi, 'select agente_id from provvigioni_agenti()')).rows, [{ agente_id: bianchi }]);
    assert.deepEqual(await dettaglio(rossi), [
      [true, 'Da Mario', 5000, 10, 500],
      [true, 'Da Mario', 15000, 10, 1500],
      [false, 'Bianchi', 10000, 2, 200],
    ]);
    for (const [chi, altro] of [[rossi, bianchi], [bianchi, rossi], [verdi, rossi]]) {
      await assert.rejects(dettaglio(chi, null, altro), /solo le tue/);
      await assert.rejects(variazioni(chi, null, altro), /solo le tue/);
    }
    assert.equal((await dettaglio(admin, null, rossi)).length, 3);
  });

  test('la logistica, chi è disattivato e chi non è collegato non vedono nulla', async () => {
    assert.equal((await t.come(log, 'select * from provvigioni_agenti()')).rowCount, 0);
    for (const a of [null, log, rossi]) await assert.rejects(dettaglio(log, null, a), /solo le tue/);
    await t.sql('update profili set attivo = false where id = $1', [verdi]);
    assert.equal((await t.come(verdi, 'select * from provvigioni_agenti()')).rowCount, 0);
    await assert.rejects(dettaglio(verdi), /solo le tue/);
    await t.sql('update profili set attivo = true where id = $1', [verdi]);
    await assert.rejects(t.anonimo('select * from provvigioni_agenti()'), /permission denied/);
    // Senza la verifica in due passaggi l'amministratore non ha i suoi poteri.
    assert.equal((await t.come(admin, 'select * from provvigioni_agenti()', [], { aal: 'aal1' })).rowCount, 0);
  });

  test('tabelle e funzioni interne non sono raggiungibili dall\'app', async () => {
    for (const q of ['select * from capi_storico', 'select * from fatture_variazioni', 'select * from _provvigioni_righe(current_date)',
      `select _capo_alla_data('${rossi}', current_date)`, `select _aliquota_alla_data('${rossi}', current_date)`]) {
      for (const chi of [admin, rossi, log]) await assert.rejects(t.come(chi, q), /permission denied/, q);
    }
  });
});

test('la migrazione si può eseguire due volte e parte dai legami esistenti', async () => {
  const prima = (await t.sql('select * from capi_storico order by agente_id, dal')).rows;
  await t.db.query(readFileSync(MIGRAZIONE, 'utf8'));
  assert.deepEqual((await t.sql('select * from capi_storico order by agente_id, dal')).rows, prima);
  await t.sql('delete from capi_storico');
  await t.db.query(readFileSync(MIGRAZIONE, 'utf8'));
  assert.deepEqual((await t.sql('select capo_id from capi_storico where agente_id = $1', [bianchi])).rows, [{ capo_id: rossi }]);
  assert.deepEqual(await provv(admin, rossi), [20000, 2000, 200, 2200]);
});
