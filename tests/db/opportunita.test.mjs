// Fase 2: opportunità, storico delle azioni, clienti, richieste, importazione.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const migrazione = new URL('../../supabase/migrations/20261222170000_fase2_opportunita.sql', import.meta.url);

// Partite IVA inventate con la cifra di controllo giusta.
const piva = (n) => {
  const b = String(n).padStart(10, '0');
  let s = 0;
  [...b].forEach((c, i) => {
    let x = Number(c) * (i % 2 ? 2 : 1);
    if (x > 9) x -= 9;
    s += x;
  });
  return b + ((10 - (s % 10)) % 10);
};

let t;
let admin, rossi, verdi, neri, bianchi;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  verdi = await t.creaUtente({ nome: 'Luca Verdi' });
  neri = await t.creaUtente({ nome: 'Sara Neri' });
  bianchi = await t.creaUtente({ nome: 'Giulia Bianchi', capo: rossi });
  // Rossi e Verdi condividono Bologna; Neri ha solo Imola.
  for (const [a, cap] of [[rossi, '40100, 40033'], [verdi, '40100'], [neri, '40026'], [bianchi, '40011']]) {
    await t.come(admin, 'select assegna_cap($1, $2)', [a, cap]);
  }
});

after(async () => {
  await t?.chiudi();
});

const inserisci = async (chi, dati, { agente = null, libera = false, azione = null, conferma = false, motivo = null } = {}) =>
  (await t.come(chi, 'select inserisci_opportunita($1, $2, $3, $4, $5, $6) as r', [
    JSON.stringify(dati), agente, libera, azione && JSON.stringify(azione), conferma, motivo,
  ])).rows[0].r;
const vede = async (chi, id) => (await t.come(chi, 'select 1 from opportunita_elenco where id = $1', [id])).rowCount === 1;
const opp = async (id) => (await t.sql('select * from opportunita where id = $1', [id])).rows[0];
const storico = async (chi, id) =>
  (await t.come(chi, 'select tipo, note, autore_nome from azioni where opportunita_id = $1 order by id', [id])).rows;
const prendi = (chi, id) => t.come(chi, 'select prendi_opportunita($1)', [id]);
const vinci = async (chi, id, dati) =>
  (await t.come(chi, 'select segna_vinta($1, $2) as c', [id, JSON.stringify(dati)])).rows[0].c;
const richiesteInAttesa = async () => (await t.sql(`select * from richieste where stato = 'in_attesa' order by id`)).rows;
const decidi = (id, approva, agente = null, nota = null) =>
  t.come(admin, 'select decidi_richiesta($1, $2, $3, $4)', [id, approva, agente, nota]);

describe('Inserimento', () => {
  test("l'agente inserisce nella sua zona e se la assegna, con la prima azione", async () => {
    const r = await inserisci(rossi, { nome: 'Macelleria Da Mario', cap: '40121', tipologia: 'macelleria' }, {
      azione: { tipo: 'visita', note: 'Interessato al salame' },
    });
    assert.equal(r.esito, 'creata');
    const o = await opp(r.id);
    assert.equal(o.stato, 'assegnata');
    assert.equal(o.agente_id, rossi);
    assert.deepEqual((await storico(rossi, r.id)).map((a) => a.tipo), ['evento', 'visita']);
    assert.equal(await vede(verdi, r.id), false, 'anche con lo stesso CAP, è di Rossi');
    assert.equal((await storico(verdi, r.id)).length, 0);
  });

  test("l'agente può anche lasciarla libera per la zona", async () => {
    const r = await inserisci(rossi, { nome: 'Enoteca Uva', cap: '40122' }, { libera: true });
    assert.equal((await opp(r.id)).stato, 'nuova');
    assert.equal(await vede(verdi, r.id), true);
    assert.equal(await vede(neri, r.id), false);
  });

  test('dati sbagliati: messaggi chiari', async () => {
    await assert.rejects(inserisci(rossi, { nome: '', cap: '40121' }), /Manca il nome/);
    await assert.rejects(inserisci(rossi, { nome: 'X', cap: '4012' }), /CAP deve avere 5 cifre/);
    await assert.rejects(inserisci(rossi, { nome: 'X', cap: '40121', partita_iva: '123' }), /11 cifre/);
    await assert.rejects(inserisci(rossi, { nome: 'X', cap: '40121', partita_iva: '12345678901' }), /non è corretta/);
    await assert.rejects(
      inserisci(rossi, { nome: 'Con azione futura', cap: '40121' }, { azione: { tipo: 'visita', note: 'x', quando: '2999-01-01' } }),
      /futuro/,
    );
    assert.equal((await t.sql(`select 1 from opportunita where nome = 'Con azione futura'`)).rowCount, 0);
  });

  test("doppioni: l'agente non la inserisce due volte, l'amministratore è avvisato", async () => {
    await assert.rejects(inserisci(rossi, { nome: 'macelleria da  mario', cap: '40121' }), /già tra le tue/);
    await assert.rejects(inserisci(verdi, { nome: 'Enoteca Uva', cap: '40100' }), /libere della tua zona/);
    const a = await inserisci(admin, { nome: 'Macelleria Da Mario', cap: '40121' });
    assert.equal(a.esito, 'doppione');
    assert.match(a.messaggio, /Marco Rossi/);
    // Stesso nome in un altro CAP di Bologna: è un'altra attività.
    assert.equal((await inserisci(verdi, { nome: 'Macelleria Da Mario', cap: '40137' })).esito, 'creata');
  });

  test("l'amministratore sceglie l'agente, o la lascia libera", async () => {
    const a = await inserisci(admin, { nome: 'Salumeria Borgo', cap: '99999' }, { agente: neri });
    assert.equal((await opp(a.id)).agente_id, neri);
    const b = await inserisci(admin, { nome: 'Bottega Scoperta', cap: '99999' });
    assert.equal((await opp(b.id)).stato, 'nuova');
    const { rows } = await t.come(admin, 'select zona_coperta from opportunita_elenco where id = $1', [b.id]);
    assert.equal(rows[0].zona_coperta, false);
    await assert.rejects(inserisci(admin, { nome: 'Altra', cap: '40121' }, { agente: admin }), /agente attivo/);
  });
});

describe('Prendere una opportunità libera', () => {
  test('la prende chi copre la zona, e gli altri non la vedono più', async () => {
    const { id } = await inserisci(admin, { nome: 'Libera Uno', cap: '40124' });
    await assert.rejects(prendi(neri, id), /non è nella tua zona/);
    await prendi(verdi, id);
    assert.equal((await opp(id)).agente_id, verdi);
    await assert.rejects(prendi(rossi, id), /già stata presa/);
    assert.equal(await vede(rossi, id), false);
  });

  test('due agenti nello stesso istante: la prende uno solo', async () => {
    const { id } = await inserisci(admin, { nome: 'Contesa', cap: '40125' });
    const c1 = await t.altraConnessione();
    const c2 = await t.altraConnessione();
    const avvia = async (c, chi) => {
      await c.query('begin');
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: chi, role: 'authenticated', aal: 'aal1' })]);
      await c.query('set local role authenticated');
    };
    try {
      await avvia(c1, rossi);
      await avvia(c2, verdi);
      await c1.query('select prendi_opportunita($1)', [id]);
      // Il secondo preme mentre il primo non ha ancora finito: resta in attesa, poi riceve l'errore.
      const secondo = c2.query('select prendi_opportunita($1)', [id]).then(() => 'presa', (e) => e.message);
      await new Promise((r) => setTimeout(r, 100));
      await c1.query('commit');
      assert.match(await secondo, /già stata presa/);
      await c2.query('rollback');
    } finally {
      await c1.end();
      await c2.end();
    }
    assert.equal((await opp(id)).agente_id, rossi);
    assert.equal((await storico(rossi, id)).filter((a) => /^Presa/.test(a.note)).length, 1);
  });

  test("un amministratore che è anche agente la prende per sé", async () => {
    const capo = await t.creaUtente({ nome: 'Socio', ruolo: 'amministratore' });
    const { id } = await inserisci(admin, { nome: 'Per il socio', cap: '40125' });
    await assert.rejects(prendi(capo, id), /agente attivo/);
    await t.come(admin, 'update profili set anche_agente = true where id = $1', [capo]);
    await prendi(capo, id);
    assert.equal((await opp(id)).agente_id, capo);
    // Non può smettere di vendere lasciando opportunità in sospeso.
    await assert.rejects(t.come(admin, 'update profili set anche_agente = false where id = $1', [capo]), /opportunità aperte/);
  });
});

describe('Storico delle azioni', () => {
  let id;
  before(async () => {
    ({ id } = await inserisci(rossi, { nome: 'Con Storico', cap: '40033' }));
  });
  const registra = (chi, tipo, note, quando) =>
    t.come(chi, 'select registra_azione($1, $2, $3, $4)', [id, tipo, note, quando ?? new Date().toISOString()]);

  test('telefonata, email e visita, ciascuna con la sua nota', async () => {
    await registra(rossi, 'telefonata', 'Richiamare lunedì', '2026-01-10T10:00:00Z');
    await registra(rossi, 'email', 'Mandato il listino');
    await registra(admin, 'visita', 'Passato io');
    const s = await storico(rossi, id);
    assert.deepEqual(s.slice(1), [
      { tipo: 'telefonata', note: 'Richiamare lunedì', autore_nome: 'Marco Rossi' },
      { tipo: 'email', note: 'Mandato il listino', autore_nome: 'Marco Rossi' },
      { tipo: 'visita', note: 'Passato io', autore_nome: 'Titolare' },
    ]);
  });

  test('la nota è obbligatoria e il tipo deve essere valido', async () => {
    await assert.rejects(registra(rossi, 'telefonata', '  '), /Scrivi una nota/);
    await assert.rejects(registra(rossi, 'evento', 'finto'), /Scegli il tipo/);
  });

  test("solo l'agente assegnato registra; nessuno modifica o cancella lo storico", async () => {
    await assert.rejects(registra(verdi, 'telefonata', 'intruso'), /non è assegnata a te/);
    for (const chi of [rossi, admin]) {
      await assert.rejects(t.come(chi, `update azioni set note = 'x'`), /permission denied/);
      await assert.rejects(t.come(chi, 'delete from azioni'), /permission denied/);
    }
  });

  test('se cambia agente, lo storico la segue', async () => {
    await t.come(admin, 'select assegna_opportunita($1, $2)', [id, verdi]);
    assert.equal(await vede(rossi, id), false);
    const s = await storico(verdi, id);
    assert.ok(s.some((a) => a.note === 'Mandato il listino' && a.autore_nome === 'Marco Rossi'));
    assert.equal(s.at(-1).note, 'Assegnata a Luca Verdi');
    await assert.rejects(t.come(verdi, 'select assegna_opportunita($1, $2)', [id, rossi]), /riservata all'amministratore/);
  });

  test('persa: serve il motivo, si può riaprire', async () => {
    const persa = (m) => t.come(verdi, 'select segna_persa($1, $2)', [id, m]);
    await assert.rejects(persa(''), /perché è persa/);
    await persa('Ha già un fornitore');
    assert.equal((await opp(id)).stato, 'persa');
    await assert.rejects(registra(verdi, 'telefonata', 'x'), /riaprila/);
    await t.come(verdi, 'select riapri_opportunita($1)', [id]);
    assert.equal((await opp(id)).stato, 'assegnata');
  });
});

describe('Vinta: nasce il cliente', () => {
  const P = piva(1234567);
  let cliente;

  test('serve la partita IVA; il cliente resta all’agente', async () => {
    const { id } = await inserisci(rossi, { nome: 'Bottega Vinta', cap: '40033', indirizzo: 'Via Roma 1' });
    await assert.rejects(vinci(rossi, id, { ragione_sociale: 'Vinta Srl' }), /serve la partita IVA/);
    await assert.rejects(vinci(rossi, id, { partita_iva: P }), /ragione sociale/);
    await assert.rejects(vinci(verdi, id, { partita_iva: P, ragione_sociale: 'Vinta Srl' }), /non è assegnata a te/);
    cliente = await vinci(rossi, id, { partita_iva: P, ragione_sociale: 'Vinta Srl', indirizzo: 'Via Roma 1', cap: '40033' });
    assert.equal((await opp(id)).stato, 'vinta');
    assert.equal((await t.come(rossi, 'select * from clienti')).rows[0].partita_iva, P);
    assert.equal((await t.come(rossi, 'select * from sedi_cliente')).rows[0].principale, true);
    assert.equal((await t.come(verdi, 'select * from clienti')).rowCount, 0);
    assert.equal((await t.come(verdi, 'select * from sedi_cliente')).rowCount, 0);
    await assert.rejects(t.come(admin, 'select elimina_opportunita($1)', [id]), /non si elimina/);
  });

  test('seconda sede dello stesso cliente, anche fuori zona', async () => {
    const r = await inserisci(rossi, { nome: 'Bottega Vinta 2', cap: '20121', partita_iva: P });
    assert.equal(r.esito, 'creata');
    assert.equal(await vinci(rossi, r.id, { partita_iva: P, ragione_sociale: 'Vinta Srl' }), cliente);
    await t.come(rossi, 'select aggiungi_sede($1, $2)', [cliente, JSON.stringify({ cap: '00118', comune: 'Roma' })]);
    const { rows } = await t.sql('select cap, principale from sedi_cliente where cliente_id = $1 order by id', [cliente]);
    assert.deepEqual(rows.map((s) => [s.cap, s.principale]), [['40033', true], ['20121', false], ['00118', false]]);
    await assert.rejects(t.come(verdi, 'select aggiungi_sede($1, $2)', [cliente, '{"cap":"40100"}']), /non è tuo/);
  });

  test('un altro agente non può vincere un cliente già acquisito', async () => {
    const { id } = await inserisci(verdi, { nome: 'Furbo', cap: '40100' });
    await assert.rejects(vinci(verdi, id, { partita_iva: P, ragione_sociale: 'X' }), /cliente di un altro agente/);
    assert.equal((await opp(id)).stato, 'assegnata');
    const r = await inserisci(verdi, { nome: 'Bottega', cap: '40100', partita_iva: P });
    assert.equal(r.esito, 'serve_richiesta');
  });

  test("cambio agente: passano il cliente e le opportunità aperte, non quelle vinte", async () => {
    const { id } = await inserisci(rossi, { nome: 'Terza sede', cap: '40033', partita_iva: P });
    await assert.rejects(t.come(rossi, 'select cambia_agente_cliente($1, $2)', [cliente, verdi]), /riservata/);
    await t.come(rossi, 'select richiedi_cambio_agente($1, $2)', [cliente, 'Troppo lontano']);
    const [q] = await richiesteInAttesa();
    await assert.rejects(decidi(q.id, true), /Scegli il nuovo agente/);
    assert.equal((await richiesteInAttesa()).length, 1, 'resta in attesa');
    await decidi(q.id, true, neri);
    assert.equal((await opp(id)).agente_id, neri);
    assert.equal((await t.come(neri, 'select * from clienti')).rowCount, 1);
    const vinte = await t.sql(`select distinct agente_id from opportunita where stato = 'vinta' and cliente_id = $1`, [cliente]);
    assert.deepEqual(vinte.rows, [{ agente_id: rossi }]);
  });
});

describe('Richieste', () => {
  test('fuori zona: resta inattiva finché l’amministratore non approva', async () => {
    const dati = { nome: 'Fuori Zona', cap: '20121' };
    const r = await inserisci(neri, dati, { azione: { tipo: 'telefonata', note: 'Mi ha chiamato lui' } });
    assert.equal(r.esito, 'serve_richiesta');
    assert.equal((await richiesteInAttesa()).length, 0);
    await inserisci(neri, dati, { motivo: 'È mio cugino', azione: { tipo: 'telefonata', note: 'Mi ha chiamato lui' } });
    await assert.rejects(inserisci(neri, dati, { motivo: 'di nuovo' }), /già una richiesta/);
    const [q] = await richiesteInAttesa();
    assert.equal((await t.sql(`select 1 from opportunita where nome = 'Fuori Zona'`)).rowCount, 0);
    assert.equal((await t.come(verdi, 'select * from richieste')).rowCount, 0);
    await assert.rejects(t.come(neri, 'select decidi_richiesta($1, true)', [q.id]), /riservata/);
    await decidi(q.id, true, null, 'Va bene');
    const { rows } = await t.sql(`select * from opportunita where nome = 'Fuori Zona'`);
    assert.equal(rows[0].agente_id, neri);
    assert.ok((await storico(neri, rows[0].id)).some((a) => a.note === 'Mi ha chiamato lui' && a.autore_nome === 'Sara Neri'));
    await assert.rejects(decidi(q.id, false), /già stata decisa/);
  });

  test("già seguita da un altro: approvando passa di mano, senza doppioni", async () => {
    const { id } = await inserisci(rossi, { nome: 'Contesa Due', cap: '40121' });
    const r = await inserisci(verdi, { nome: 'Contesa Due', cap: '40121' }, { motivo: 'La seguo da anni' });
    assert.equal(r.esito, 'richiesta');
    const [q] = await richiesteInAttesa();
    await decidi(q.id, true);
    assert.equal((await opp(id)).agente_id, verdi);
    assert.equal((await t.sql(`select 1 from opportunita where nome = 'Contesa Due'`)).rowCount, 1);
  });

  test('CAP scoperto: approvando entra nelle zone; il CAP di via diventa quello della città', async () => {
    await t.come(neri, 'select richiedi_cap($1, $2)', ['20121', 'Ho contatti a Milano']);
    const [q] = await richiesteInAttesa();
    assert.equal(q.dati.cap, '20100');
    await decidi(q.id, true);
    assert.equal((await t.come(neri, `select 1 from zone_cap where cap = '20100'`)).rowCount, 1);
    await assert.rejects(t.come(neri, 'select richiedi_cap($1, $2)', ['20122', 'x']), /già tra i tuoi/);
  });

  test('rifiutata: non cambia nulla e la nota arriva all’agente', async () => {
    await inserisci(neri, { nome: 'Rifiutata', cap: '90121' }, { motivo: 'Provo' });
    const [q] = await richiesteInAttesa();
    await decidi(q.id, false, null, 'Troppo lontano');
    assert.equal((await t.sql(`select 1 from opportunita where nome = 'Rifiutata'`)).rowCount, 0);
    const { rows } = await t.come(neri, 'select * from richieste where id = $1', [q.id]);
    assert.equal(rows[0].nota_decisione, 'Troppo lontano');
  });
});

describe('Importazione dopo una fiera', () => {
  const importa = async (chi, righe, da = 'Fiera Cibus') =>
    (await t.come(chi, 'select importa_opportunita($1, $2) as r', [JSON.stringify(righe), da])).rows[0].r;

  test('appaiono libere agli agenti della zona; errori e doppioni restano fuori', async () => {
    const r = await importa(admin, [
      { nome: 'Fiera Bologna', cap: '40128', tipologia: 'Enoteca' },
      { nome: 'Fiera Imola', cap: '40026' },
      { nome: 'Fiera Imola', cap: '40026' },
      { nome: 'Fiera Senza CAP' },
      { nome: 'Fiera Scoperta', cap: '39100' },
      { nome: 'Vinta Srl', cap: '40033' },
    ]);
    assert.equal(r.inserite, 3);
    assert.equal(r.scoperte, 1);
    assert.deepEqual(r.scartate.map((s) => s.riga), [3, 4, 6]);
    const libere = async (chi) =>
      (await t.come(chi, `select nome from opportunita where provenienza = 'Fiera Cibus' and stato = 'nuova' order by nome`)).rows.map((x) => x.nome);
    assert.deepEqual(await libere(rossi), ['Fiera Bologna']);
    assert.deepEqual(await libere(verdi), ['Fiera Bologna']);
    assert.deepEqual(await libere(neri), ['Fiera Imola']);
    // Quando il CAP scoperto viene assegnato, l'opportunità appare da sola.
    await t.come(admin, 'select assegna_cap($1, $2)', [neri, '39100']);
    assert.deepEqual(await libere(neri), ['Fiera Imola', 'Fiera Scoperta']);
  });

  test('si annulla, tranne quelle già prese', async () => {
    const r = await importa(admin, [{ nome: 'Sbagliata 1', cap: '40026' }, { nome: 'Sbagliata 2', cap: '40026' }], 'Errore');
    const { rows } = await t.sql(`select id from opportunita where nome = 'Sbagliata 1'`);
    await prendi(neri, rows[0].id);
    assert.equal((await t.come(admin, 'select annulla_importazione($1) as n', [r.importazione_id])).rows[0].n, 1);
  });

  test("solo l'amministratore importa", async () => {
    await assert.rejects(importa(rossi, [{ nome: 'X', cap: '40121' }]), /riservata/);
  });
});

describe('Permessi', () => {
  test('nessuno scrive direttamente nelle tabelle', async () => {
    for (const chi of [rossi, admin]) {
      await assert.rejects(t.come(chi, `insert into opportunita (nome, cap) values ('x', '40121')`), /permission denied/);
      await assert.rejects(t.come(chi, `update opportunita set agente_id = $1`, [chi]), /permission denied/);
      await assert.rejects(t.come(chi, 'delete from clienti'), /permission denied/);
    }
  });

  test('le funzioni interne non si chiamano dall’app, e senza accesso non si vede nulla', async () => {
    await assert.rejects(t.come(rossi, `select _evento(1, 'finto')`), /permission denied/);
    await assert.rejects(t.come(rossi, `select _nome($1)`, [admin]), /permission denied/);
    for (const x of ['opportunita', 'azioni', 'clienti', 'sedi_cliente', 'richieste', 'opportunita_elenco']) {
      await assert.rejects(t.anonimo(`select * from ${x}`), /permission denied/);
    }
    await assert.rejects(t.anonimo('select prendi_opportunita(1)'), /permission denied/);
    // Nessuna funzione della fase 2 resta aperta ai visitatori.
    const { rows } = await t.sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`);
    assert.deepEqual(rows, []);
  });

  test('il capo agente vede le opportunità aperte dei sub-agenti ma non ci scrive', async () => {
    const { id } = await inserisci(bianchi, { nome: 'Del sub-agente', cap: '40011' });
    assert.equal(await vede(rossi, id), true);
    assert.equal(await vede(verdi, id), false);
    await assert.rejects(t.come(rossi, 'select registra_azione($1, $2, $3)', [id, 'telefonata', 'x']), /non è assegnata a te/);
  });

  test("un agente disattivato e un amministratore senza verifica in due passaggi non vedono né fanno nulla", async () => {
    const ex = await t.creaUtente({ nome: 'Ex Agente' });
    const { id } = await inserisci(admin, { nome: 'Di Ex', cap: '40121' }, { agente: ex });
    await t.come(admin, 'update profili set attivo = false where id = $1', [ex]);
    assert.equal(await vede(ex, id), false);
    await assert.rejects(t.come(ex, 'select registra_azione($1, $2, $3)', [id, 'telefonata', 'x']), /non permessa/);
    const { rowCount } = await t.come(admin, 'select 1 from opportunita', [], { aal: 'aal1' });
    assert.equal(rowCount, 0);
    await assert.rejects(t.come(admin, 'select prendi_opportunita($1)', [id], { aal: 'aal1' }), /non permessa/);
  });

  test("un agente non sposta un'opportunità fuori dalla sua zona modificandola", async () => {
    const { id } = await inserisci(rossi, { nome: 'Da modificare', cap: '40033' });
    const modifica = (chi, dati) => t.come(chi, 'select modifica_opportunita($1, $2)', [id, JSON.stringify(dati)]);
    await modifica(rossi, { nome: 'Da modificare', cap: '40033', telefono: '051 123' });
    assert.equal((await opp(id)).telefono, '051 123');
    await assert.rejects(modifica(rossi, { nome: 'Da modificare', cap: '20121' }), /non è tra i tuoi/);
    await assert.rejects(modifica(verdi, { nome: 'Mia', cap: '40033' }), /non è assegnata a te/);
  });

  test('ogni modifica resta in audit_log', async () => {
    const { rows } = await t.sql(`select distinct tabella from audit_log`);
    for (const x of ['opportunita', 'azioni', 'clienti', 'sedi_cliente', 'richieste']) {
      assert.ok(rows.some((r) => r.tabella === x), x);
    }
  });

  test('rieseguire questa migrazione sopra le successive è rifiutato per intero, senza toccare i dati', async () => {
    const foto = async () => {
      const f = {};
      for (const x of ['opportunita', 'azioni', 'clienti', 'sedi_cliente', 'richieste', 'profili', 'zone_cap']) {
        f[x] = (await t.sql(`select md5(string_agg(x::text, '' order by x::text)) from ${x} x`)).rows;
      }
      return f;
    };
    const prima = await foto();
    // L'agenda ha aggiunto colonne alla vista: il database si ferma prima di riportare indietro le funzioni.
    await assert.rejects(t.sql(readFileSync(migrazione, 'utf8')), /cannot drop columns from view/);
    await t.sql('rollback');
    assert.deepEqual(await foto(), prima);
  });
});
