import { describe, expect, test } from 'vitest';
import testo from '../dati/comuni.txt?raw';
import { leggiComuni } from './comuni';
import { leggiDettato } from './dettatura';
import { leggiLink, leggiPosto, sistemaSito, trovaLink, unisciLink } from './link';

const comuni = leggiComuni(testo, ['40100']);
const categorie = ['bottega', 'enoteca', 'macelleria', 'salumeria', 'altro'];
const q = (posto: string) => leggiLink(`https://maps.google.com/?q=${encodeURIComponent(posto)}&ftid=0x1:0x2`, comuni);

describe('link di Google Maps', () => {
  test('trova il link nel testo', () => {
    expect(trovaLink('Bottega Ada\nhttps://maps.app.goo.gl/abc?g_st=ic telefono 051')).toBe('https://maps.app.goo.gl/abc?g_st=ic');
    expect(trovaLink('https://www.google.it/maps/place/Ada/@44.4,11.3')).toBe('https://www.google.it/maps/place/Ada/@44.4,11.3');
    expect(trovaLink('guarda www.bottega-ada.it, chiuso il lunedì')).toBe('www.bottega-ada.it');
    expect(trovaLink('https://ada.it/collections/natale?gclid=x_y')).toBe('https://ada.it/collections/natale?gclid=x_y');
    expect(trovaLink('info@www.ada.it via Roma 12. Chiuso')).toBeNull();
  });
  test('nome e indirizzo di un posto condiviso da iPhone e iPad', () => {
    expect(leggiLink('https://maps.google.com?q=Gurme%27,+Via+Zaccherini+Alvisi,+16,+40138+Bologna+BO&ftid=0x1:0x2', comuni)).toEqual({
      nome: "Gurme'", indirizzo: 'Via Zaccherini Alvisi 16', cap: '40138', comune: 'Bologna', provincia: 'BO',
    });
  });
  test('virgole nel nome, paese in fondo, strada senza numero o non riconosciuta', () => {
    expect(q('Pane, Vino e Salumi, Piazza Matteotti, 3/A, 40026 Imola BO, Italia')).toMatchObject({ nome: 'Pane, Vino e Salumi', indirizzo: 'Piazza Matteotti 3/A', comune: 'Imola' });
    expect(q('Salumeria Bruna, Via Emilia, 41012 Carpi MO')).toMatchObject({ indirizzo: 'Via Emilia', cap: '41012' });
    expect(q('Il Tagliere, Portici Ercolani, 2, 60019 Senigallia AN')).toMatchObject({ nome: 'Il Tagliere', indirizzo: 'Portici Ercolani 2', provincia: 'AN' });
  });
  test('link lungo dal computer, pagina del consenso e punto senza nome', () => {
    expect(leggiLink('https://www.google.com/maps/place/Bottega+Ada/@44.49,11.34,17z/data=x', comuni)).toEqual({ nome: 'Bottega Ada' });
    expect(leggiLink(`https://consent.google.com/ml?continue=${encodeURIComponent('https://maps.google.com/?q=Bottega Ada, Via Roma, 1, 40026 Imola BO')}`, comuni)).toMatchObject({ nome: 'Bottega Ada', cap: '40026' });
    expect(q('44.494887,11.342616')).toEqual({});
  });
  test('il testo accanto al link completa i dati', () => {
    const accanto = (t: string) => unisciLink(q('Salumeria Ada, Via Roma, 1, 40026 Imola BO'), leggiDettato(t, comuni, categorie), categorie).dati;
    expect(accanto('')).toEqual({ nome: 'Salumeria Ada', tipologia: 'salumeria', indirizzo: 'Via Roma 1', cap: '40026', comune: 'Imola', provincia: 'BO' });
    expect(accanto('telefono 0542 123456 referente Mario Rossi')).toMatchObject({ nome: 'Salumeria Ada', telefono: '0542 123456', referente: 'Mario Rossi' });
    expect(accanto('Salumeria Ada').note).toBeUndefined();
    expect(accanto('vuole provare la Simona')).toMatchObject({ nome: 'Salumeria Ada', note: 'Vuole Provare la Simona' });
  });
  test('un link della ricerca Google dà solo il nome', async () => {
    expect(await leggiPosto('https://www.google.com/search?q=Gurme+Bologna&kgmid=/g/1', comuni)).toMatchObject({ dati: { nome: 'Gurme Bologna' }, avviso: expect.stringMatching(/solo il nome/) });
  });
  test('dati presi da un sito: comune e provincia come nell’elenco, e quello detto a voce vince', () => {
    const { dati, avviso } = sistemaSito({ nome: 'Ada', comune: 'IMOLA', indirizzo: 'Via Roma 1', telefono: '0542 1', piuSedi: true }, 'ada.it', comuni);
    expect(dati).toEqual({ nome: 'Ada', comune: 'Imola', provincia: 'BO', cap: '40026', indirizzo: 'Via Roma 1', telefono: '0542 1' });
    expect(avviso).toMatch(/ada\.it.*più sedi/);
    expect(unisciLink(dati, leggiDettato('telefono 333 1234567', comuni, categorie), categorie).dati).toMatchObject({ nome: 'Ada', telefono: '333 1234567' });
  });
});
