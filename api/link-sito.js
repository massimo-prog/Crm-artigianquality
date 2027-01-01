// Funzione di Vercel: legge i contatti dal sito di un'attività, o dice dove porta un link di share.google.
// Delle pagine di Google si segue solo il rimando: il contenuto non si legge. Dal sito tornano solo i contatti.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import { BlockList, isIP } from 'node:net';
import { google, indirizzo, risposta, senzaAccesso } from './_comune.js';
import { estrai, paginaContatti } from './_estrai.js';

const MAX = 1_500_000;
const WEB = ['https:', 'http:'];

// Reti private e riservate: la funzione deve raggiungere solo siti pubblici.
const riservati = new BlockList();
for (const [rete, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) riservati.addSubnet(rete, n, 'ipv4');
/** Di IPv6 si accettano solo gli indirizzi pubblici (2000::/3), senza quelli che ne nascondono uno IPv4. */
const pubblicoV6 = new BlockList();
pubblicoV6.addSubnet('2000::', 3, 'ipv6');
const tunnel = new BlockList();
for (const [rete, n] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16]]) tunnel.addSubnet(rete, n, 'ipv6');
export const pubblico = (ip) => (isIP(ip) === 4 ? !riservati.check(ip, 'ipv4')
  : isIP(ip) === 6 ? pubblicoV6.check(ip, 'ipv6') && !tunnel.check(ip, 'ipv6') : false);

/** Il controllo è nella stessa ricerca usata per collegarsi, così l'indirizzo non può cambiare nel mezzo. */
const cerca = (ammesso) => (nome, opzioni, fatto) => dns.lookup(nome, { ...opzioni, all: true }, (e, trovati) => {
  if (e) return fatto(e);
  if (!trovati.length || !trovati.every((x) => ammesso(x.address))) return fatto(new Error('indirizzo non pubblico'));
  return opzioni.all ? fatto(null, trovati) : fatto(null, trovati[0].address, trovati[0].family);
});

export function apri(u, soloRimando = false, ammesso = pubblico) {
  return new Promise((ok, errore) => {
    const nome = u.hostname.replace(/^\[|\]$/g, '');
    if (isIP(nome) && !ammesso(nome)) return errore(new Error('indirizzo non pubblico'));
    const r = (u.protocol === 'http:' ? http : https).get(u, {
      lookup: cerca(ammesso), signal: AbortSignal.timeout(7000),
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; lettura-contatti)', accept: 'text/html', 'accept-language': 'it', 'accept-encoding': 'identity' },
    }, (x) => {
      const dove = x.statusCode >= 300 && x.statusCode < 400 ? x.headers.location : undefined;
      if (dove || soloRimando || x.statusCode !== 200 || !/html/i.test(x.headers['content-type'] ?? '')) {
        x.destroy();
        return ok({ status: x.statusCode, dove, html: '' });
      }
      const pezzi = [];
      let n = 0;
      const fine = () => {
        const b = Buffer.concat(pezzi);
        const set = `${x.headers['content-type']} ${b.subarray(0, 2000).toString('latin1')}`.match(/charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8';
        let html;
        try { html = new TextDecoder(set).decode(b); } catch { html = b.toString('utf8'); }
        ok({ status: 200, html });
      };
      x.on('data', (p) => {
        pezzi.push(p);
        n += p.length;
        if (n > MAX) { fine(); x.destroy(); } // il resto non serve
      });
      x.on('end', fine);
      x.on('error', errore);
    });
    r.on('error', errore);
  });
}

// Qui i contatti sono di chi gestisce il portale, o le regole non permettono di raccoglierli in automatico.
const PORTALI = /(^|\.)(facebook|fb|instagram|tiktok|linkedin|x|twitter|youtube|tripadvisor|thefork|paginegialle|paginebianche|virgilio|yelp|justeat|deliveroo|glovoapp|amazon|ebay|subito|whatsapp|wa|linktr)\.[a-z.]{2,6}$/i;
const ricerca = (u) => google(u) && u.pathname === '/search' && u.searchParams.get('q');

export async function leggiSito(partenza, apre = apri) {
  let u = partenza;
  for (let i = 0; i < 7; i++) {
    const daGoogle = u.hostname === 'share.google' || google(u);
    if (ricerca(u)) return { ricerca: u.searchParams.get('q').slice(0, 200) };
    if (google(u) && /^\/maps(\/|$)/.test(u.pathname)) return { maps: u.href };
    if (google(u) && u.hostname.startsWith('consent.')) {
      const poi = indirizzo(u.searchParams.get('continue') ?? '', WEB);
      if (!poi) break;
      u = poi;
      continue;
    }
    if (!daGoogle && PORTALI.test(u.hostname)) return { errore: 'Da questo sito non leggo i contatti: incolla il sito del negozio o il suo link di Google Maps.' };
    const r = await apre(u, daGoogle);
    if (r.dove) {
      const poi = indirizzo(new URL(r.dove, u).href, WEB);
      if (!poi) break;
      u = poi;
      continue;
    }
    if (daGoogle) return { errore: 'Questo link di Google non porta a un negozio: incolla il link di Google Maps o il sito del negozio.' };
    if (!r.html) return { errore: 'Il sito non si lascia leggere: compila i campi a mano.' };

    const interna = u.pathname !== '/';
    const dati = estrai(r.html, u.hostname, interna);
    const manca = () => ['indirizzo', 'cap', 'telefono', 'email', 'partita_iva'].some((k) => !dati[k]);
    const aggiungi = (altri) => {
      // L'indirizzo si prende tutto da una pagina sola.
      const gruppo = ['indirizzo', 'cap', 'comune', 'provincia', 'piuSedi'];
      if (altri.indirizzo && (!dati.indirizzo || (!dati.cap && altri.cap))) for (const k of gruppo) { delete dati[k]; if (altri[k]) dati[k] = altri[k]; }
      for (const k of ['nome', 'telefono', 'email', 'partita_iva']) if (!dati[k] && altri[k]) dati[k] = altri[k];
    };
    // Si guardano al massimo altre due pagine dello stesso sito: i contatti e la prima pagina.
    const contatti = manca() ? paginaContatti(r.html, u) : null;
    const altre = [contatti, interna && manca() ? new URL('/', u) : null].filter(Boolean);
    const lette = await Promise.all(altre.map((p) => apre(p).catch(() => null)));
    lette.forEach((x, i) => x?.html && aggiungi(estrai(x.html, u.hostname, altre[i].pathname !== '/')));
    return { sito: u.hostname.replace(/^www\./, ''), dati };
  }
  return { errore: 'Il link non porta a una pagina leggibile.' };
}

export async function POST(richiesta) {
  const { link } = await richiesta.json().catch(() => ({}));
  const negato = await senzaAccesso(richiesta);
  if (negato) return negato;
  const u = typeof link === 'string' && link.length < 2000 ? indirizzo(link, WEB) : null;
  if (!u) return risposta(400, { errore: 'Non è un link valido.' });
  try {
    const r = await leggiSito(u);
    return risposta(r.errore ? 422 : 200, r);
  } catch {
    return risposta(502, { errore: 'Il sito non risponde: controlla il link o compila i campi a mano.' });
  }
}
