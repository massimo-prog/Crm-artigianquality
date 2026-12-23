// Funzione server invia-ordine, con Supabase e Brevo simulati.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

let gestisci;
let chiamate;
let brevo;
let prepara;
let concludi;
const env = {
  SUPABASE_URL: 'https://prova.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'servizio', BREVO_API_KEY: 'chiave',
};

const INVIO = {
  invio: 5, mittente: 'crm@esempio.it', destinatario: 'ordini@esempio.it', copia: 'rossi@esempio.it',
  oggetto: 'Nuovo ordine - Da Mario - Rossi',
  contenuto: {
    numero: 12, modificato: false, cliente: 'Da Mario <b>& Figli', partita_iva: '00000000000', consegna: 'Via Roma 1, 40033',
    agente: 'Rossi', note: null, data: '22/12/2026', kg: 26, totale: 1374.4,
    righe: [{ nome: 'Mortadella Classica', peso_kg: 13, pezzi: 2, prezzo_kg: 16, sconto: 10, imponibile: 1374.4 }],
  },
};
const json = (status, b) => new Response(JSON.stringify(b), { status });

before(async () => {
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (f) => { gestisci = f; } };
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    chiamate.push({ u, h: init.headers, b: JSON.parse(init.body) });
    if (u.endsWith('/prepara_invio')) return prepara();
    if (u.endsWith('/concludi_invio')) return concludi();
    if (u === 'https://api.brevo.com/v3/smtp/email') return brevo();
    throw new Error(u);
  };
  await import('../../supabase/functions/invia-ordine/index.ts');
});

beforeEach(() => {
  chiamate = [];
  env.BREVO_API_KEY = 'chiave';
  prepara = () => json(200, INVIO);
  brevo = () => json(201, { messageId: '<1@brevo>' });
  concludi = () => new Response(null, { status: 204 });
});

const chiama = async (ordine = 12, headers = { Authorization: 'Bearer utente' }) => {
  const r = await gestisci(new Request('https://x/invia-ordine', { method: 'POST', headers, body: JSON.stringify({ ordine }) }));
  return { status: r.status, body: await r.json() };
};
const esito = () => chiamate.find((c) => c.u.endsWith('/concludi_invio'))?.b.p_esito;

test('invio riuscito: email completa, poi ordine segnato con la chiave di servizio', async () => {
  const r = await chiama();
  assert.equal(r.status, 200);
  const [p, b, c] = chiamate;
  assert.equal(p.h.Authorization, 'Bearer utente');
  assert.deepEqual(b.b.to, [{ email: 'ordini@esempio.it' }]);
  assert.deepEqual(b.b.cc, [{ email: 'rossi@esempio.it' }]);
  assert.equal(b.b.subject, INVIO.oggetto);
  assert.match(b.b.textContent, /Mortadella Classica 13 kg \| 2 pz \(26 kg\) \| listino 16,00 €\/kg \| sconto 10% \| imponibile 1\.374,40 €/);
  assert.match(b.b.htmlContent, /Da Mario &lt;b&gt;&amp; Figli/);
  assert.equal(c.h.Authorization, 'Bearer servizio');
  assert.equal(c.b.p_esito, 'inviato');
  assert.equal(c.b.p_messaggio_id, '<1@brevo>');
});

test('la rettifica dichiara che sostituisce il precedente', async () => {
  prepara = () => json(200, { ...INVIO, contenuto: { ...INVIO.contenuto, modificato: true } });
  await chiama();
  assert.match(chiamate[1].b.textContent, /sostituisce il precedente/);
  assert.match(chiamate[1].b.htmlContent, /Sostituisce il precedente/);
});

test('le note di preparazione arrivano nell\'email; senza, non compare nulla', async () => {
  await chiama();
  assert.doesNotMatch(chiamate[1].b.textContent + chiamate[1].b.htmlContent, /Preparazione|undefined|null/);
  chiamate = [];
  const righe = [{ ...INVIO.contenuto.righe[0], nota: 'A metà, <sottovuoto>' }];
  prepara = () => json(200, { ...INVIO, contenuto: { ...INVIO.contenuto, righe } });
  await chiama();
  assert.match(chiamate[1].b.textContent, /1\.374,40 €\n {2}Preparazione: A metà, <sottovuoto>/);
  assert.match(chiamate[1].b.htmlContent, /Preparazione:<\/b> A metà, &lt;sottovuoto&gt;/);
});

test('Brevo rifiuta: ordine non inviato', async () => {
  brevo = () => json(401, { message: 'unrecognised IP address' });
  const r = await chiama();
  assert.equal(r.status, 502);
  assert.match(r.body.errore, /non è partito/);
  assert.equal(esito(), 'fallito');
});

test('Brevo non risponde: esito incerto', async () => {
  brevo = () => { throw new TypeError('rete'); };
  const r = await chiama();
  assert.equal(r.status, 502);
  assert.match(r.body.errore, /potrebbe essere partito/);
  assert.equal(esito(), 'incerto');
});

test('il database dice di no: nessuna email', async () => {
  prepara = () => json(403, { message: 'C\'è uno sconto oltre il 15%' });
  const r = await chiama();
  assert.equal(r.status, 400);
  assert.match(r.body.errore, /oltre il 15%/);
  assert.equal(chiamate.length, 1);
});

test('senza chiave, senza accesso o con dati sbagliati non parte nulla', async () => {
  assert.equal((await chiama(12, {})).status, 401);
  assert.equal((await chiama('x')).status, 400);
  env.BREVO_API_KEY = '';
  assert.equal((await chiama()).status, 503);
  assert.equal(chiamate.length, 0);
});

test('email partita ma esito non registrato: lo dice chiaramente', async () => {
  concludi = () => json(500, {});
  const r = await chiama();
  assert.equal(r.status, 500);
  assert.match(r.body.errore, /Non inviarlo di nuovo/);
  assert.equal(chiamate.filter((c) => c.u.endsWith('/concludi_invio')).length, 3);
});
