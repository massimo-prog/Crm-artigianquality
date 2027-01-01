// Funzione di Vercel link-maps, con Supabase e Google simulati.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { POST } from '../../api/link-maps.js';

const vero = globalThis.fetch;
const POSTO = "https://maps.google.com/?q=Bottega+Ada,+Via+Roma,+16,+40026+Imola+BO&ftid=0x1:0x2";
let aperti;
let utente;
let rimandi;
beforeEach(() => {
  aperti = [];
  utente = 200;
  rimandi = { 'https://maps.app.goo.gl/abc': POSTO };
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith('/auth/v1/user')) return new Response('{}', { status: utente });
    aperti.push(u);
    assert.equal(init.redirect, 'manual');
    return rimandi[u] ? new Response(null, { status: 302, headers: { location: rimandi[u] } }) : new Response('', { status: 404 });
  };
});
after(() => { globalThis.fetch = vero; });

const chiedi = async (link, accesso = 'Bearer x') => {
  const r = await POST(new Request('https://crm/api/link-maps', {
    method: 'POST', headers: accesso ? { authorization: accesso } : {}, body: JSON.stringify({ link }),
  }));
  return { status: r.status, ...(await r.json()) };
};

test('restituisce dove porta il link, senza aprire la pagina di Google Maps', async () => {
  assert.deepEqual(await chiedi('https://maps.app.goo.gl/abc'), { status: 200, url: POSTO });
  assert.deepEqual(aperti, ['https://maps.app.goo.gl/abc']);
});
test('serve un utente del CRM', async () => {
  assert.equal((await chiedi('https://maps.app.goo.gl/abc', null)).status, 401);
  utente = 401;
  assert.equal((await chiedi('https://maps.app.goo.gl/abc')).status, 401);
  assert.deepEqual(aperti, []);
});
test('apre solo i link brevi di Google Maps', async () => {
  for (const l of ['https://esempio.it/', 'http://maps.app.goo.gl/abc', 'https://maps.app.goo.gl.esempio.it/a', 'https://x@maps.app.goo.gl/abc', 'https://goo.gl/abc', 'ciao', null]) {
    assert.equal((await chiedi(l)).status, 400, String(l));
  }
  assert.deepEqual(aperti, []);
});
test('non segue rimandi fuori da Google e avvisa se il link non esiste', async () => {
  rimandi['https://maps.app.goo.gl/abc'] = 'https://esempio.it/?q=x';
  assert.equal((await chiedi('https://maps.app.goo.gl/abc')).status, 404);
  assert.equal((await chiedi('https://maps.app.goo.gl/nonesiste')).status, 404);
  assert.deepEqual(aperti, ['https://maps.app.goo.gl/abc', 'https://maps.app.goo.gl/nonesiste']);
});
