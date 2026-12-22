// Un amministratore può essere anche agente, con lo stesso account.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const migrazione = new URL('../../supabase/migrations/20261222150000_amministratore_agente.sql', import.meta.url);

let t;
let admin, altro, rossi, verdi;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
  altro = await t.creaUtente({ nome: 'Ufficio', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  verdi = await t.creaUtente({ nome: 'Luca Verdi' });
});

after(async () => {
  await t?.chiudi();
});

const imposta = (id, valore, chi = admin) => t.come(chi, 'update profili set anche_agente = $2 where id = $1', [id, valore]);
const aliquoteDi = async (id) => (await t.sql('select * from aliquote where agente_id = $1', [id])).rows;

describe('Amministratore che è anche agente', () => {
  test('finché non lo si attiva, un amministratore non ha CAP, aliquote né sub-agenti', async () => {
    assert.equal((await aliquoteDi(admin)).length, 0);
    await assert.rejects(t.come(admin, 'select assegna_cap($1, $2)', [admin, '40011']), /solo agli agenti/);
    await assert.rejects(
      t.come(admin, 'update profili set capo_agente_id = $2 where id = $1', [rossi, admin]),
      /deve essere un agente/,
    );
  });

  test('un agente non può attivarlo, né senza verifica in due passaggi', async () => {
    await imposta(admin, true, verdi);
    await imposta(verdi, true, verdi);
    await t.come(admin, 'update profili set anche_agente = true where id = $1', [admin], { aal: 'aal1' });
    assert.equal((await t.sql('select count(*)::int as n from profili where anche_agente')).rows[0].n, 0);
  });

  test('attivandolo su di sé riceve le aliquote iniziali e resta amministratore', async () => {
    await imposta(admin, true);
    const al = await aliquoteDi(admin);
    assert.equal(al.length, 1);
    assert.equal(Number(al[0].provvigione_diretta), 10);
    assert.equal(Number(al[0].provvigione_sub), 2);
    assert.equal((await t.come(admin, 'select is_admin() as a')).rows[0].a, true);
  });

  test('può avere CAP e sub-agenti', async () => {
    assert.equal((await t.come(admin, 'select assegna_cap($1, $2) as n', [admin, '40011-40012'])).rows[0].n, 2);
    await t.come(admin, 'update profili set capo_agente_id = $2 where id = $1', [rossi, admin]);
    assert.equal((await t.sql('select capo_agente_id from profili where id = $1', [rossi])).rows[0].capo_agente_id, admin);
    // Resta un solo livello.
    await assert.rejects(
      t.come(admin, 'update profili set capo_agente_id = $2 where id = $1', [admin, verdi]),
      /ha già dei sub-agenti/,
    );
  });

  test("gli agenti continuano a vedere solo i propri dati", async () => {
    assert.equal((await t.come(verdi, 'select * from zone_cap')).rowCount, 0);
    assert.deepEqual((await t.come(rossi, 'select id from profili')).rows.map((r) => r.id), [rossi]);
  });

  test('non si toglie finché ha sub-agenti o CAP, poi sì', async () => {
    await assert.rejects(imposta(admin, false), /ha dei sub-agenti/);
    await t.come(admin, 'update profili set capo_agente_id = null where id = $1', [rossi]);
    await assert.rejects(imposta(admin, false), /ha dei CAP assegnati/);
    await t.come(admin, 'select libera_cap($1, $2)', ['40011-40012', admin]);
    await imposta(admin, false);
    await assert.rejects(t.come(admin, 'select assegna_cap($1, $2)', [admin, '40011']), /solo agli agenti/);
  });

  test('riattivandolo conserva le aliquote che aveva', async () => {
    await t.sql('update aliquote set provvigione_diretta = 15 where agente_id = $1', [admin]);
    await imposta(admin, true);
    const al = await aliquoteDi(admin);
    assert.equal(al.length, 1);
    assert.equal(Number(al[0].provvigione_diretta), 15);
  });

  test('può essere sub-agente, e va reso agente diretto prima di toglierlo', async () => {
    await imposta(altro, true);
    await t.come(admin, 'update profili set capo_agente_id = $2 where id = $1', [altro, verdi]);
    await assert.rejects(imposta(altro, false), /agente diretto/);
  });

  test('per un agente il valore resta falso', async () => {
    await imposta(verdi, true);
    assert.equal((await t.sql('select anche_agente from profili where id = $1', [verdi])).rows[0].anche_agente, false);
  });

  test('un agente con CAP non diventa amministratore se smette di vendere', async () => {
    await t.come(admin, 'select assegna_cap($1, $2)', [rossi, '40033']);
    await assert.rejects(
      t.come(admin, `update profili set ruolo = 'amministratore' where id = $1`, [rossi]),
      /ha dei CAP assegnati/,
    );
    await t.come(admin, `update profili set ruolo = 'amministratore', anche_agente = true where id = $1`, [rossi]);
    assert.equal((await t.sql('select * from zone_cap where agente_id = $1', [rossi])).rowCount, 1);
  });

  test('un sub-agente diventa amministratore e torna agente senza perdere CAP, aliquote e capo', async () => {
    const neri = await t.creaUtente({ nome: 'Anna Neri', capo: verdi });
    await t.come(admin, 'select assegna_cap($1, $2)', [neri, '40050']);
    const foto = async () => ({
      capo: (await t.sql('select capo_agente_id from profili where id = $1', [neri])).rows,
      cap: (await t.sql('select cap from zone_cap where agente_id = $1', [neri])).rows,
      aliquote: await aliquoteDi(neri),
    });
    const prima = await foto();
    const isAdmin = async (aal) => (await t.come(neri, 'select is_admin() as a', [], { aal })).rows[0].a;

    // Un agente non può farlo da solo.
    await t.come(neri, `update profili set ruolo = 'amministratore', anche_agente = true where id = $1`, [neri]);
    assert.equal(await isAdmin('aal2'), false);

    await t.come(admin, `update profili set ruolo = 'amministratore', anche_agente = true where id = $1`, [neri]);
    assert.deepEqual(await foto(), prima);
    assert.equal(await isAdmin('aal2'), true);
    assert.equal(await isAdmin('aal1'), false, 'serve la verifica in due passaggi');

    await t.come(admin, `update profili set ruolo = 'agente' where id = $1`, [neri]);
    assert.deepEqual(await foto(), prima);
    assert.equal(await isAdmin('aal2'), false);
  });

  test('eseguire la migrazione una seconda volta non cambia i dati', async () => {
    const foto = async () => ({
      p: (await t.sql('select * from profili order by id')).rows,
      a: (await t.sql('select * from aliquote order by id')).rows,
      z: (await t.sql('select * from zone_cap order by cap, agente_id')).rows,
    });
    const prima = await foto();
    await t.sql(readFileSync(migrazione, 'utf8'));
    assert.deepEqual(await foto(), prima);
  });
});
