// Funzione di Vercel link-sito: lettura dei contatti da pagine di prova.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { apri, leggiSito, POST, pubblico } from '../../api/link-sito.js';
import { estrai, partitaIvaValida } from '../../api/_estrai.js';

const pagine = (p) => async (u, solo) => {
  const x = p[u.href];
  if (!x) throw new Error(`non prevista: ${u.href}`);
  if (solo) assert.ok(x.dove || x.status, 'di Google si segue solo il rimando');
  return typeof x === 'string' ? { status: 200, html: x } : { html: '', ...x };
};
const PIEDE = '<footer><p>Salumeria Bruna snc<br>Via Emilia, 12 - 40026 Imola (BO)</p><p>Tel. 0542 123456 &middot; info@salumeriabruna.it</p>P.IVA 01234567897</footer>';

test('contatti dal testo della pagina', () => {
  assert.deepEqual(estrai(`<title>Home | Salumeria Bruna</title>${PIEDE}<img src="logo@2x.png">`, 'www.salumeriabruna.it'), {
    nome: 'Salumeria Bruna', indirizzo: 'Via Emilia 12', cap: '40026', comune: 'Imola', provincia: 'BO',
    telefono: '0542 123456', email: 'info@salumeriabruna.it', partita_iva: '01234567897',
  });
});
test('contatti dai dati per i motori di ricerca', () => {
  const ld = { '@graph': [{ '@type': 'WebSite', name: 'Sito' }, { '@type': 'GroceryStore', name: 'Bottega Ada &amp; Figli', telephone: '+39 051 234567', address: { streetAddress: 'Via Roma 1', postalCode: '40033', addressLocality: 'Casalecchio di Reno', addressRegion: 'BO' } }] };
  assert.deepEqual(estrai(`<script type="application/ld+json">${JSON.stringify(ld)}</script><a href="mailto:ada@gmail.com?subject=x">scrivi</a>`, 'ada.it'), {
    nome: 'Bottega Ada & Figli', indirizzo: 'Via Roma 1', cap: '40033', comune: 'Casalecchio di Reno', provincia: 'BO', telefono: '051 234567', email: 'ada@gmail.com',
  });
});
test('due partite IVA, due sedi, PEC e pagine senza contatti', () => {
  assert.equal(partitaIvaValida('01234567890'), false);
  const d = estrai('<title>Ada</title><p>Via Roma 1, 40026 Imola BO</p><p>Via Verdi 2, 48018 Faenza RA</p>P. IVA 01234567897<br>Sito di Web srl P.IVA 00743110157 ada@pec.it', 'ada.it');
  assert.equal(d.partita_iva, undefined);
  assert.equal(d.piuSedi, true);
  assert.equal(d.email, undefined);
  assert.equal(d.cap, '40026');
  assert.deepEqual(estrai('<title>Ada</title><script>var t="051 234567"</script>', 'ada.it'), { nome: 'Ada' });
});
test('quello che manca si cerca nella pagina dei contatti', async () => {
  const r = await leggiSito(new URL('https://ada.it/'), pagine({
    'https://ada.it/': '<title>Ada</title><a href="/contatti">Contatti</a>', 'https://ada.it/contatti': PIEDE,
  }));
  assert.equal(r.sito, 'ada.it');
  assert.deepEqual([r.dati.nome, r.dati.cap, r.dati.telefono, r.dati.partita_iva], ['Ada', '40026', '0542 123456', '01234567897']);
});
test('da una pagina interna si guarda anche la prima pagina', async () => {
  const r = await leggiSito(new URL('https://bottegaada.it/natale?gclid=x'), pagine({
    'https://bottegaada.it/natale?gclid=x': '<title>Cesti di Natale – Bottega Ada</title>', 'https://bottegaada.it/': PIEDE,
  }));
  assert.deepEqual([r.dati.nome, r.dati.cap, r.dati.email], ['Bottega Ada', '40026', 'info@salumeriabruna.it']);
});
test('link di share.google: ricerca, Maps e sito', async () => {
  const G = 'https://www.google.com/share.google?q=abc';
  const verso = (dove) => leggiSito(new URL('https://share.google/abc'), pagine({ 'https://share.google/abc': { dove: G }, [G]: dove ? { dove } : { status: 200 }, 'https://ada.it/': `<title>Ada</title>${PIEDE}` }));
  assert.deepEqual(await verso('https://www.google.com/search?q=Gurme+Bologna&kgmid=/g/1'), { ricerca: 'Gurme Bologna' });
  assert.match((await verso('https://www.google.com/maps/place/Ada')).maps, /maps\/place\/Ada/);
  assert.equal((await verso('https://ada.it/')).dati.cap, '40026');
  assert.match((await verso(null)).errore, /non porta a un negozio/);
  assert.match((await verso('https://www.facebook.com/ada')).errore, /non leggo/);
});
test('si raggiungono solo siti pubblici', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.1.1', '172.20.0.1', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '2002:7f00:1::', '64:ff9b::7f00:1']) assert.equal(pubblico(ip), false, ip);
  for (const ip of ['8.8.8.8', '151.101.1.1', '2a00:1450:4002::200e']) assert.equal(pubblico(ip), true, ip);
  const s = http.createServer((q, r) => (q.url === '/via' ? r.writeHead(302, { location: '/' }).end() : r.writeHead(200, { 'content-type': 'text/html; charset=iso-8859-1' }).end(Buffer.from('<title>Caffè</title>', 'latin1')))).listen(0);
  const p = s.address().port;
  try {
    for (const h of ['127.0.0.1', 'localhost', '[::1]', '2130706433']) await assert.rejects(apri(new URL(`http://${h}:${p}/`)), /non pubblico/, h);
    assert.equal((await apri(new URL(`http://localhost:${p}/`), false, () => true)).html, '<title>Caffè</title>');
    assert.equal((await apri(new URL(`http://localhost:${p}/via`), false, () => true)).dove, '/');
  } finally {
    s.close();
  }
});
test('serve un utente del CRM', async () => {
  const r = await POST(new Request('https://crm/api/link-sito', { method: 'POST', body: '{"link":"https://ada.it"}' }));
  assert.equal(r.status, 401);
});
