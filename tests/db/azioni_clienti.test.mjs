// Telefonate, visite ed email registrate sui clienti acquisiti.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const migrazione = new URL('../../supabase/migrations/20261223190000_azioni_clienti.sql', import.meta.url);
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
const tra = async (n) => (await t.sql('select (_oggi() + $1::int)::text g', [n])).rows[0].g;
let piva = 0;
const PIVE = ['00000000018', '00000000026', '00000000034', '00000000042', '00000000059', '00000000067', '00000000075'];
async function nuovoCliente(chi, nome, nota) {
  const { id } = await uno(chi, 'select inserisci_opportunita($1)', [JSON.stringify({ nome, cap: '40033' })]);
  if (nota) await t.come(chi, `select registra_azione($1, 'visita', $2)`, [id, nota]);
  const cliente = await uno(chi, 'select segna_vinta($1, $2)', [id, JSON.stringify({ ragione_sociale: nome, partita_iva: PIVE[piva++] })]);
  return { cliente, opp: id };
}
const registra = (chi, cliente, { tipo = 'telefonata', note = 'Sentito', giorniFa = 0, passo = null, testo = null } = {}) =>
  t.come(chi, `select registra_azione_cliente($1, $2, $3, now() - make_interval(days => $4), $5, $6)`, [cliente, tipo, note, giorniFa, passo, testo]);
const passo = async (c) => (await t.sql('select quando::text, testo from promemoria where cliente_id = $1', [c])).rows[0];
const storico = async (chi, c) =>
  (await t.come(chi, `select tipo, note, autore_nome from storico_cliente where cliente_id = $1 and tipo <> 'evento' order by quando desc, id desc`, [c])).rows;
const scheda = async (chi, c) => (await t.come(chi, 'select n_azioni, ultima_azione, da_risentire from clienti_elenco where id = $1', [c])).rows[0];
async function ordina(chi, cliente, giorniFa) {
  const o = await uno(chi, 'select nuovo_ordine($1)', [cliente]);
  await t.come(chi, 'select salva_riga($1, null, $2, 1)', [o, prodotto]);
  const { invio } = await uno(chi, 'select prepara_invio($1)', [o]);
  await t.sql(`select concludi_invio($1, 'inviato')`, [invio]);
  await t.sql(`update invii_ordine set concluso_il = now() - make_interval(days => $2) where id = $1`, [invio, giorniFa]);
}

test('lo storico del cliente continua quello della sua opportunità', async () => {
  const { cliente, opp } = await nuovoCliente(rossi, 'Da Gino', 'Assaggio');
  assert.deepEqual(await scheda(rossi, cliente), { n_azioni: 0, ultima_azione: null, da_risentire: false });
  await registra(rossi, cliente, { note: ' Contento della Classica ' });
  await registra(admin, cliente, { tipo: 'visita', note: 'Passato a salutare' });
  assert.deepEqual(await storico(rossi, cliente), [
    { tipo: 'visita', note: 'Passato a salutare', autore_nome: 'Titolare' },
    { tipo: 'telefonata', note: 'Contento della Classica', autore_nome: 'Marco Rossi' },
    { tipo: 'visita', note: 'Assaggio', autore_nome: 'Marco Rossi' },
  ]);
  assert.equal((await scheda(rossi, cliente)).n_azioni, 2);
  assert.equal((await t.come(rossi, 'select n_azioni from opportunita_elenco where id = $1', [opp])).rows[0].n_azioni, 1);
  // Contano nel lavoro dell'agente che le ha fatte.
  assert.equal((await t.come(admin, 'select azioni from lavoro_agenti() where agente_id = $1', [rossi])).rows[0].azioni, 2);
});

test('nota e tipo obbligatori, niente futuro', async () => {
  const { cliente } = await nuovoCliente(rossi, 'Regole');
  await assert.rejects(registra(rossi, cliente, { note: '  ' }), /Scrivi una nota/);
  await assert.rejects(registra(rossi, cliente, { tipo: 'evento' }), /Scegli il tipo/);
  await assert.rejects(registra(rossi, cliente, { giorniFa: -1 }), /nel futuro/);
  assert.equal((await storico(rossi, cliente)).length, 0);
});

test('l’azione chiude il promemoria arrivato al suo giorno e fissa il prossimo', async () => {
  const { cliente } = await nuovoCliente(rossi, 'Agenda');
  await t.come(rossi, 'select promemoria_cliente($1, $2, $3)', [cliente, await tra(5), 'Visita']);
  await registra(rossi, cliente);
  assert.equal((await passo(cliente)).testo, 'Visita', 'quello futuro resta');
  await t.sql('update promemoria set quando = _oggi() where cliente_id = $1', [cliente]);
  await registra(rossi, cliente, { giorniFa: 2 });
  assert.equal((await passo(cliente)).testo, 'Visita', 'un’azione precedente al promemoria non lo chiude');
  await registra(rossi, cliente);
  assert.equal(await passo(cliente), undefined);
  await registra(rossi, cliente, { passo: await tra(18), testo: 'Portare il listino' });
  assert.deepEqual(await passo(cliente), { quando: await tra(18), testo: 'Portare il listino' });
  // Con una data sbagliata non si salva nemmeno l'azione.
  const prima = (await storico(rossi, cliente)).length;
  await assert.rejects(registra(rossi, cliente, { passo: await tra(-1) }), /già passata/);
  assert.equal((await storico(rossi, cliente)).length, prima);
});

test('ognuno vede e registra solo sui propri clienti; lo storico segue il cliente', async () => {
  const { cliente } = await nuovoCliente(bianchi, 'Di Sara');
  await registra(bianchi, cliente, { note: 'Riservata' });
  for (const chi of [rossi, verdi, logistica]) {
    await assert.rejects(registra(chi, cliente), /non è tuo|non permessa/);
    assert.equal((await storico(chi, cliente)).length, 0);
    assert.equal((await t.come(chi, 'select * from azioni where cliente_id = $1', [cliente])).rowCount, 0);
  }
  await t.come(admin, 'select cambia_agente_cliente($1, $2)', [cliente, verdi]);
  assert.equal((await storico(verdi, cliente))[0].note, 'Riservata');
  assert.equal((await storico(bianchi, cliente)).length, 0);
  await assert.rejects(registra(bianchi, cliente), /non è tuo/);
  await registra(verdi, cliente);

  for (const q of ['update azioni set note = $1', 'insert into azioni (note) values ($1)', 'delete from azioni where note = $1']) {
    await assert.rejects(t.come(verdi, q, ['x']), /permission denied/);
  }
  await assert.rejects(t.come(verdi, `select _scrivi_azione(null, '{}'::jsonb, $1, $2)`, [verdi, cliente]), /permission denied/);
  await assert.rejects(t.anonimo('select * from storico_cliente'), /permission denied/);
  await assert.rejects(t.anonimo(`select registra_azione_cliente(1, 'visita', 'x')`), /permission denied/);
});

test('un cliente in ritardo sentito da poco esce dall’elenco per 7 giorni', async () => {
  const { cliente } = await nuovoCliente(rossi, 'In ritardo');
  await ordina(rossi, cliente, 90);
  await ordina(rossi, cliente, 60);
  assert.equal((await scheda(rossi, cliente)).da_risentire, true);
  await registra(rossi, cliente, { giorniFa: 7 });
  assert.equal((await scheda(rossi, cliente)).da_risentire, true);
  await registra(rossi, cliente, { giorniFa: 6 });
  assert.equal((await scheda(rossi, cliente)).da_risentire, false);
});

test('migrazione ripetibile, con le azioni di prima al loro posto', async () => {
  const conta = async () => (await t.sql('select count(*)::int n, count(cliente_id)::int c from azioni')).rows[0];
  const prima = await conta();
  await t.sql(readFileSync(migrazione, 'utf8'));
  assert.deepEqual(await conta(), prima);
  await assert.rejects(t.sql(`insert into azioni (tipo, note) values ('visita', 'Di nessuno')`), /azioni_una_sola/);
});
