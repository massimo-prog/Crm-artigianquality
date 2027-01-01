import { sb } from './supabase';
import { comuneEsatto, parole, type Comuni } from './comuni';
import { categoriaDa } from './importa';
import type { Dettato } from './dettatura';
import type { DatiAttivita } from './tipi';

const MAPS = /^https:\/\/(?:maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(?:www\.|maps\.)?google\.(?:com|it)\/(?:maps|\?))\S+/i;
/** Il primo link contenuto nel testo, se c'è: di Google Maps, della ricerca Google o del sito di un negozio. */
export const trovaLink = (testo: string): string | null =>
  testo.match(/(?<![\w@./-])(?:https?:\/\/|www\.)[^\s<>"]+\.[^\s<>"]*[^\s<>".,;:)]/i)?.[0] ?? null;
const RICERCA = /^https:\/\/(?:www\.)?google\.(?:com|it)\/search\?/i;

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
  // Luogo e nome dal link; per il resto vale quello che è stato scritto o detto.
  const d = { ...link, ...dati };
  for (const k of ['nome', 'indirizzo', 'cap', 'comune', 'provincia'] as const) if (link[k]) d[k] = link[k];
  const uguali = (a = '', b = '') => parole(a).join(' ') === parole(b).join(' ');
  if (link.nome) {
    // Accanto al link alcuni telefoni scrivono di nuovo il nome; altrimenti quel testo è una nota.
    if (dati.nome && !uguali(dati.nome, link.nome)) d.note = [dati.nome, dati.note].filter(Boolean).join('. ');
    const c = categoriaDa(link.nome, categorie);
    if (!dati.tipologia || uguali(dati.nome, link.nome)) d.tipologia = c !== 'altro' ? c : dati.tipologia ?? '';
    if (!d.tipologia) delete d.tipologia;
  }
  return { dati: d, avvisi: link.comune ? [] : avvisi };
}

async function chiedi<T>(funzione: string, link: string): Promise<T> {
  const { data } = await sb().auth.getSession();
  const r = await fetch(`/api/${funzione}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token ?? ''}` },
    body: JSON.stringify({ link }),
  }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as (T & { errore?: string }) | null;
  if (!r?.ok || !j) throw new Error(j?.errore ?? 'Non riesco ad aprire il link: controlla la connessione.');
  return j;
}

interface Sito {
  ricerca?: string;
  maps?: string;
  sito?: string;
  dati?: Partial<DatiAttivita> & { piuSedi?: boolean };
}
export interface Posto {
  dati: Partial<DatiAttivita>;
  /** Da dove arrivano i dati e cosa controllare, già scritto per chi legge. */
  avviso: string;
}
const SOLO_NOME = 'Un link di ricerca contiene solo il nome: per l’indirizzo incolla il link di Google Maps o il sito del negozio.';

/** I dati contenuti nei siti si scrivono in tanti modi: qui comune e provincia diventano quelli dell'elenco. */
export function sistemaSito({ piuSedi, ...d }: NonNullable<Sito['dati']>, sito: string, comuni: Comuni | null): Posto {
  const c = comuni && d.comune ? comuneEsatto(comuni, `${d.comune} ${d.provincia ?? ''}`) ?? comuneEsatto(comuni, d.comune) : null;
  if (c && (!d.provincia || d.provincia === c.prov)) {
    d.comune = c.nome;
    d.provincia = c.prov;
    if (!d.cap && c.zone.length === 1) [d.cap] = c.zone;
  }
  return { dati: d, avviso: `Dati presi da ${sito}.${piuSedi ? ' Ha più sedi: controlla che l’indirizzo sia quello giusto.' : ''}` };
}

/** I dati che si ricavano da un link incollato. */
export async function leggiPosto(link: string, comuni: Comuni | null): Promise<Posto> {
  const daMaps = (url: string): Posto => {
    const dati = leggiLink(url, comuni);
    if (!dati.nome && !dati.indirizzo) throw new Error('In questo link non c’è il nome di un’attività: aprila in Google Maps e usa Condividi.');
    return { dati, avviso: 'Il telefono nel link di Google Maps non c’è: se lo sai, scrivilo.' };
  };
  const intero = /^www\./i.test(link) ? `https://${link}` : link;
  if (RICERCA.test(intero)) {
    const nome = new URL(intero).searchParams.get('q')?.trim();
    return { dati: nome ? { nome } : {}, avviso: SOLO_NOME };
  }
  if (MAPS.test(intero)) {
    return daMaps(/^https:\/\/(maps\.app\.)?goo\.gl\//i.test(intero) ? (await chiedi<{ url: string }>('link-maps', intero)).url : intero);
  }
  const r = await chiedi<Sito>('link-sito', intero);
  if (r.maps) return daMaps(r.maps);
  if (r.ricerca) return { dati: { nome: r.ricerca }, avviso: SOLO_NOME };
  return sistemaSito(r.dati ?? {}, r.sito ?? 'sito', comuni);
}
