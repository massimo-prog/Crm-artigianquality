// Agenda: prossimo passo di opportunità e clienti, opportunità ferme, clienti da risentire.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const migrazione = new URL('../../supabase/migrations/20261223180000_agenda.sql', import.meta.url);
let t;
let admin, rossi, verdi, bianchi, logistica, prodotto;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  verdi = await t.creaUtente({ nome: 'Luca Verdi' });
  bianchi = await t.creaUtente({ nome: 'Sara Bianchi', capo: rossi });
  logistica = await t.creaUtente({ nome: 'Magazzino', ruolo: 'logistica' });
  for (const a of [rossi, verdi, bianchi]) await t.come(admin, 'select assegna_cap($1, $2)', [a, '40033']);
  await t.sql(`update config set email_ufficio_ordini = 'ordini@esempio.it', email_mittente = 'crm@esempio.it'`);
  prodotto = (await t.sql(`select id from prodotti where nome = 'Mortadella Classica' and peso_kg = 13`)).rows[0].id;
});
after(async () => { await t?.chiudi(); });

const uno = async (chi, q, p) => Object.values((await t.come(chi, q, p)).rows[0])[0];
/** Il giorno di oggi in Italia, più n. */
const tra = async (n) => (await t.sql('select (_oggi() + $1::int)::text g', [n])).rows[0].g;
const nuova = async (chi, nome, extra = {}) =>
  (await uno(chi, 'select inserisci_opportunita($1)', [JSON.stringify({ nome, cap: '40033', ...extra })])).id;
const fissa = (chi, id, quando, testo = null) => t.come(chi, 'select promemoria_opportunita($1, $2, $3)', [id, quando, testo]);
const fissaCliente = (chi, id, quando, testo = null) => t.come(chi, 'select promemoria_cliente($1, $2, $3)', [id, quando, testo]);
const passo = async (id) => (await t.sql('select quando::text, testo from promemoria where opportunita_id = $1', [id])).rows[0];
const passoCliente = async (id) => (await t.sql('select quando::text, testo from promemoria where cliente_id = $1', [id])).rows[0];
/** Come se il tempo fosse passato: l'app non accetta date passate. */
const sposta = (id, quando) => t.sql('update promemoria set quando = $2 where opportunita_id = $1', [id, quando]);

async function nuovoCliente(chi, nome, piva, extra) {
  const id = await nuova(chi, nome, extra);
  return uno(chi, 'select segna_vinta($1, $2)', [id, JSON.stringify({ ragione_sociale: nome, partita_iva: piva })]);
}
async function ordina(chi, cliente, giorniFa) {
  const o = await uno(chi, 'select nuovo_ordine($1)', [cliente]);
  await t.come(chi, 'select salva_riga($1, null, $2, 1)', [o, prodotto]);
  const { invio } = await uno(chi, 'select prepara_invio($1)', [o]);
  await t.sql(`select concludi_invio($1, 'inviato')`, [invio]);
  await t.sql(`update invii_ordine set concluso_il = now() - make_interval(days => $2) where id = $1`, [invio, giorniFa]);
}
const cliente = async (chi, id) =>
  (await t.come(chi, 'select da_risentire, atteso_il::text, passo_il::text, telefono, referente from clienti_elenco where id = $1', [id])).rows[0];

test('un prossimo passo per opportunità: si fissa, si sposta e si toglie', async () => {
  const id = await nuova(rossi, 'Da Gino', { telefono: '051 1' });
  await fissa(rossi, id, await tra(3), ' Portare i campioni ');
  assert.deepEqual(await passo(id), { quando: await tra(3), testo: 'Portare i campioni' });
  await fissa(rossi, id, await tra(0));
  assert.deepEqual(await passo(id), { quando: await tra(0), testo: 'Risentire' });
  const r = (await t.come(rossi, 'select id, nome, agente_id, telefono from promemoria_elenco')).rows;
  assert.deepEqual([r.length, r[0].nome, r[0].agente_id, r[0].telefono], [1, 'Da Gino', rossi, '051 1']);
  await t.come(rossi, 'select togli_promemoria($1)', [r[0].id]);
  assert.equal(await passo(id), undefined);
  await t.come(rossi, 'select togli_promemoria($1)', [r[0].id]);
});

test('date sbagliate rifiutate', async () => {
  const id = await nuova(rossi, 'Date');
  await assert.rejects(fissa(rossi, id, await tra(-1)), /già passata/);
  await assert.rejects(fissa(rossi, id, await tra(800)), /troppo lontana/);
  await assert.rejects(fissa(rossi, id, null), /Scegli la data/);
});

test('registrare un’azione chiude il promemoria scaduto, non quello futuro', async () => {
  const id = await nuova(rossi, 'Azioni');
  await fissa(rossi, id, await tra(5), 'Visita');
  await t.come(rossi, `select registra_azione($1, 'email', 'Mandato il listino')`, [id]);
  assert.equal((await passo(id)).testo, 'Visita');
  await sposta(id, await tra(-1));
  await t.come(rossi, `select registra_azione($1, 'visita', 'Di due giorni fa', now() - interval '2 days')`, [id]);
  assert.equal((await passo(id)).testo, 'Visita', 'un’azione precedente al promemoria non lo chiude');
  await t.come(rossi, `select registra_azione($1, 'visita', 'Assaggio')`, [id]);
  assert.equal(await passo(id), undefined);
});

test('azione e prossimo passo insieme, o nessuno dei due', async () => {
  const id = await nuova(rossi, 'Insieme');
  const f = `select registra_azione(p_id => $1, p_tipo => 'telefonata', p_note => 'Richiamare', p_passo_il => $2, p_passo => 'Richiamare')`;
  await t.come(rossi, f, [id, await tra(18)]);
  assert.deepEqual(await passo(id), { quando: await tra(18), testo: 'Richiamare' });
  await assert.rejects(t.come(rossi, f, [id, await tra(-2)]), /già passata/);
  assert.equal((await t.sql(`select count(*)::int n from azioni where opportunita_id = $1 and tipo <> 'evento'`, [id])).rows[0].n, 1);
});

test('si chiude quando l’opportunità è vinta, persa o torna libera; segue il nuovo agente', async () => {
  const persa = await nuova(rossi, 'Persa');
  await fissa(rossi, persa, await tra(2));
  await t.come(rossi, 'select segna_persa($1, $2)', [persa, 'Chiude']);
  assert.equal(await passo(persa), undefined);
  await assert.rejects(fissa(rossi, persa, await tra(2)), /ancora aperta/);

  const o = await nuova(rossi, 'Passa di mano');
  await fissa(rossi, o, await tra(2), 'Assaggio');
  await t.come(admin, 'select assegna_opportunita($1, $2)', [o, verdi]);
  assert.equal((await t.come(verdi, 'select agente_nome from promemoria_elenco where opportunita_id = $1', [o])).rows[0].agente_nome, 'Luca Verdi');
  assert.equal((await t.come(rossi, 'select * from promemoria where opportunita_id = $1', [o])).rowCount, 0);
  await t.come(admin, 'select assegna_opportunita($1, null)', [o]);
  assert.equal(await passo(o), undefined);

  const v = await nuova(rossi, 'Vinta');
  await fissa(rossi, v, await tra(2));
  await t.come(rossi, 'select segna_vinta($1, $2)', [v, JSON.stringify({ ragione_sociale: 'Vinta', partita_iva: '00000000042' })]);
  assert.equal(await passo(v), undefined);
});

test('ognuno vede e tocca solo i propri', async () => {
  const id = await nuova(bianchi, 'Di Sara');
  await fissa(bianchi, id, await tra(1));
  const p = (await t.sql('select id from promemoria where opportunita_id = $1', [id])).rows[0].id;
  const vede = async (chi) => (await t.come(chi, 'select * from promemoria_elenco where id = $1', [p])).rowCount;
  assert.deepEqual([await vede(bianchi), await vede(rossi), await vede(verdi), await vede(admin), await vede(logistica)], [1, 1, 0, 1, 0]);
  for (const chi of [rossi, verdi]) {
    await assert.rejects(fissa(chi, id, await tra(2)), /non è assegnata a te/);
    await assert.rejects(t.come(chi, 'select togli_promemoria($1)', [p]), /non è assegnata a te/);
  }
  await assert.rejects(fissa(logistica, id, await tra(2)), /non permessa/);
  await fissa(admin, id, await tra(4), 'Dal titolare');
  assert.equal((await passo(id)).testo, 'Dal titolare');
  for (const q of ['update promemoria set testo = $1', 'insert into promemoria (testo) values ($1)', 'delete from promemoria where testo = $1']) {
    await assert.rejects(t.come(bianchi, q, ['x']), /permission denied/);
  }
  await assert.rejects(t.come(rossi, `select _scrivi_promemoria($1, null, _oggi(), 'x')`, [id]), /permission denied/);
  for (const q of ['promemoria', 'promemoria_elenco', 'clienti_elenco', 'opportunita_elenco', '_contatto_cliente(1)']) {
    await assert.rejects(t.anonimo(`select * from ${q}`), /permission denied/, q);
  }
});

test('opportunità ferme: da quando non succede nulla', async () => {
  const id = await nuova(rossi, 'Ferma');
  const ferma = async () => (await t.come(rossi, 'select ferma_dal::text f, n_azioni n, ultima_azione u from opportunita_elenco where id = $1', [id])).rows[0];
  assert.deepEqual(await ferma(), { f: await tra(0), n: 0, u: null });
  await t.sql(`update azioni set quando = now() - interval '40 days' where opportunita_id = $1`, [id]);
  assert.equal((await ferma()).f, await tra(-40));
  await t.come(rossi, `select registra_azione($1, 'telefonata', 'Sentito', now() - interval '20 days')`, [id]);
  assert.deepEqual([(await ferma()).f, (await ferma()).n], [await tra(-20), 1]);
});

test('cliente da risentire: oltre il suo tempo di riacquisto più il margine', async () => {
  const c = await nuovoCliente(rossi, 'Puntuale', '12345678903', { telefono: '051 22', referente: 'Mario' });
  assert.deepEqual(await cliente(rossi, c), { da_risentire: false, atteso_il: null, passo_il: null, telefono: '051 22', referente: 'Mario' });
  await ordina(rossi, c, 200);
  assert.equal((await cliente(rossi, c)).da_risentire, false, 'con un solo ordine non si sa ogni quanto compra');
  // Riordina ogni 100 giorni: margine 20, in ritardo dal giorno 121.
  await ordina(rossi, c, 100);
  assert.deepEqual([(await cliente(rossi, c)).da_risentire, (await cliente(rossi, c)).atteso_il], [false, await tra(0)]);
  await t.sql(`update invii_ordine set concluso_il = concluso_il - interval '20 days'`);
  assert.equal((await cliente(rossi, c)).da_risentire, false);
  await t.sql(`update invii_ordine set concluso_il = concluso_il - interval '1 day'`);
  assert.equal((await cliente(rossi, c)).da_risentire, true);
  assert.equal(await cliente(verdi, c), undefined);
  assert.equal((await t.come(verdi, 'select * from _contatto_cliente($1)', [c])).rowCount, 0);

  // Con un promemoria esce dall'elenco e ci torna se lo si toglie.
  await assert.rejects(fissaCliente(verdi, c, await tra(3)), /non è tuo/);
  await fissaCliente(rossi, c, await tra(3), 'Torna dalle ferie');
  assert.deepEqual([(await cliente(rossi, c)).da_risentire, (await cliente(rossi, c)).passo_il], [false, await tra(3)]);
  const p = (await t.come(rossi, 'select id, nome, telefono from promemoria_elenco where cliente_id = $1', [c])).rows[0];
  assert.deepEqual([p.nome, p.telefono], ['Puntuale', '051 22']);
  await assert.rejects(t.come(verdi, 'select togli_promemoria($1)', [p.id]), /non è tuo/);
  await t.come(rossi, 'select togli_promemoria($1)', [p.id]);
  assert.equal((await cliente(rossi, c)).da_risentire, true);

  // Il cliente passa a un altro agente con promemoria e contatto.
  await fissaCliente(rossi, c, await tra(3));
  await t.come(admin, 'select cambia_agente_cliente($1, $2)', [c, verdi]);
  assert.deepEqual([(await cliente(verdi, c)).passo_il, (await cliente(verdi, c)).telefono], [await tra(3), '051 22']);
});

test('chi ordina spesso ha almeno 7 giorni di margine; un nuovo ordine toglie dall’elenco', async () => {
  const c = await nuovoCliente(rossi, 'Settimanale', '00000000018');
  await ordina(rossi, c, 21);
  await ordina(rossi, c, 14);
  assert.equal((await cliente(rossi, c)).da_risentire, false);
  await t.sql(`update invii_ordine i set concluso_il = concluso_il - interval '1 day' from ordini o where o.id = i.ordine_id and o.cliente_id = $1`, [c]);
  assert.equal((await cliente(rossi, c)).da_risentire, true);
  await fissaCliente(rossi, c, await tra(0));
  await ordina(rossi, c, 0);
  assert.equal(await passoCliente(c), undefined, 'l’ordine chiude il promemoria di oggi');
  assert.equal((await cliente(rossi, c)).da_risentire, false);
  await fissaCliente(rossi, c, await tra(9));
  await ordina(rossi, c, 0);
  assert.ok(await passoCliente(c), 'quello futuro resta');
});

test('migrazione ripetibile e storico', async () => {
  const conta = async () => (await t.sql('select count(*)::int n from promemoria')).rows[0].n;
  const prima = await conta();
  await t.sql(readFileSync(migrazione, 'utf8'));
  assert.equal(await conta(), prima);
  const { rows } = await t.sql(`select distinct azione from audit_log where tabella = 'promemoria' order by 1`);
  assert.deepEqual(rows.map((r) => r.azione), ['DELETE', 'INSERT', 'UPDATE']);
});
