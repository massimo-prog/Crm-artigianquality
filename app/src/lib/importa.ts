import { TIPOLOGIE, type DatiAttivita } from './tipi';

export type Cella = string | number | boolean | Date | null | undefined;
type Campo = Exclude<keyof DatiAttivita, 'volume_stimato_kg'>;
/** Una riga pronta da importare, con il suo numero nel file di partenza. */
export interface RigaImport {
  riga: number;
  dati: Partial<DatiAttivita>;
}

export const MAX_RIGHE = 2000;

// Titoli di colonna riconosciuti, dal più al meno preciso.
const TITOLI: Record<Campo, string[]> = {
  nome: ['nomeattivita', 'attivita', 'insegna', 'azienda', 'nomeazienda', 'ragionesociale', 'societa', 'ditta', 'negozio', 'denominazione', 'cliente', 'nome'],
  tipologia: ['tipologia', 'tipo', 'tipoattivita', 'categoria', 'settore'],
  cap: ['cap', 'codicepostale', 'codiceavviamentopostale', 'zip'],
  indirizzo: ['indirizzo', 'via', 'sede'],
  comune: ['comune', 'citta', 'localita', 'paese'],
  provincia: ['provincia', 'prov', 'pr'],
  partita_iva: ['partitaiva', 'piva', 'iva', 'vat'],
  referente: ['referente', 'contatto', 'personadicontatto', 'nomeecognome', 'nomecognome', 'nominativo', 'persona', 'nome'],
  telefono: ['telefono', 'tel', 'cellulare', 'cell', 'mobile', 'numeroditelefono', 'numerotelefono', 'recapito'],
  email: ['email', 'mail', 'indirizzoemail', 'indirizzomail', 'postaelettronica'],
  note: ['note', 'nota', 'annotazioni', 'commenti', 'commento', 'interesse'],
};

const testo = (c: Cella): string => (c === null || c === undefined ? '' : c instanceof Date ? c.toLocaleDateString('it-IT') : String(c)).trim();
const semplice = (s: string) => s.normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase();

/** A quale colonna corrisponde ogni campo, se la riga è quella dei titoli. */
function colonne(riga: Cella[]): Partial<Record<Campo | 'cognome', number>> | null {
  const titoli = riga.map((c) => semplice(testo(c)));
  const usate = new Set<number>();
  const col: Partial<Record<Campo | 'cognome', number>> = {};
  for (const campo of Object.keys(TITOLI) as Campo[]) {
    for (const t of TITOLI[campo]) {
      const i = titoli.findIndex((x, n) => x === t && !usate.has(n));
      if (i >= 0) {
        col[campo] = i;
        usate.add(i);
        break;
      }
    }
  }
  const cognome = titoli.indexOf('cognome');
  if (cognome >= 0) col.cognome = cognome;
  return col.nome !== undefined && usate.size >= 2 ? col : null;
}

// Excel toglie gli zeri iniziali dai numeri: 118 è il CAP 00118.
const cifre = (s: string, n: number) => (/^\d+$/.test(s) && s.length < n && s.length >= n - 3 ? s.padStart(n, '0') : s);

/** La categoria scritta nel file, o che si capisce dal nome: "Ristoranti" e "Ristorante Da Ugo" sono "Ristorante". */
export function categoriaDa(s: string, categorie: string[]): string {
  const t = semplice(s);
  const altre = categorie.filter((c) => c !== 'altro' && semplice(c)).sort((a, b) => b.length - a.length);
  const uguale = altre.find((c) => semplice(c) === t);
  if (uguale) return uguale;
  // Senza l'ultima lettera, per il plurale. Le sigle corte valgono solo se uguali.
  const simile = altre.find((c) => semplice(c).length >= 5 && t.includes(semplice(c).slice(0, -1)));
  if (simile) return simile;
  const nota = /macell/.test(t) ? 'macelleria' : /salum/.test(t) ? 'salumeria' : /enotec|vini/.test(t) ? 'enoteca' : /bottega|alimentari|gastronomia/.test(t) ? 'bottega' : 'altro';
  return categorie.includes(nota) ? nota : 'altro';
}

/**
 * Trasforma le righe di un foglio in opportunità. Cerca la riga dei titoli tra
 * le prime 10; se non c'è, l'ordine è quello del prototipo: nome, tipo, CAP.
 */
export function leggiRighe(tabella: Cella[][], categorie: string[] = TIPOLOGIE): RigaImport[] {
  let col: Partial<Record<Campo | 'cognome', number>> | null = null;
  let inizio = 0;
  for (let i = 0; i < Math.min(10, tabella.length) && !col; i++) {
    col = colonne(tabella[i]);
    if (col) inizio = i + 1;
  }
  if (!col) {
    if (!tabella.some((r) => /^\d{3,5}$/.test(testo(r[2])))) {
      throw new Error('Non trovo le colonne. Nella prima riga servono i titoli, almeno “Nome” e “CAP”.');
    }
    col = { nome: 0, tipologia: 1, cap: 2 };
  }
  if (col.cap === undefined) throw new Error('Manca la colonna “CAP”: serve per dare ogni opportunità alla sua zona.');

  const c = col;
  const out: RigaImport[] = [];
  tabella.slice(inizio).forEach((r, i) => {
    if (r.every((x) => !testo(x))) return;
    const v = (campo: Campo | 'cognome') => (c[campo] === undefined ? '' : testo(r[c[campo]!]));
    const prov = v('provincia').toUpperCase();
    out.push({
      riga: inizio + i + 1,
      dati: {
        nome: v('nome'),
        tipologia: categoriaDa(v('tipologia') || v('nome'), categorie),
        cap: cifre(v('cap'), 5),
        indirizzo: v('indirizzo'),
        comune: v('comune'),
        provincia: /^[A-Z]{2}$/.test(prov) ? prov : '',
        partita_iva: cifre(v('partita_iva'), 11),
        referente: [v('referente'), v('cognome')].filter(Boolean).join(' '),
        telefono: v('telefono'),
        email: v('email'),
        note: v('note'),
      },
    });
  });
  return out;
}

/** Legge un testo CSV o incollato da Excel: separatore tabulazione, punto e virgola o virgola. */
export function leggiCsv(t: string): string[][] {
  t = t.replace(/^\uFEFF/, '');
  const prima = t.split(/\r?\n/).find((r) => r.trim()) ?? '';
  const sep = prima.includes('\t') ? '\t' : prima.includes(';') ? ';' : ',';
  const righe: string[][] = [[]];
  let campo = '';
  let virgolette = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (virgolette) {
      if (ch !== '"') campo += ch;
      else if (t[i + 1] === '"') { campo += '"'; i++; }
      else virgolette = false;
    } else if (ch === '"' && campo === '') virgolette = true;
    else if (ch === sep || ch === '\n') {
      righe[righe.length - 1].push(campo.trim());
      campo = '';
      if (ch === '\n') righe.push([]);
    } else if (ch !== '\r') campo += ch;
  }
  righe[righe.length - 1].push(campo.trim());
  return righe;
}

/** Legge un file .xlsx o .csv scelto dal dispositivo. */
export async function leggiFile(file: File): Promise<Cella[][]> {
  if (/\.xlsx$/i.test(file.name)) {
    // Caricato solo quando serve: chi non importa non lo scarica.
    const { readSheet } = await import('read-excel-file/browser');
    try {
      return (await readSheet(file)) as Cella[][];
    } catch {
      throw new Error('Non riesco a leggere questo file Excel. Prova a salvarlo di nuovo come .xlsx o come CSV.');
    }
  }
  if (/\.xls$/i.test(file.name)) throw new Error('È un file Excel vecchio (.xls): salvalo come .xlsx o CSV e riprova.');
  const byte = await file.arrayBuffer();
  try {
    return leggiCsv(new TextDecoder('utf-8', { fatal: true }).decode(byte));
  } catch {
    return leggiCsv(new TextDecoder('windows-1252').decode(byte)); // CSV salvato da Excel su Windows
  }
}
