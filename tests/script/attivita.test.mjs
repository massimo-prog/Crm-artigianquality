// Lettura dei negozi di OpenStreetMap per la ricerca di nuovi clienti.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { centro, dentro, leggiNegozio, mappa, partitaIva, posizione, trovaComuni } from '../../scripts/aggiorna-attivita.mjs';

const comuneDi = trovaComuni(readFileSync(new URL('../../app/src/dati/comuni.txt', import.meta.url), 'utf8'));
const quadrato = (x, y, l = 1) => [[x, y], [x + l, y], [x + l, y + l], [x, y + l], [x, y]];

test('un punto si assegna all’area che lo contiene, buchi esclusi', () => {
  const conBuco = { type: 'Polygon', coordinates: [quadrato(0, 0), quadrato(0.4, 0.4, 0.2)] };
  const accanto = { type: 'MultiPolygon', coordinates: [[quadrato(1, 0)], [quadrato(5, 5)]] };
  assert.equal(dentro([0.5, 0.5], conBuco), false);
  const cerca = mappa([{ nome: 'a', geometry: conBuco }, { nome: 'b', geometry: accanto }]);
  assert.deepEqual([[0.1, 0.1], [1.5, 0.5], [5.5, 5.5], [9, 9]].map((p) => cerca(p)?.nome), ['a', 'b', 'b', undefined]);
  assert.deepEqual(centro({ type: 'Polygon', coordinates: [quadrato(2, 2)] }), [2.5, 2.5]);
  assert.deepEqual(posizione([11.3426327, 44.4938203]), [44.49382, 11.34263]); // prima la latitudine
});

test('i comuni si riconoscono anche con due lingue, e gli omonimi dalla provincia', () => {
  assert.equal(comuneDi({ name: 'Bolzano - Bozen' }).nome, 'Bolzano');
  assert.equal(comuneDi({ name: 'Castro' }, 'LE').prov, 'LE');
  assert.equal(comuneDi({ name: 'Castro' }), null);
  assert.equal(comuneDi({ name: 'Reggio Emilia' }).prov, 'RE');
});

test('dal negozio si prendono solo i dati utili, e le catene restano fuori', () => {
  const casalecchio = comuneDi({ name: 'Casalecchio di Reno' });
  const n = leggiNegozio({
    shop: 'butcher', name: ' Macelleria  Rossi ', 'addr:street': 'Via Roma', 'addr:housenumber': '1', 'addr:postcode': '40121',
    'contact:phone': '051 1; 051 2', 'ref:vatin': 'IT00743110157', operator: 'Mario Rossi',
  }, casalecchio);
  assert.deepEqual(n, {
    nome: 'Macelleria Rossi', tipologia: 'macelleria', cap: '', comune: 'Casalecchio di Reno', indirizzo: 'Via Roma 1',
    telefono: '051 1', email: '', sito: '', partita_iva: '00743110157',
  });
  assert.equal(leggiNegozio({ shop: 'convenience', name: 'Conad City', 'brand:wikidata': 'Q1' }, casalecchio), 'catena');
  for (const name of ['Coop', 'Margherita Conad', 'Svelto A&O', 'NaturaSì', "In's"]) assert.equal(leggiNegozio({ shop: 'convenience', name }, casalecchio), 'catena', name);
  for (const name of ['Cantina Sociale Coop. Di Lu', 'Da Simplicio', 'Famiglia Cooperativa']) assert.equal(leggiNegozio({ shop: 'wine', name }, casalecchio).nome, name);
  assert.equal(leggiNegozio({ shop: 'bakery;deli', name: 'Forno' }, casalecchio).tipologia, 'salumeria');
  assert.equal(leggiNegozio({ shop: 'butcher' }, casalecchio), 'senza nome');
  assert.equal(leggiNegozio({ shop: 'butcher', name: 'X' }, null), 'fuori dai comuni');
  assert.equal(partitaIva('00743110158'), '');
});
