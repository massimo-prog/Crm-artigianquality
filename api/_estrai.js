// Dai codici di una pagina web ai contatti dell'attività che la pubblica.

const ENTITA = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', agrave: 'à', egrave: 'è', eacute: 'é', igrave: 'ì', ograve: 'ò', ugrave: 'ù', rsquo: '’', ndash: '–', mdash: '—', middot: '·', bull: '•', deg: '°', copy: '©' };
const carattere = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ');
const decodifica = (s) => s
  .replace(/&#x([0-9a-f]{1,6});/gi, (_, n) => carattere(parseInt(n, 16)))
  .replace(/&#(\d{1,7});/g, (_, n) => carattere(Number(n)))
  .replace(/&([a-z]+);/gi, (x, n) => ENTITA[n] ?? ENTITA[n.toLowerCase()] ?? x);
const pulito = (s) => (typeof s === 'string' || typeof s === 'number' ? decodifica(String(s)).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '');
const primo = (x) => (Array.isArray(x) ? x[0] : x);

function testoDi(html) {
  return decodifica(html
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/h\d|\/td|\/tr|\/address|\/section|\/footer)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' '))
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n[\n ]*/g, '\n');
}

/** I dati che il sito prepara per i motori di ricerca (schema.org). */
function datiStrutturati(html) {
  const tutti = [];
  const visita = (x, livello = 0) => {
    if (!x || typeof x !== 'object' || livello > 6) return;
    if (Array.isArray(x)) return x.forEach((y) => visita(y, livello + 1));
    tutti.push(x);
    for (const v of Object.values(x)) visita(v, livello + 1);
  };
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { visita(JSON.parse(m[1])); } catch { /* scritto male: si usa il testo della pagina */ }
  }
  const attivita = tutti.filter((x) => x.name && (x.address || x.telephone || x.vatID)
    && !/Person|Product|Event|Review|Offer/.test([x['@type']].flat().join(' ')));
  const voto = (x) => (x.address ? 2 : 0) + (x.telephone ? 1 : 0);
  return attivita.sort((a, b) => voto(b) - voto(a))[0] ?? null;
}

/** Controlla l'ultima cifra: evita di prendere per partita IVA un numero qualsiasi. */
export function partitaIvaValida(s) {
  if (!/^\d{11}$/.test(s) || /^0+$/.test(s)) return false;
  let somma = 0;
  for (let i = 0; i < 10; i++) {
    const c = Number(s[i]) * (i % 2 ? 2 : 1);
    somma += c > 9 ? c - 9 : c;
  }
  return (10 - (somma % 10)) % 10 === Number(s[10]);
}

const telefono = (s) => {
  const t = pulito(s).replace(/^tel:/i, '').replace(/^\+?\s*(?:00)?39[\s.-]*(?=[03])/, '').replace(/\(0\)/g, '0').replace(/[^\d]+/g, ' ').trim();
  return /^(?:0\d{5,10}|3\d{8,9}|800\d{5,6})$/.test(t.replace(/ /g, '')) ? t : '';
};
const TELEFONO = /(?<![\d/.])(?:\+\s?39[\s.-]*)?(?:0\d{1,3}[\s./-]*\d(?:[\s.-]?\d){4,7}|3\d{2}[\s./-]*\d(?:[\s.-]?\d){5,6})(?!\d)/;
const STRADE = 'Via|Viale|V\\.le|Piazza|P\\.zza|P\\.za|Piazzale|Corso|C\\.so|Largo|Vicolo|Strada|Galleria|Borgo|Località|Loc\\.';
const INDIRIZZO = new RegExp(
  `(?<![\\p{L}])((?:${STRADE})\\s[^\\n|,;:]{2,50}?,?\\s*(?:n[.°]?\\s*)?\\d{1,4}(?:\\s?/\\s?\\w{1,3}|[a-zA-Z](?![\\p{L}]))?)`
  + `[\\s,;|•·–-]{1,6}(?:I-)?(\\d{5})[\\s,–-]{1,4}([\\p{Lu}][\\p{L}'’ ]{1,40}?)(?:\\s*[,–-]?\\s*\\(\\s?([A-Za-z]{2})\\s?\\)|[\\s,–-]+([A-Z]{2})(?![\\p{L}])|(?=\\s*(?:[\\n,.;|•·–-]|Tel|$)))`, 'gu');

/** Nome, indirizzo, telefono, email e partita IVA pubblicati in una pagina del sito. */
export function estrai(html, host, interna = false) {
  const d = {};
  const metti = (k, v) => { const x = pulito(v); if (x && !d[k] && x.length <= 200) d[k] = x; };
  const testo = testoDi(html);
  const s = datiStrutturati(html);

  if (s) {
    metti('nome', s.name);
    const a = primo(s.address);
    if (a && typeof a === 'object') {
      metti('indirizzo', a.streetAddress);
      if (/^\s*\d{5}\s*$/.test(String(a.postalCode ?? ''))) metti('cap', a.postalCode);
      metti('comune', a.addressLocality);
      if (/^\s*[A-Z]{2}\s*$/i.test(String(a.addressRegion ?? ''))) metti('provincia', String(a.addressRegion).toUpperCase());
    }
    metti('telefono', telefono(primo(s.telephone) ?? ''));
  }
  const meta = (nome) => html.match(new RegExp(`<meta\\b(?=[^>]*(?:property|name)=["']${nome}["'])[^>]*?content=(?:"([^"]*)"|'([^']*)')`, 'i'))?.slice(1).find(Boolean);
  metti('nome', meta('og:site_name'));
  const titolo = pulito(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').split(/\s+[|–—·-]\s+|\s*[|»]\s*/).filter((x) => !/^(home( ?page)?|benvenut[oi]|contatti|chi siamo)$/i.test(x));
  // "Natale – Bottega Ada": tra i pezzi del titolo vale quello che somiglia al nome del sito.
  const semplice = (x) => x.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
  const sito = semplice(host.replace(/^www\./, '').replace(/\.[a-z]+$/, ''));
  metti('nome', titolo.find((x) => semplice(x).length > 2 && (sito.includes(semplice(x)) || semplice(x).includes(sito))) ?? titolo.at(interna ? -1 : 0));

  if (!d.indirizzo || !d.cap) {
    const trovati = [...testo.matchAll(INDIRIZZO)];
    const [m] = trovati;
    if (m) {
      for (const k of ['indirizzo', 'cap', 'comune', 'provincia']) delete d[k];
      metti('indirizzo', m[1].replace(/,\s*(?:n[.°]?\s*)?(?=\d)/, ' '));
      metti('cap', m[2]);
      metti('comune', m[3]);
      metti('provincia', (m[4] ?? m[5] ?? '').toUpperCase());
      if (new Set(trovati.map((x) => x[2] + x[1].toLowerCase().replace(/[^a-z0-9]/g, ''))).size > 1) d.piuSedi = true;
    }
  }

  for (const m of html.matchAll(/href=["']\s*tel:([^"']+)["']/gi)) {
    let t = m[1];
    try { t = decodeURIComponent(t); } catch { /* resta com'è */ }
    metti('telefono', telefono(t));
  }
  if (!d.telefono) metti('telefono', telefono(testo.match(TELEFONO)?.[0] ?? ''));

  const email = [
    ...[...html.matchAll(/href=["']\s*mailto:([^"'?]+)/gi)].map((m) => { try { return decodeURIComponent(m[1]); } catch { return m[1]; } }),
    ...(typeof s?.email === 'string' ? [s.email.replace(/^mailto:/i, '')] : []),
    ...(testo.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,10}(?![\w-])/gi) ?? []),
  ].map((x) => pulito(x).toLowerCase()).filter((x) => /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(x) && !/\.(png|jpe?g|gif|webp|svg)$/.test(x) && !/(^|[@.])(pec|legalmail|example|sentry|wixpress)[.-]|@(.+\.)?pec\./.test(x));
  const dominio = host.replace(/^www\./, '');
  metti('email', email.find((x) => x.endsWith(`@${dominio}`)) ?? email[0]);

  // Una sola partita IVA: nelle pagine può esserci anche quella di chi ha fatto il sito.
  const iva = new Set([...`${testo}\nP.IVA ${pulito(s?.vatID)}`.matchAll(/(?:p(?:artita|art)?[\s.]*iva|vat)[^\d\n]{0,25}((?:\d[\s.]?){10}\d)(?!\d)/gi)].map((m) => m[1].replace(/\D/g, '')).filter(partitaIvaValida));
  if (iva.size === 1) [d.partita_iva] = iva;
  return d;
}

/** L'indirizzo della pagina dei contatti, se è nello stesso sito. */
export function paginaContatti(html, u) {
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    if (!/contatt|contact|dove[\s-]?siamo/i.test(`${m[1]} ${pulito(m[2])}`) || /^(mailto|tel|javascript):/i.test(m[1].trim())) continue;
    try {
      const v = new URL(decodifica(m[1].trim()), u);
      if (v.hostname === u.hostname && v.href !== u.href) return v;
    } catch { /* link scritto male */ }
  }
  return null;
}
