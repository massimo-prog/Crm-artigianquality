// Prontuario di vendita: bozze, pubblicazione e permessi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaDatabase } from './helpers.mjs';

const migrazione = new URL('../../supabase/migrations/20261223210000_prontuario.sql', import.meta.url);
let t;
let admin, rossi, magazzino;

before(async () => {
  t = await creaDatabase();
  admin = await t.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
  rossi = await t.creaUtente({ nome: 'Marco Rossi' });
  magazzino = await t.creaUtente({ nome: 'Magazzino', ruolo: 'logistica' });
});
after(async () => {
  await t?.chiudi();
});

const elenco = async (chi) => (await t.come(chi, 'select * from prontuario_elenco()')).rows;
const salva = async (chi, id, p, o) =>
  (await t.come(chi, 'select salva_scheda_prontuario($1, $2) as id', [id, JSON.stringify(p)], o)).rows[0].id;
const scheda = (altro) => ({ sezione: 'obiezioni', titolo: 'Prova', risposta: 'Risposta', ...altro });

test('le prime schede sono tutte bozze: le vede solo l’amministratore', async () => {
  const tutte = await elenco(admin);
  assert.deepEqual([...new Set(tutte.map((s) => s.sezione))].sort(), ['confronti', 'obiezioni', 'punti_forti']);
  assert.ok(tutte.every((s) => !s.pubblicata));
  assert.deepEqual(await elenco(rossi), []);
});

test('pubblica solo le bozze senza niente da confermare', async () => {
  const pronte = (await elenco(admin)).filter((s) => !s.da_verificare).length;
  await assert.rejects(t.come(rossi, 'select pubblica_prontuario()'), /riservata/);
  assert.equal((await t.come(admin, 'select pubblica_prontuario() as n')).rows[0].n, pronte);
  const viste = await elenco(rossi);
  assert.equal(viste.length, pronte);
  assert.ok(viste.every((s) => s.da_verificare === null));
  assert.ok((await elenco(admin)).length > pronte);
});

test('una scheda con qualcosa da confermare non si pubblica e la nota non arriva agli agenti', async () => {
  await assert.rejects(salva(admin, null, scheda({ da_verificare: 'Chiedere', pubblicata: true })), /da confermare/);
  const id = await salva(admin, null, scheda({ da_verificare: 'Chiedere' }));
  assert.ok(!(await elenco(rossi)).some((s) => s.id === id));
  await salva(admin, id, scheda({ titolo: ' Corretta ', da_verificare: ' ', pubblicata: true }));
  assert.equal((await elenco(rossi)).find((s) => s.id === id).titolo, 'Corretta');
  await salva(admin, id, scheda({ pubblicata: false }));
  assert.ok(!(await elenco(rossi)).some((s) => s.id === id));
  await t.come(admin, 'select togli_scheda_prontuario($1)', [id]);
  await assert.rejects(salva(admin, id, scheda()), /non esiste più/);
});

test('controlla i campi', async () => {
  await assert.rejects(salva(admin, null, scheda({ titolo: ' ' })), /titolo/);
  await assert.rejects(salva(admin, null, scheda({ risposta: '' })), /risposta/);
  await assert.rejects(salva(admin, null, scheda({ sezione: 'x' })), /sezione/);
  await assert.rejects(salva(admin, null, scheda({ risposta: 'x'.repeat(2001) })), /troppo lungo/);
});

test('scrive solo l’amministratore; logistica e visitatori non leggono', async () => {
  await assert.rejects(salva(rossi, null, scheda()), /riservata/);
  await assert.rejects(salva(admin, null, scheda(), { aal: 'aal1' }), /riservata/);
  await assert.rejects(t.come(rossi, 'select togli_scheda_prontuario(1)'), /riservata/);
  await assert.rejects(t.come(rossi, 'select * from prontuario'), /permission denied/);
  await assert.rejects(elenco(magazzino), /non permessa/);
  await assert.rejects(t.anonimo('select * from prontuario_elenco()'), /permission denied/);
});

test('eseguire la migrazione una seconda volta non tocca le schede', async () => {
  const prima = await elenco(admin);
  await t.sql(readFileSync(migrazione, 'utf8'));
  assert.deepEqual(await elenco(admin), prima);
});

test('la correzione sugli estratti vegetali aggiorna le bozze ma non le schede toccate a mano', async () => {
  const file = readFileSync(new URL('../../supabase/migrations/20261223220000_prontuario_estratti.sql', import.meta.url), 'utf8');
  const nitriti = (await elenco(admin)).find((s) => s.titolo === 'I nitriti fanno male?');
  assert.match(nitriti.risposta, /spinacio/);
  assert.ok(!nitriti.pubblicata && nitriti.da_verificare);

  assert.match((await elenco(admin)).find((s) => s.titolo === 'Da dove viene il tartufo?').risposta, /Cagli/);

  // Tabella come dopo il primo file, con una scheda già corretta dall'amministratore.
  await t.sql('delete from prontuario');
  await t.sql(readFileSync(migrazione, 'utf8'));
  const classica = (await elenco(admin)).find((s) => s.titolo.startsWith('Classica:'));
  await salva(admin, classica.id, scheda({ sezione: 'punti_forti', titolo: classica.titolo, risposta: 'Scritta a mano' }));
  await t.sql(file);
  const dopo = await elenco(admin);
  assert.equal(dopo.find((s) => s.id === classica.id).risposta, 'Scritta a mano');
  assert.ok(dopo.some((s) => s.titolo === 'Senza nitriti aggiunti è sicura?'));
  await t.sql(file);
  assert.deepEqual(await elenco(admin), dopo);

  // Dopo una versione precedente del file, eseguita dall'SQL Editor.
  await t.sql(`update prontuario set risposta = 'Versione precedente', aggiornata_il = clock_timestamp() where titolo = 'I nitriti fanno male?'`);
  await t.sql(file);
  assert.match((await elenco(admin)).find((s) => s.titolo === 'I nitriti fanno male?').risposta, /senza nitriti e nitrati aggiunti/);
});

test('le schede dal manuale: nuove in bozza, correzioni solo sui testi originali', async () => {
  const leggi = (n) => readFileSync(new URL(`../../supabase/migrations/${n}.sql`, import.meta.url), 'utf8');
  const manuale = leggi('20261225110000_prontuario_manuale');
  const trova = async (titolo) => (await elenco(admin)).find((s) => s.titolo === titolo);
  const daCapo = async () => {
    await t.sql('delete from prontuario');
    await t.sql(readFileSync(migrazione, 'utf8'));
    await t.sql(leggi('20261223220000_prontuario_estratti'));
  };

  // Caso normale: le schede pronte sono già pubblicate.
  await daCapo();
  await t.come(admin, 'select pubblica_prontuario()');
  await t.sql(manuale);
  const assaggio = await trova('Come farla assaggiare');
  assert.ok(assaggio.pubblicata);
  assert.match(assaggio.approfondimento, /annusare/);
  assert.doesNotMatch((await trova('Classica: che cosa la rende diversa')).da_verificare, /2021/);
  assert.match((await trova('È meno rosa delle altre')).risposta, /tenue/);
  assert.match((await trova('Mortadella Bologna IGP, in generale')).approfondimento, /venire i suini$/);
  const prima = await elenco(admin);
  await t.sql(manuale);
  assert.deepEqual(await elenco(admin), prima);

  // Le correzioni fatte a mano restano.
  await daCapo();
  const a = await trova('Come farla assaggiare');
  await salva(admin, a.id, { ...a, approfondimento: 'Mio' });
  await t.sql(manuale);
  assert.equal((await trova('Come farla assaggiare')).approfondimento, 'Mio');
});

test('le schede nuove del manuale nascono in bozza e, se tolte, non tornano', async () => {
  const manuale = readFileSync(new URL('../../supabase/migrations/20261225110000_prontuario_manuale.sql', import.meta.url), 'utf8');
  const u = await creaDatabase();
  try {
    const capo = await u.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
    const nuova = async () => (await u.sql(`select * from prontuario where titolo = 'Quanto ci guadagno?'`)).rows[0];
    const s = await nuova();
    assert.equal(s.pubblicata, false);
    assert.equal(s.da_verificare, null);
    await u.come(capo, 'select togli_scheda_prontuario($1)', [s.id]);
    await u.sql(manuale);
    assert.equal(await nuova(), undefined);
  } finally {
    await u.chiudi();
  }
});

test('i nove confronti nuovi nascono in bozza e non si duplicano', async () => {
  const file = ['20261225160000_prontuario_confronti', '20261226120000_prontuario_santo_e_bio', '20261228110000_prontuario_gloriosa']
    .map((n) => readFileSync(new URL(`../../supabase/migrations/${n}.sql`, import.meta.url), 'utf8')).join('\n');
  const u = await creaDatabase();
  try {
    const capo = await u.creaUtente({ nome: 'Titolare', ruolo: 'amministratore' });
    const nuove = async () =>
      (await u.sql(`select * from prontuario where titolo ~ 'Zivieri|Franceschini|Alcisa|BBS|Capitelli|Villani|Pedrazzoli|Savigni|Negrini' order by id`)).rows;
    const prima = await nuove();
    assert.equal(prima.length, 9);
    assert.ok(prima.every((s) => s.sezione === 'confronti' && !s.pubblicata && s.fonti));
    assert.ok(prima.every((s) => s.da_verificare === null));
    await u.come(capo, 'select togli_scheda_prontuario($1)', [prima[0].id]);
    await u.sql(file);
    assert.deepEqual(await nuove(), prima.slice(1));

    // Dopo la prima versione del file: nota sulla Pavanese e altre avvertenze per Pedrazzoli.
    await u.sql(`update prontuario set da_verificare = 'Online non ho trovato una mortadella Savigni venduta come biologica' where titolo ~ 'Savigni'`);
    await u.sql(`update prontuario set evita = 'Usare come differenza il biologico, il glutine, il latte, i polifosfati o la carne italiana: siamo alla pari o lo dichiarano anche loro.' where titolo ~ 'Pedrazzoli'`);
    await u.sql(file);
    assert.ok((await nuove()).every((s) => s.da_verificare === null));
    assert.match((await nuove()).find((s) => /Pedrazzoli/.test(s.titolo)).evita, /l'origine della carne/);
  } finally {
    await u.chiudi();
  }
});
