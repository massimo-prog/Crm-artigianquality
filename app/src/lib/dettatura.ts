import { capZona, parole, type Comune, type Comuni } from './comuni';
import { categoriaDa } from './importa';
import type { DatiAttivita } from './tipi';

/**
 * Da una frase dettata ai campi dell'opportunità, con regole fisse: nessun servizio esterno legge il testo.
 * Quello che non si riconosce finisce nelle note, così non si perde niente.
 */
export interface Dettato {
  dati: Partial<DatiAttivita>;
  /** Cose da controllare a mano, già scritte per chi legge. */
  avvisi: string[];
}

const CIFRE: Record<string, string> = {
  zero: '0', uno: '1', due: '2', tre: '3', quattro: '4', cinque: '5', sei: '6', sette: '7', otto: '8', nove: '9',
};
const MESI = 'gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre';
const STRADE = 'via|viale|piazza|piazzale|piazzetta|corso|largo|vicolo|galleria|contrada|strada';
// \b non riconosce le lettere accentate: "però" non deve finire in "per".
const INIZIO = '(?<![\\p{L}\\p{N}])';
const FINE = '(?![\\p{L}\\p{N}])';
const re = (s: string, altro = '') => new RegExp(INIZIO + s, `iu${altro}`);

const ETICHETTE: [keyof DatiAttivita, string][] = [
  ['note', 'note|nota|annotazioni|appunti'],
  ['referente', 'persona di riferimento|referente|titolare|chiedere di|parlare con'],
  ['tipologia', 'categoria'],
  ['comune', 'comune di|comune|città'],
  ['indirizzo', 'indirizzo'],
  ['nome', 'nome attività|nome|si chiama|insegna'],
];
const ETICHETTA = re(`(${ETICHETTE.slice(1).map(([, x]) => x).join('|')})${FINE}\\s*:?`);

const PICCOLE = /^(di|da|del|dei|della|delle|dello|degli|dal|dai|dalla|e|ed|il|lo|la|i|gli|le|a|al|alla|ai|in|con|per|un|una)$/;
/** "macelleria da gino" → "Macelleria da Gino": il riconoscimento vocale spesso scrive tutto minuscolo. */
const maiuscole = (s: string) =>
  s.split(' ').map((p, i) => (i > 0 && PICCOLE.test(p) ? p : p.replace(/^(\p{L}['’])?\p{Ll}/u, (x) => x.toUpperCase()))).join(' ');
const pulisci = (s: string) => s.replace(/[|\s]+/g, ' ').replace(/ ([,.;:])/g, '$1').replace(/^[\s,.;:-]+|[\s,;:-]+$|(?<=\p{L}{3})\.$/gu, '').trim();

function indice({ elenco }: Comuni): Map<string, Comune[]> {
  const m = new Map<string, Comune[]>();
  for (const c of elenco) {
    const p = parole(c.nome);
    // Anche "Reggio Emilia" per "Reggio nell'Emilia".
    const corto = p.filter((x) => !/^(di|del|della|dell|nel|nell|nella)$/.test(x));
    for (const k of new Set([p.join(' '), corto.join(' ')])) m.set(k, [...(m.get(k) ?? []), c]);
  }
  return m;
}
const indici = new WeakMap<Comuni, Map<string, Comune[]>>();

interface Trovato { comuni: Comune[]; prima: string; dopo: string; conA: boolean }

/** Il comune nella frase: dopo "a", "ad" o "in" ovunque, altrimenti solo all'inizio o alla fine del pezzo. */
function trovaComune(testo: string, comuni: Comuni, dove: 'inizio' | 'fine', saltaParole = 0): Trovato | null {
  let mappa = indici.get(comuni);
  if (!mappa) indici.set(comuni, (mappa = indice(comuni)));
  const pezzi = [...testo.matchAll(/[\p{L}\p{N}'’]+/gu)].map((m) => ({ t: m[0], da: m.index, a: m.index + m[0].length }));
  const prefisso = (i: number) => /^(a|ad|in)$/i.test(pezzi[i]?.t ?? '');
  const esito = (i: number, j: number, c: Comune[]) => {
    const da = pezzi[prefisso(i - 1) ? i - 1 : i].da;
    return { comuni: c, prima: testo.slice(0, da), dopo: testo.slice(pezzi[j - 1].a), conA: prefisso(i - 1) };
  };
  const cerca = (i: number, j: number) => mappa.get(parole(testo.slice(pezzi[i].da, pezzi[j - 1].a)).join(' '));
  for (const conPrefisso of [true, false]) {
    for (let i = saltaParole; i < pezzi.length; i++) {
      if (conPrefisso !== prefisso(i - 1)) continue;
      for (let j = Math.min(pezzi.length, i + 7); j > i; j--) {
        const c = cerca(i, j);
        if (!c) continue;
        // Senza "a" davanti, "Ne" e "Re" sono quasi sempre altre parole.
        if (!conPrefisso && (pezzi[j - 1].a - pezzi[i].da < 3 || (dove === 'inizio' ? i !== 0 : j !== pezzi.length))) continue;
        return esito(i, j, c);
      }
    }
  }
  // "a Casalecchio" per Casalecchio di Reno, se con quell'inizio ce n'è uno solo.
  for (let i = saltaParole; i < pezzi.length; i++) {
    if (!prefisso(i - 1) && !(dove === 'inizio' && i === 0)) continue;
    const p = parole(pezzi[i].t).join(' ');
    if (p.length < 5) continue;
    const c = comuni.elenco.filter((x) => parole(x.nome).join(' ').startsWith(`${p} `));
    if (c.length === 1) return esito(i, i + 1, c);
  }
  return null;
}

export function leggiDettato(frase: string, comuni: Comuni | null, categorie: string[]): Dettato {
  const d: Partial<DatiAttivita> = {};
  const avvisi: string[] = [];
  const avanzi: string[] = [];
  const metti = (k: keyof DatiAttivita, v: string) => { if (v && !d[k]) d[k] = v; };

  let t = ` ${frase.replace(/\s+/g, ' ')} `
    .replace(re(`virgola${FINE}`, 'g'), ',')
    // "zero cinque uno…" → "051…": solo da tre cifre in su, "tre negozi" resta com'è.
    .replace(re(`(?:(?:${Object.keys(CIFRE).join('|')})\\s+){2,}(?:${Object.keys(CIFRE).join('|')})${FINE}`, 'g'), (x) =>
      x.toLowerCase().split(/\s+/).map((c) => CIFRE[c]).join(''))
    .replace(/^\s*(?:(?:nuova|aggiungi|inserisci|una|opportunità)[\s,:]+)+/iu, ' ')
    .replace(/^\s*(?:(?:ho|abbiamo)\s+(?:appena\s+)?(?:visitato|incontrato|trovato|conosciuto|sentito|chiamato)|son[oa]?\s+stat[oa]\s+(?:da|in))\s+(?:(?:il|lo|la|una?|un)\s+)?/iu, ' ');

  // Email: "info chiocciola gino punto it".
  t = t.replace(/\s*(?:@|(?<!\p{L})chiocciola(?!\p{L}))\s*(\S+(?:\s+(?:punto|trattino)\s+\S+|\s*\.\s*[a-z]{2,}(?!\p{L}))*)/iu, (_, dominio: string) =>
    `@${dominio.replace(/\s+punto\s+/gi, '.').replace(/\s+trattino\s+/gi, '-').replace(/\s/g, '')}`);
  t = t.replace(/(\S+(?:\s+(?:punto|trattino)\s+\S+)+)@/iu, (_, nome: string) => `${nome.replace(/\s+punto\s+/gi, '.').replace(/\s+trattino\s+/gi, '-')}@`);

  // Da "note" in poi il testo resta com'è: i numeri si leggono, ma non si tolgono.
  const inizioNote = t.match(re(`(?:${ETICHETTE[0][1]})${FINE}\\s*:?`));
  const coda = inizioNote ? t.slice(inizioNote.index! + inizioNote[0].length) : '';
  if (inizioNote) t = t.slice(0, inizioNote.index);

  /** Toglie dalla frase il primo pezzo che corrisponde; al suo posto resta un confine. */
  const prendi = (r: RegExp, usa: (m: RegExpMatchArray) => void, ancheNote = true) => {
    const m = t.match(r);
    if (!m) {
      const n = ancheNote && coda.match(r);
      if (n) usa(n);
      return;
    }
    usa(m);
    t = `${t.slice(0, m.index)} | ${t.slice(m.index! + m[0].length)}`;
  };

  prendi(/(?:(?<!\p{L})(?:indirizzo\s+)?(?:e-?mail|mail|posta elettronica)\s*:?\s*(?:è\s+)?)?([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/iu, (m) => metti('email', m[1].toLowerCase()));

  // I numeri: prima quelli con il nome davanti, poi quelli che si riconoscono da soli.
  prendi(re('(?:partita\\s+iva|p\\.?\\s?iva)[\\s:è]*((?:\\d[\\s.]*){10}\\d)(?!\\d)'), (m) => metti('partita_iva', m[1].replace(/\D/g, '')));
  prendi(re('(?:c\\.?a\\.?p\\.?|codice postale)[\\s:è]*(\\d(?:[\\s.]?\\d){4})(?!\\d)'), (m) => metti('cap', m[1].replace(/\D/g, '')));
  const kg = (m: RegExpMatchArray) => metti('volume_stimato_kg', m[1].replace(',', '.'));
  prendi(re(`(?:volume(?:\\s+stimato)?[\\s:]*(?:di\\s+)?)?(?:circa\\s+)?(\\d+(?:[.,]\\d+)?)\\s*(?:kg|chili|chilogrammi|chilo)\\s+(?:al|a il)\\s+mese${FINE}`), kg, false);
  prendi(re('volume(?:\\s+stimato)?[\\s:]*(?:di\\s+)?(?:circa\\s+)?(\\d+(?:[.,]\\d+)?)(?![\\d.,]*\\d)(?!\\s*(?:kg|chili|chilogrammi|chilo)?\\s+a(?:lla)? settimana)(?:\\s*(?:kg|chili|chilogrammi|chilo)(?!\\p{L}))?'), kg);
  prendi(new RegExp(
    '(?:(?<!\\p{L})(?:numero di telefono|telefono|cellulare|cell\\.?|tel\\.?)\\s*:?\\s*(?:(?:è|numero)\\s+)?)?'
    + '(?<![\\d+])((?:\\+\\s?39\\s*)?(?:0(?:[\\s.\\-/]*\\d){6,10}|3(?:[\\s.\\-/]*\\d){8,9}))(?![\\s.\\-/]*\\d)', 'iu'),
  (m) => metti('telefono', m[1].replace(/[.\-/]/g, ' ').replace(/\s+/g, ' ').trim()));
  prendi(/(?<!\d)(\d{5})(?!\d)/, (m) => metti('cap', m[1]), false);

  // I pezzi introdotti da una parola: "referente …", "note …". Il primo pezzo non ce l'ha.
  const pezzi: { k: keyof DatiAttivita | null; v: string }[] = [];
  let resto = t;
  let k: keyof DatiAttivita | null = null;
  for (;;) {
    const m = resto.match(ETICHETTA);
    pezzi.push({ k, v: m ? resto.slice(0, m.index) : resto });
    if (!m) break;
    k = ETICHETTE.find(([, x]) => new RegExp(`^(${x})$`, 'i').test(m[1]))![0];
    resto = resto.slice(m.index! + m[0].length);
  }

  let trovati: Comune[] = [];
  const luogo = (x: Trovato | null) => { if (x && !trovati.length) trovati = x.comuni; return x; };
  const liberi: string[] = [];
  const strada = new RegExp(`(?:${INIZIO}in\\s+)?${INIZIO}((?:${STRADE})\\s+.*)$`, 'iu');

  function leggiIndirizzo(v: string) {
    // "via 4 novembre 12": il 4 non è il numero civico.
    const civico = v.match(new RegExp(`^(\\S+\\s+(?:\\d+°?\\s+(?:${MESI})(?!\\p{L}))?[^\\d|]*?)(?:,?\\s*(?:numero|civico|n\\.?))?,?\\s*(?<!\\d)(\\d+(?:/\\w+|[a-z](?!\\p{L})|\\s+bis(?!\\p{L}))?)(?!\\s+(?:${MESI}))`, 'iu'));
    const via = civico?.[1] ?? '';
    // Un comune o troppe parole prima del numero: quel numero è un'altra cosa.
    if (civico && comuni && via.trim().split(/\s+/).length <= 7 && !/(?<!\p{L})(?:a|ad)\s/iu.test(via)) {
      metti('indirizzo', maiuscole(`${pulisci(via)} ${civico[2]}`));
      const dopo = v.slice(civico[0].length);
      const c = luogo(trovaComune(dopo, comuni, 'inizio'));
      liberi.push(...(c ? [c.prima, c.dopo] : [dopo]));
      return;
    }
    const [prima, ...altro] = v.split(/[|,]|\.\s/);
    const c = comuni && luogo(trovaComune(prima, comuni, 'fine', 2));
    metti('indirizzo', maiuscole(pulisci(c ? c.prima : prima)));
    let dopo = altro.join(', ');
    if (!c && comuni) {
      const x = luogo(trovaComune(dopo, comuni, 'inizio'));
      if (x) dopo = `${x.prima} | ${x.dopo}`;
    }
    liberi.push(c?.dopo ?? '', dopo);
  }

  // "provincia di Bologna" o "BO": sceglie tra comuni con lo stesso nome.
  let prov = '';
  for (const p of pezzi) {
    if (p.k === 'tipologia') {
      const [parola] = pulisci(p.v).split(/[,.|]/);
      const c = categoriaDa(parola, categorie);
      if (c !== 'altro' || /^altro/i.test(parola)) metti('tipologia', c);
      else avvisi.push(`Categoria non trovata: ${parola}.`);
      liberi.push(pulisci(p.v).slice(parola.length));
      continue;
    }
    // La strada può stare in qualunque pezzo: "Bottega da Ada via Roma 3 a Imola".
    const via = p.v.match(p.k === 'indirizzo' ? /^\s*()(.*)$/u : strada);
    const testa = via && p.k !== 'indirizzo' ? p.v.slice(0, via.index) : via ? '' : p.v;
    if (via) leggiIndirizzo((p.k === 'indirizzo' ? via[2] : via[1]).trim());
    if (p.k === 'referente') {
      const [chi, ...altro] = testa.split(/[,.|]\s/).map(pulisci).filter(Boolean);
      const nomi = (chi ?? '').split(' ');
      // Senza virgole, il nome finisce dove finiscono le maiuscole, o dopo due parole.
      let n = nomi.length;
      if (n > 3) {
        const titolo = /^(il|la|signora?|signor|sig\.?)$/i;
        const inizio = nomi.findIndex((x) => !titolo.test(x));
        const grandi = nomi.slice(inizio).findIndex((x) => !/^\p{Lu}/u.test(x));
        n = inizio + (grandi > 0 ? Math.min(grandi, 3) : 2);
      }
      metti('referente', maiuscole(nomi.slice(0, n).join(' ').replace(/^(è|sono|si chiama) /i, '').replace(/^(il|la) /i, '')));
      liberi.push(nomi.slice(n).join(' '), ...altro);
    } else if (p.k === 'comune') {
      const c = comuni && luogo(trovaComune(testa, comuni, 'inizio'));
      if (c) liberi.push(c.prima, c.dopo);
      else metti('comune', maiuscole(pulisci(testa)));
    } else if (testa.trim()) {
      // Il nome dell'attività: fino alla prima virgola o al comune.
      const [inizio, ...altro] = testa.split(/[|,;]|\.\s/).filter((x) => pulisci(x));
      if (!inizio) continue;
      // "Bottega Ada Castro BG": la sigla in fondo, dopo un comune di quella provincia.
      const sigla = inizio.match(/\s\(?([A-Z]{2})\)?\s*$/);
      const conSigla = sigla && comuni && trovaComune(inizio.slice(0, sigla.index), comuni, 'fine', 1)?.comuni.some((x) => x.prov === sigla[1]);
      if (conSigla) prov = sigla[1];
      const prima = conSigla ? inizio.slice(0, sigla.index) : inizio;
      const c = comuni && trovaComune(prima, comuni, 'fine', 1);
      let nome = pulisci(prima);
      if (c && !trovati.length) {
        const senza = pulisci(c.prima) || pulisci(c.dopo);
        // "Enoteca Roma" può essere il nome: il comune si toglie solo dopo "a", o se resta un nome vero.
        if (c.conA || senza.includes(' ')) {
          luogo(c);
          nome = senza;
          if (pulisci(c.prima)) liberi.push(c.dopo);
        }
      }
      if (d.nome) liberi.push(prima);
      else metti('nome', maiuscole(nome));
      for (const x of altro) {
        const y = comuni && !trovati.length ? luogo(trovaComune(x, comuni, 'inizio')) : null;
        liberi.push(...(y ? [y.prima, y.dopo] : [x]));
      }
    }
  }

  const daProvincia = (x: string) => x.replace(/(?:in\s+)?(?:provincia\s+(?:di\s+)?|^\s*[(,]?\s*(?=[A-Z]{2}(?!\p{L})))\(?([\p{L}' ]+)\)?/u, (tutto, quale: string) => {
    const q = parole(quale);
    const sigla = quale.trim().slice(0, 2);
    if (/^[A-Z]{2}(?!\p{L})/u.test(quale.trim()) && comuni?.elenco.some((c) => c.prov === sigla)) {
      prov = sigla;
      return quale.trim().slice(2);
    }
    const c = comuni && tutto.toLowerCase().includes('provincia') ? trovaComune(quale, comuni, 'inizio') : null;
    if (!c || !q.length) return tutto;
    prov = c.comuni[0].prov;
    return c.prima + c.dopo;
  });
  for (const x of liberi) avanzi.push(prov ? x : daProvincia(x));

  // Se la frase è cominciata dalla città o dalla via, il nome è nel primo pezzo rimasto.
  if (!d.nome) {
    const i = avanzi.findIndex((x) => pulisci(x));
    if (i >= 0) {
      const [nome, ...altro] = avanzi[i].split(/[|,;]|\.\s/).filter((x) => pulisci(x));
      metti('nome', maiuscole(pulisci(nome).replace(/^(?:c['’]è\s+)?(?:il|lo|la|un|una)\s+/i, '')));
      avanzi[i] = altro.join(', ');
    }
  }

  if (trovati.length) {
    const giusti = prov ? trovati.filter((c) => c.prov === prov) : trovati;
    const c = giusti.length === 1 ? giusti[0] : null;
    d.comune = (c ?? trovati[0]).nome;
    if (c) {
      d.provincia = c.prov;
      if (!d.cap && c.zone.length === 1) {
        [d.cap] = c.zone;
        if (comuni!.generici.has(d.cap)) avvisi.push(`Il CAP ${d.cap} è quello generico di ${c.nome}: se sai quello della via, correggilo.`);
      }
    } else avvisi.push(`Ci sono più comuni di nome ${d.comune}: scrivi provincia e CAP.`);
  } else if (prov) d.provincia = prov;
  if (d.cap && d.comune && comuni) {
    const c = trovati.find((x) => x.prov === d.provincia);
    if (c && !c.zone.includes(capZona(d.cap, comuni.generici))) avvisi.push(`Il CAP ${d.cap} non risulta di ${c.nome}: controlla.`);
  }
  if (!d.tipologia && d.nome) {
    const c = categoriaDa(d.nome, categorie);
    if (c !== 'altro') d.tipologia = c;
  }
  const n = [...avanzi, coda].map(pulisci).filter((x) => /[\p{L}\p{N}]{2}/u.test(x) && !PICCOLE.test(x.toLowerCase()));
  if (n.length) d.note = n.map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join('. ');
  return { dati: d, avvisi };
}
