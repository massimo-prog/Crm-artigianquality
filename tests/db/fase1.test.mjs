// Test automatici della Fase 1 "Base".
// Criterio di chiusura della fase (dalla specifica):
//   1. due agenti non possono avere lo stesso CAP;
//   2. un agente non legge i dati di un altro.
// In più: storico zone, audit_log immutabile, ruoli e verifica in due passaggi.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { creaDatabase } from './helpers.mjs';

let t;
let admin, rossi, bianchi, verdi;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Amministratore', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  verdi = await t.creaUtente({ nome: 'Luca Verdi' });
  bianchi = await t.creaUtente({ nome: 'Giulia Bianchi', capo: rossi });
});

after(async () => {
  await t?.chiudi();
});

const capDi = async (agente) =>
  (await t.sql('select cap from zone_cap where agente_id = $1 order by cap', [agente])).rows.map((r) => r.cap);

describe('Criterio 1: un CAP appartiene a un solo agente', () => {
  test("l'amministratore assegna CAP singoli e intervalli", async () => {
    const { rows } = await t.come(admin, 'select assegna_cap($1, $2) as n', [rossi, '20121-20125, 20131']);
    assert.equal(rows[0].n, 6);
    assert.deepEqual(await capDi(rossi), ['20121', '20122', '20123', '20124', '20125', '20131']);
  });

  test('assegnare un CAP già occupato fallisce, indica l\'agente attuale e non cambia nulla', async () => {
    await assert.rejects(
      t.come(admin, 'select assegna_cap($1, $2)', [verdi, '20125-20127']),
      (e) => {
        assert.equal(e.code, '23505');
        assert.match(e.message, /Esclusiva violata/);
        assert.match(e.message, /20125 \(Marco Rossi\)/);
        return true;
      },
    );
    // Nemmeno i CAP liberi dell'intervallo (20126, 20127) sono stati assegnati.
    assert.deepEqual(await capDi(verdi), []);
    assert.equal((await capDi(rossi)).length, 6);
  });

  test('anche scrivendo direttamente nella tabella il database rifiuta il doppione', async () => {
    await assert.rejects(
      t.come(admin, 'insert into zone_cap (cap, agente_id) values ($1, $2)', ['20121', verdi]),
      (e) => e.code === '23505' && /già assegnato a Marco Rossi/.test(e.message),
    );
    // Neppure il proprietario del database (editor SQL) riesce a duplicare il CAP.
    await assert.rejects(
      t.sql('insert into zone_cap (cap, agente_id) values ($1, $2)', ['20121', verdi]),
      (e) => e.code === '23505',
    );
  });

  test('un upsert non può sovrascrivere in silenzio un CAP occupato', async () => {
    await assert.rejects(
      t.come(
        admin,
        `insert into zone_cap (cap, agente_id) values ($1, $2)
         on conflict (cap) do update set agente_id = excluded.agente_id`,
        ['20122', verdi],
      ),
      (e) => e.code === '23505',
    );
    assert.equal((await t.sql(`select agente_id from zone_cap where cap = '20122'`)).rows[0].agente_id, rossi);
  });

  test('lo spostamento è un\'unica operazione e scrive lo storico', async () => {
    const { rows } = await t.come(admin, 'select sposta_cap($1, $2) as n', ['20131', verdi]);
    assert.equal(rows[0].n, 1);
    assert.deepEqual(await capDi(verdi), ['20131']);

    const storico = (
      await t.sql(`select agente_id, al from zone_storico where cap = '20131' order by dal, id`)
    ).rows;
    assert.equal(storico.length, 2);
    assert.equal(storico[0].agente_id, rossi);
    assert.ok(storico[0].al, 'il periodo di Rossi è chiuso');
    assert.equal(storico[1].agente_id, verdi);
    assert.equal(storico[1].al, null, 'il periodo di Verdi è aperto');
  });

  test('liberare un CAP lo rende zona scoperta e chiude lo storico', async () => {
    const { rows } = await t.come(admin, 'select libera_cap($1) as n', ['20131']);
    assert.equal(rows[0].n, 1);
    assert.deepEqual(await capDi(verdi), []);
    const aperti = await t.sql(`select count(*)::int as n from zone_storico where cap = '20131' and al is null`);
    assert.equal(aperti.rows[0].n, 0);
  });

  test('più di 500 CAP in una volta sola è rifiutato', async () => {
    await assert.rejects(
      t.come(admin, 'select assegna_cap($1, $2)', [verdi, '30000-30500']),
      /500 CAP/,
    );
  });

  test('un formato non valido è rifiutato', async () => {
    await assert.rejects(t.come(admin, 'select assegna_cap($1, $2)', [verdi, '2012, abc']), /Formato non valido/);
    await assert.rejects(t.come(admin, 'select assegna_cap($1, $2)', [verdi, '20130-20120']), /Formato non valido/);
  });

  test("un agente non può assegnarsi CAP né toglierli ad altri", async () => {
    await assert.rejects(t.come(verdi, 'select assegna_cap($1, $2)', [verdi, '40121']), (e) => e.code === '42501');
    await assert.rejects(
      t.come(verdi, 'insert into zone_cap (cap, agente_id) values ($1, $2)', ['40121', verdi]),
      (e) => e.code === '42501',
    );
    await t.come(verdi, `delete from zone_cap where cap = '20121'`);
    await t.come(verdi, `update zone_cap set agente_id = $1 where cap = '20121'`, [verdi]);
    assert.equal((await t.sql(`select agente_id from zone_cap where cap = '20121'`)).rows[0].agente_id, rossi);
  });

  test("senza verifica in due passaggi l'amministratore non ha i poteri", async () => {
    await assert.rejects(
      t.come(admin, 'select assegna_cap($1, $2)', [verdi, '40121'], { aal: 'aal1' }),
      (e) => e.code === '42501',
    );
    const { rows } = await t.come(admin, 'select is_admin() as a', [], { aal: 'aal1' });
    assert.equal(rows[0].a, false);
  });
});

describe('Criterio 2: un agente non legge i dati di un altro', () => {
  before(async () => {
    await t.come(admin, 'select assegna_cap($1, $2)', [verdi, '10121-10123']);
    await t.come(admin, 'select assegna_cap($1, $2)', [bianchi, '40121']);
  });

  test('zone: ogni agente vede solo i propri CAP', async () => {
    const r = (await t.come(verdi, 'select cap, agente_id from zone_cap')).rows;
    assert.deepEqual(r.map((x) => x.cap).sort(), ['10121', '10122', '10123']);
    assert.ok(r.every((x) => x.agente_id === verdi));

    const altrui = await t.come(verdi, 'select * from zone_cap where agente_id = $1', [rossi]);
    assert.equal(altrui.rowCount, 0, 'nessuna riga restituita');
  });

  test("profili: l'agente vede solo sé stesso", async () => {
    const r = (await t.come(verdi, 'select id from profili')).rows;
    assert.deepEqual(r.map((x) => x.id), [verdi]);
  });

  test('il capo agente vede il profilo dei suoi sub-agenti, il sub-agente non vede il capo', async () => {
    const capo = (await t.come(rossi, 'select id from profili order by nome')).rows.map((x) => x.id).sort();
    assert.deepEqual(capo, [rossi, bianchi].sort());
    const sub = (await t.come(bianchi, 'select id from profili')).rows.map((x) => x.id);
    assert.deepEqual(sub, [bianchi]);
    // Il capo non vede però le zone del sub-agente.
    assert.equal((await t.come(rossi, 'select * from zone_cap where agente_id = $1', [bianchi])).rowCount, 0);
  });

  test('aliquote e storico zone: solo i propri', async () => {
    const al = (await t.come(verdi, 'select agente_id from aliquote')).rows;
    assert.ok(al.length >= 1);
    assert.ok(al.every((x) => x.agente_id === verdi));

    const st = (await t.come(verdi, 'select agente_id from zone_storico')).rows;
    assert.ok(st.length >= 1);
    assert.ok(st.every((x) => x.agente_id === verdi), 'Verdi non vede lo storico di 20131 passato da Rossi');
  });

  test("audit_log: l'agente non lo legge, l'amministratore sì", async () => {
    assert.equal((await t.come(verdi, 'select * from audit_log')).rowCount, 0);
    assert.ok((await t.come(admin, 'select * from audit_log')).rowCount > 0);
  });

  test("l'amministratore vede tutti", async () => {
    const r = (await t.come(admin, 'select count(*)::int as n from profili')).rows[0].n;
    assert.equal(r, 4);
    const z = (await t.come(admin, 'select count(distinct agente_id)::int as n from zone_cap')).rows[0].n;
    assert.equal(z, 3);
  });

  test('un visitatore non collegato non legge nulla', async () => {
    for (const tab of ['profili', 'zone_cap', 'aliquote', 'zone_storico', 'audit_log', 'config']) {
      await assert.rejects(t.anonimo(`select * from ${tab}`), (e) => e.code === '42501', tab);
    }
  });

  test('un agente disattivato non vede più le sue zone', async () => {
    const ex = await t.creaUtente({ nome: 'Ex Agente' });
    await t.come(admin, 'select assegna_cap($1, $2)', [ex, '50121']);
    assert.equal((await t.come(ex, 'select * from zone_cap')).rowCount, 1);
    await t.come(admin, 'update profili set attivo = false where id = $1', [ex]);
    assert.equal((await t.come(ex, 'select * from zone_cap')).rowCount, 0);
    assert.equal((await t.come(ex, 'select * from aliquote')).rowCount, 0);
  });
});

describe('Ruoli, sub-agenti e aliquote', () => {
  test("un agente non può promuoversi amministratore né cambiare il proprio capo", async () => {
    await t.come(verdi, `update profili set ruolo = 'amministratore' where id = $1`, [verdi]);
    await t.come(verdi, `update profili set capo_agente_id = $2 where id = $1`, [verdi, rossi]);
    const r = (await t.sql('select ruolo, capo_agente_id from profili where id = $1', [verdi])).rows[0];
    assert.equal(r.ruolo, 'agente');
    assert.equal(r.capo_agente_id, null);
  });

  test("un agente non può crearsi un profilo né modificare le aliquote", async () => {
    await assert.rejects(
      t.come(verdi, `insert into aliquote (agente_id, provvigione_diretta, valida_dal) values ($1, 50, '2030-01-01')`, [verdi]),
      (e) => e.code === '42501',
    );
    await t.come(verdi, 'update aliquote set provvigione_diretta = 50 where agente_id = $1', [verdi]);
    const r = (await t.sql('select provvigione_diretta from aliquote where agente_id = $1', [verdi])).rows;
    assert.ok(r.every((x) => Number(x.provvigione_diretta) === 10));
  });

  test('ogni nuovo agente parte con 10% diretta e 2% sui sub-agenti', async () => {
    const r = (await t.sql('select provvigione_diretta, provvigione_sub from aliquote_correnti where agente_id = $1', [rossi])).rows[0];
    assert.equal(Number(r.provvigione_diretta), 10);
    assert.equal(Number(r.provvigione_sub), 2);
  });

  test('una nuova aliquota futura non cambia quella in vigore oggi', async () => {
    await t.come(admin, `insert into aliquote (agente_id, provvigione_diretta, valida_dal) values ($1, 12, current_date + 30)`, [rossi]);
    const r = (await t.come(rossi, 'select provvigione_diretta from aliquote_correnti')).rows[0];
    assert.equal(Number(r.provvigione_diretta), 10);
  });

  test("un'aliquota non si retrodata e quella già in vigore non si modifica", async () => {
    await assert.rejects(
      t.come(admin, `insert into aliquote (agente_id, provvigione_diretta, valida_dal) values ($1, 12, current_date - 10)`, [verdi]),
      /nel passato/,
    );
    await t.sql(`insert into aliquote (agente_id, provvigione_diretta, valida_dal) values ($1, 8, current_date - 100)`, [verdi]);
    await assert.rejects(
      t.come(admin, `update aliquote set provvigione_diretta = 9 where agente_id = $1 and valida_dal < current_date`, [verdi]),
      /già in vigore/,
    );
  });

  test('un solo livello: un sub-agente non può avere a sua volta sub-agenti', async () => {
    await assert.rejects(
      t.come(admin, 'update profili set capo_agente_id = $2 where id = $1', [verdi, bianchi]),
      /solo livello/,
    );
    await assert.rejects(
      t.come(admin, 'update profili set capo_agente_id = $2 where id = $1', [rossi, verdi]),
      /ha già dei sub-agenti/,
    );
    await assert.rejects(
      t.come(admin, 'update profili set capo_agente_id = id where id = $1', [verdi]),
      (e) => e.code === '23514',
    );
  });

  test("l'amministratore non può togliersi da solo il ruolo", async () => {
    await assert.rejects(
      t.come(admin, `update profili set ruolo = 'agente' where id = $1`, [admin]),
      /tuo ruolo/,
    );
  });

  test('i CAP si assegnano solo ad agenti attivi', async () => {
    await assert.rejects(t.come(admin, 'select assegna_cap($1, $2)', [admin, '60121']), /solo agli agenti/);
  });
});

describe('Storico delle modifiche (audit_log)', () => {
  test('ogni assegnazione di CAP lascia una traccia con autore', async () => {
    const r = (
      await t.sql(`select utente_id, azione from audit_log where tabella = 'zone_cap' and record_id = '20121' order by id`)
    ).rows;
    assert.equal(r[0].azione, 'INSERT');
    assert.equal(r[0].utente_id, admin);
  });

  test("lo storico non si modifica né si cancella, nemmeno dall'amministratore del database", async () => {
    await assert.rejects(t.sql('update audit_log set azione = $1', ['DELETE']), /non si modifica/);
    await assert.rejects(t.sql('delete from audit_log'), /non si modifica/);
    await assert.rejects(t.sql('truncate audit_log'), /non si modifica/);
    await assert.rejects(t.come(admin, 'delete from audit_log'), (e) => e.code === '42501');
  });
});

describe('Configurazione', () => {
  test("solo l'amministratore modifica l'email dell'ufficio ordini e il tetto di sconto", async () => {
    await t.come(verdi, `update config set tetto_sconto = 50`);
    assert.equal(Number((await t.sql('select tetto_sconto from config')).rows[0].tetto_sconto), 15);
    await t.come(admin, `update config set email_ufficio_ordini = 'ordini@esempio.it'`);
    assert.equal((await t.come(verdi, 'select email_ufficio_ordini from config')).rows[0].email_ufficio_ordini, 'ordini@esempio.it');
  });
});
