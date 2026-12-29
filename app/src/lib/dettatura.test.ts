import { describe, expect, test } from 'vitest';
import testo from '../dati/comuni.txt?raw';
import { unisciRisultati } from './ascolta';
import { leggiComuni } from './comuni';
import { leggiDettato } from './dettatura';

const comuni = leggiComuni(testo, ['40100', '42100']);
const categorie = ['bottega', 'enoteca', 'macelleria', 'ristorante', 'salumeria', 'altro'];
const leggi = (frase: string) => leggiDettato(frase, comuni, categorie);
const dati = (frase: string) => leggi(frase).dati;

describe('opportunità dettate', () => {
  test('una frase intera, senza punteggiatura e in minuscolo', () => {
    expect(dati('macelleria da gino via roma 12 a casalecchio di reno telefono 051 123 456 referente mario rossi 40 kg al mese note richiamare lunedì')).toEqual({
      nome: 'Macelleria da Gino', tipologia: 'macelleria', indirizzo: 'Via Roma 12', comune: 'Casalecchio di Reno', provincia: 'BO', cap: '40033',
      telefono: '051 123 456', referente: 'Mario Rossi', volume_stimato_kg: '40', note: 'Richiamare lunedì',
    });
  });
  test('email, partita IVA e CAP detti a voce', () => {
    expect(dati('Ristorante Il Portico, viale Aldini 3/A, Bologna, CAP 40136, email info chiocciola ilportico punto it, partita IVA 01234567890')).toEqual({
      nome: 'Ristorante Il Portico', tipologia: 'ristorante', indirizzo: 'Viale Aldini 3/A', comune: 'Bologna', provincia: 'BO', cap: '40136',
      email: 'info@ilportico.it', partita_iva: '01234567890',
    });
  });
  test('il nome può essere quello di una città, anche nella via', () => {
    expect(dati('Enoteca Roma')).toEqual({ nome: 'Enoteca Roma', tipologia: 'enoteca' });
    expect(dati('Enoteca Roma a Imola')).toMatchObject({ nome: 'Enoteca Roma', comune: 'Imola', cap: '40026' });
    expect(dati('Salumi e Baci via Roma Imola')).toMatchObject({ indirizzo: 'Via Roma', comune: 'Imola' });
  });
  test('la data in una via non è il numero civico', () => {
    expect(dati('Alimentari San Luca via 4 novembre Reggio Emilia')).toMatchObject({ indirizzo: 'Via 4 Novembre', comune: "Reggio nell'Emilia" });
    expect(dati('Bottega Uno in piazza 20 settembre 5 a Imola')).toMatchObject({ indirizzo: 'Piazza 20 Settembre 5', comune: 'Imola' });
  });
  test('l’ordine non conta e le parole di contorno si tolgono', () => {
    expect(dati('a Imola in via Emilia 30 la macelleria Neri telefono 0542 12345')).toEqual({
      nome: 'Macelleria Neri', tipologia: 'macelleria', indirizzo: 'Via Emilia 30', comune: 'Imola', provincia: 'BO', cap: '40026', telefono: '0542 12345',
    });
    expect(dati('ho visitato la salumeria Verdi in via Garibaldi 8 a Carpi il titolare è Franco cellulare 3331234567 interessato alla mora')).toMatchObject({
      nome: 'Salumeria Verdi', referente: 'Franco', telefono: '3331234567', note: 'Interessato alla mora',
    });
  });
  test('avvisa se il CAP è generico o il comune non è uno solo', () => {
    expect(leggi('Bottega Ada a Bologna').avvisi[0]).toMatch(/40100 è quello generico di Bologna/);
    expect(leggi('Bottega Ada a Castro')).toMatchObject({ dati: { comune: 'Castro' }, avvisi: [expect.stringMatching(/più comuni/)] });
    expect(dati('Bottega Ada a Castro').cap).toBeUndefined();
    expect(dati('Bottega Ada a Castro provincia di Bergamo')).toMatchObject({ provincia: 'BG', cap: '24063' });
    expect(leggi('Bottega Ada a Imola CAP 20121').avvisi[0]).toMatch(/non risulta di Imola/);
  });
  test('nelle note il testo resta com’è, e quello che non si riconosce ci finisce', () => {
    expect(dati('Bottega Uno a Faenza note: ordina 20 chili al mese di prosciutto')).toMatchObject({ note: 'Ordina 20 chili al mese di prosciutto' });
    expect(dati('Bottega Uno a Faenza note: ordina 20 chili al mese di prosciutto').volume_stimato_kg).toBeUndefined();
    expect(dati('Bottega Uno a Faenza note: chiuso lunedì, telefono 0546 123456').telefono).toBe('0546 123456');
    expect(dati('Bottega Uno a Faenza volume 30 kg a settimana')).toMatchObject({ note: 'Volume 30 kg a settimana' });
  });
  test('funziona anche senza l’elenco dei comuni e con una frase vuota', () => {
    expect(leggiDettato('Bottega Ada via Mazzini 3 CAP 40026', null, categorie).dati).toEqual({ nome: 'Bottega Ada', tipologia: 'bottega', indirizzo: 'Via Mazzini 3', cap: '40026' });
    expect(dati('')).toEqual({});
  });
  test('i risultati ripetuti da alcuni telefoni non si duplicano', () => {
    expect(unisciRisultati(['bottega', 'bottega da', 'Bottega da Ada'])).toBe('Bottega da Ada');
    expect(unisciRisultati(['bottega da Ada', ' via Mazzini 3'])).toBe('bottega da Ada via Mazzini 3');
  });
});
