import { capZona, type Comune, type Comuni } from './comuni';
import type { DatiAttivita } from './tipi';

export type Posizione = [lat: number, lon: number];

/** Un negozio dell'elenco preso da OpenStreetMap (scripts/aggiorna-attivita.mjs). I campi vuoti mancano. */
export interface Attivita {
  /** Identificativo in OpenStreetMap: n nodo, w linea, r relazione. */
  fonte: string;
  nome: string;
  tipologia: string;
  comune: string;
  cap?: string;
  indirizzo?: string;
  telefono?: string;
  email?: string;
  sito?: string;
  partita_iva?: string;
  /** Latitudine e longitudine. */
  pos?: Posizione;
}

export interface Candidato extends Attivita {
  cap: string;
  provincia: string;
}

/** Cosa ne sa già il CRM: lo dice il database (controlla_candidati). */
export type Esito = 'cliente' | 'aperta' | 'esclusa' | 'scartata' | 'persa';
export const NOMI_ESITO: Record<Esito, string> = {
  cliente: 'Già cliente',
  aperta: 'Già tra le opportunità',
  esclusa: 'Esclusa per tutti',
  scartata: 'Scartata',
  persa: 'Persa in passato',
};
/** Quelle perse si possono riprovare: restano tra i risultati. */
export const daContattare = (e: Esito | undefined) => !e || e === 'persa';

/** Le categorie che l'elenco contiene. */
export const CERCABILI = ['macelleria', 'salumeria', 'bottega', 'enoteca'];

export interface ElencoProvincia {
  aggiornato: string;
  attivita: Attivita[];
}

const scaricate = new Map<string, Promise<ElencoProvincia>>();

export function scaricaProvincia(prov: string): Promise<ElencoProvincia> {
  let p = scaricate.get(prov);
  if (!p) {
    p = fetch(`/attivita/${prov}.json`).then((r) => {
      if (!r.ok) throw new Error('Elenco delle attività non disponibile: riprova tra poco.');
      return r.json() as Promise<ElencoProvincia>;
    });
    p.catch(() => scaricate.delete(prov)); // si riprova alla prossima ricerca
    scaricate.set(prov, p);
  }
  return p;
}

/**
 * Le attività di una provincia con il loro CAP, solo quelle dei comuni scelti. Se sulla mappa il CAP
 * manca vale quello del comune, preferendo una zona di chi cerca. Con "zone" restano solo quelle zone.
 */
export function candidati(prov: string, elenco: Attivita[], comuni: Comuni, scelti: Comune[], zone: Set<string> | null): Candidato[] {
  const perNome = new Map(scelti.filter((c) => c.prov === prov).map((c) => [c.nome, c]));
  return elenco.flatMap((a) => {
    const c = perNome.get(a.comune);
    if (!c) return [];
    const cap = a.cap ?? c.zone.find((z) => zone?.has(z)) ?? c.zone[0];
    if (zone && !zone.has(capZona(cap, comuni.generici))) return [];
    return [{ ...a, cap, provincia: prov }];
  });
}

/** I dati da mandare al database per creare l'opportunità. */
export const datiCandidato = (c: Candidato): Partial<DatiAttivita> & { fonte: string } => ({
  fonte: c.fonte,
  nome: c.nome,
  tipologia: c.tipologia,
  cap: c.cap,
  indirizzo: c.indirizzo ?? '',
  comune: c.comune,
  provincia: c.provincia,
  telefono: c.telefono ?? '',
  email: c.email ?? '',
  partita_iva: c.partita_iva ?? '',
  note: [c.sito && `Sito: ${c.sito}`, `Mappa: ${linkMappa(c.fonte)}`].filter(Boolean).join('\n'),
});

const TIPI = { n: 'node', w: 'way', r: 'relation' } as const;
export const linkMappa = (fonte: string) => `https://www.openstreetmap.org/${TIPI[fonte[0] as keyof typeof TIPI]}/${fonte.slice(1)}`;

/** Apre il navigatore: l'app di Google Maps se c'è, altrimenti il sito. Parte da dove si trova chi lo tocca. */
export const linkNavigatore = ([lat, lon]: Posizione) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;

/** Distanza in linea d'aria, in km. */
export function distanza(a: Posizione, b: Posizione): number {
  const rad = Math.PI / 180;
  const x = (b[1] - a[1]) * rad * Math.cos(((a[0] + b[0]) / 2) * rad);
  const y = (b[0] - a[0]) * rad;
  return Math.hypot(x, y) * 6371;
}

/** "350 m", "2,4 km", "38 km", senza andare a capo prima dell'unità. */
export const nomeDistanza = (km: number) =>
  km < 0.95 ? `${Math.max(10, Math.round(km * 100) * 10)}\u00a0m` : `${km.toLocaleString('it-IT', { maximumFractionDigits: km < 10 ? 1 : 0 })}\u00a0km`;

/** I più vicini per primi; quelli senza posizione in fondo. */
export function perDistanza<T extends Attivita>(elenco: T[], da: Posizione): T[] {
  const km = new Map(elenco.map((c) => [c, c.pos ? distanza(da, c.pos) : Infinity]));
  return [...elenco].sort((a, b) => (km.get(a)! === km.get(b)! ? 0 : km.get(a)! - km.get(b)!));
}

/** Il sito scritto sulla mappa, solo se è un indirizzo web vero. */
export function linkSito(s: string | undefined): string | null {
  if (!s) return null;
  try {
    const u = new URL(/^[a-z]+:/i.test(s) ? s : `https://${s}`);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}
