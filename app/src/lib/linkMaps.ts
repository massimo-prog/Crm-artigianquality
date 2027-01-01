import { sb } from './supabase';
import { comuneEsatto, parole, type Comuni } from './comuni';
import { categoriaDa } from './importa';
import type { Dettato } from './dettatura';
import type { DatiAttivita } from './tipi';

const LINK = /https:\/\/(?:maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(?:www\.|maps\.)?google\.(?:com|it)\/(?:maps|\?))\S+/i;
/** Il link di Google Maps contenuto nel testo, se c'è. */
export const trovaLink = (testo: string): string | null => testo.match(LINK)?.[0] ?? null;

const STRADA = /^(via|viale|v\.le|piazza|p\.za|piazzale|p\.le|piazzetta|corso|c\.so|largo|vicolo|galleria|contrada|strada|str\.|borgo|località|loc\.|frazione|ss|sp)(?![\p{L}])/iu;

/**
 * Nome e indirizzo scritti dentro il link di un posto condiviso da Google Maps:
 * "Bottega Ada, Via Roma, 16, 40026 Imola BO". Telefono, sito ed email nel link non ci sono.
 */
export function leggiLink(indirizzo: string, comuni: Comuni | null): Partial<DatiAttivita> {
  let u = new URL(indirizzo);
  const poi = u.hostname.startsWith('consent.') && u.searchParams.get('continue');
  if (poi) u = new URL(poi);
  const nelPercorso = u.pathname.match(/\/maps\/place\/([^/@]+)/)?.[1];
  const posto = (nelPercorso ? decodeURIComponent(nelPercorso.replace(/\+/g, ' ')) : u.searchParams.get('q') ?? '').trim();
  if (!posto || /^[\d\s.,°'"NSEWO+-]+$/.test(posto)) return {}; // un punto sulla mappa, non un'attività

  const d: Partial<DatiAttivita> = {};
  const pezzi = posto.split(',').map((x) => x.trim()).filter(Boolean);
  if (pezzi.length > 1 && /^(italia|italy)$/i.test(pezzi.at(-1)!)) pezzi.pop();
  const citta = pezzi.length > 1 ? pezzi.at(-1)!.match(/^(\d{5})\s+(.+?)(?:\s+\(?([A-Z]{2})\)?)?$/) : null;
  if (citta) {
    pezzi.pop();
    [, d.cap, d.comune] = citta;
    const c = comuni && (comuneEsatto(comuni, `${citta[2]} ${citta[3] ?? ''}`) ?? comuneEsatto(comuni, citta[2]));
    if (c && (!citta[3] || c.prov === citta[3])) d.comune = c.nome;
    const prov = citta[3] ?? c?.prov;
    if (prov) d.provincia = prov;
  }
  // Il nome può contenere virgole: l'indirizzo comincia dalla strada.
  const strada = pezzi.findIndex((x) => STRADA.test(x));
  const taglio = strada >= 0 ? strada : citta ? 1 : pezzi.length;
  const nome = pezzi.slice(0, taglio).join(', ');
  const via = pezzi.slice(taglio).join(', ').replace(/, (?=\d)/g, ' ');
  if (nome) d.nome = nome;
  if (via) d.indirizzo = via;
  return d;
}

/** Il link dà nome e indirizzo; il testo scritto o dettato accanto dà il resto (telefono, referente, note…). */
export function unisciLink(link: Partial<DatiAttivita>, { dati, avvisi }: Dettato, categorie: string[]): Dettato {
  const d = { ...dati, ...link };
  const uguali = (a = '', b = '') => parole(a).join(' ') === parole(b).join(' ');
  if (link.nome) {
    // Accanto al link alcuni telefoni scrivono di nuovo il nome; altrimenti quel testo è una nota.
    if (dati.nome && !uguali(dati.nome, link.nome)) d.note = [dati.nome, dati.note].filter(Boolean).join('. ');
    const c = categoriaDa(link.nome, categorie);
    if (!dati.tipologia || uguali(dati.nome, link.nome)) d.tipologia = c !== 'altro' ? c : dati.tipologia ?? '';
    if (!d.tipologia) delete d.tipologia;
  }
  return { dati: d, avvisi: link.cap ? [] : avvisi };
}

/** Dove porta un link breve: lo dice la funzione del sito, perché il browser non può leggerlo. */
export async function apriLink(link: string): Promise<string> {
  const u = new URL(link);
  if (!u.hostname.endsWith('goo.gl')) return link;
  const { data } = await sb().auth.getSession();
  const r = await fetch('/api/link-maps', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token ?? ''}` },
    body: JSON.stringify({ link }),
  }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { url?: string; errore?: string } | null;
  if (!j?.url) throw new Error(j?.errore ?? 'Non riesco ad aprire il link: controlla la connessione.');
  return j.url;
}
