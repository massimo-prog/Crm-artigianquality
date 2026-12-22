// Zone per città: le città con più CAP aggiunte dopo e i CAP che sembravano di un'altra città.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const script = readFileSync(new URL('../../supabase/migrations/20261223090000_zone_per_citta.sql', import.meta.url), 'utf8');
let t, admin, rossi, verdi;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Amministratore', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  verdi = await t.creaUtente({ nome: 'Luca Verdi' });
});
after(() => t?.chiudi());

const capDi = async (a) => (await t.sql('select cap from zone_cap where agente_id = $1 order by cap', [a])).rows.map((r) => r.cap);

describe('Zone per città', () => {
  test('Oristano e Gorizia si assegnano e non sono Cagliari e Trieste', async () => {
    await t.come(admin, 'select assegna_cap($1, $2)', [rossi, '09170, 34170']);
    await t.come(admin, 'select assegna_cap($1, $2)', [verdi, '09100, 34100']);
    const agenti = async (cap) => (await t.come(admin, 'select agenti_del_cap($1) as a', [cap])).rows.map((r) => r.a);
    assert.deepEqual(await agenti('09170'), [rossi]);
    assert.deepEqual(await agenti('09121'), [verdi]);
    assert.deepEqual(await agenti('34170'), [rossi]);
  });

  test('chi aveva i CAP di via tiene la città, anche se disattivato, e le altre zone non cambiano', async () => {
    const neri = await t.creaUtente({ nome: 'Anna Neri' });
    // Com'era prima dello script: i CAP di via di La Spezia erano assegnabili.
    await t.sql("delete from cap_generici where cap = '19100'");
    await t.come(admin, 'select assegna_cap($1, $2)', [neri, '19121-19126, 40033, 40100']);
    await t.sql('update profili set attivo = false where id = $1', [neri]);
    await t.sql(script);
    assert.deepEqual(await capDi(neri), ['19100', '40033', '40100']);
    const { rows } = await t.sql('select cap from zone_storico where agente_id = $1 and al is null order by cap', [neri]);
    assert.deepEqual(rows.map((r) => r.cap), ['19100', '40033', '40100']);
    await t.sql(script);
    assert.deepEqual(await capDi(neri), ['19100', '40033', '40100']);
    await assert.rejects(t.come(admin, 'select assegna_cap($1, $2)', [neri, '40011']), /non è attivo/);
  });
});
