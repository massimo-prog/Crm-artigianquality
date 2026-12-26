// Rigenera app/public/attivita/, l'elenco dei negozi in cui cercare nuovi clienti: un file per provincia.
// Fonte: OpenStreetMap (© OpenStreetMap contributors, licenza ODbL), estratto Italia di OpenStreetMap France.
// Lo lancia .github/workflows/aggiorna-attivita.yml, che prepara i due file con osmium.
// Uso: node scripts/aggiorna-attivita.mjs <negozi.geojsonseq> <confini.geojsonseq> <data AAAA-MM-GG>
import { createReadStream, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

// Categoria del CRM per ogni tipo di negozio di OpenStreetMap.
export const CATEGORIE = {
  butcher: 'macelleria',
  deli: 'salumeria',
  cheese: 'bottega', convenience: 'bottega', grocery: 'bottega', food: 'bottega', farm: 'bottega',
  wine: 'enoteca', alcohol: 'enoteca',
};

// Supermercati e catene che sulla mappa non sono sempre segnati come tali: non comprano dagli agenti.
const CATENE = /^(coop|dico|pam|md|sisa|sigma|ok sigma|coal|crai|spar|tigre|in ?s)$|\b(conad|incoop|despar|eurospar|carrefour|eurospin|naturasi|signorvino|lidl|todis|penny market|express gs|gs express|simply|altromercato|a ?& ?o|crai|sigma)\b/;
const catena = (nome) => CATENE.test(nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’.]/g, ' ').replace(/\s+/g, ' ').trim());

// Comuni che OpenStreetMap chiama in un altro modo.
const ALTRI_NOMI = {
  'Reggio Emilia': "Reggio nell'Emilia", 'Camino Monferrato': 'Camino', 'Cosio di Arroscia': "Cosio d'Arroscia", 'Vodo di Cadore': 'Vodo Cadore',
};

const semplice = (s) => (s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const pulito = (s, max) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Partita IVA con cifra di controllo corretta, altrimenti vuota: il CRM rifiuterebbe la riga. */
export function partitaIva(s) {
  const v = (s ?? '').toUpperCase().replace(/[\s.]/g, '').replace(/^IT/, '');
  if (!/^\d{11}$/.test(v) || v === '00000000000') return '';
  const somma = [...v].reduce((t, c, i) => {
    const n = Number(c) * (i % 2 ? 2 : 1);
    return t + (n > 9 ? n - 9 : n);
  }, 0);
  return somma % 10 === 0 ? v : '';
}

/** Un punto del negozio: quello segnato, o il centro dell'edificio. */
export function centro(g) {
  const [x0, y0, x1, y1] = riquadro(g);
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/** Latitudine e longitudine, precise al metro. */
export const posizione = ([lon, lat]) => [lat, lon].map((x) => Number(x.toFixed(5)));

function riquadro(g) {
  const r = [Infinity, Infinity, -Infinity, -Infinity];
  const giro = (c) => {
    if (typeof c[0] === 'number') {
      r[0] = Math.min(r[0], c[0]); r[1] = Math.min(r[1], c[1]);
      r[2] = Math.max(r[2], c[0]); r[3] = Math.max(r[3], c[1]);
    } else c.forEach(giro);
  };
  giro(g.coordinates);
  return r;
}

export function dentro([x, y], g) {
  const anelli = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat();
  let si = false; // pari e dispari: un buco nel poligono si toglie da solo
  for (const a of anelli) {
    for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
      const [xi, yi] = a[i];
      const [xj, yj] = a[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) si = !si;
    }
  }
  return si;
}

/** Trova il poligono che contiene un punto, guardando solo quelli della sua casella di 0,1 gradi. */
export function mappa(aree) {
  const caselle = new Map();
  for (const a of aree) {
    const [x0, y0, x1, y1] = riquadro(a.geometry);
    for (let i = Math.floor(x0 * 10); i <= Math.floor(x1 * 10); i++) {
      for (let j = Math.floor(y0 * 10); j <= Math.floor(y1 * 10); j++) {
        const k = `${i},${j}`;
        if (!caselle.has(k)) caselle.set(k, []);
        caselle.get(k).push(a);
      }
    }
  }
  return (p) => (caselle.get(`${Math.floor(p[0] * 10)},${Math.floor(p[1] * 10)}`) ?? []).find((a) => dentro(p, a.geometry));
}

/** Il comune di comuni.txt a cui corrisponde un nome di OpenStreetMap. La provincia serve solo per gli omonimi. */
export function trovaComuni(testo) {
  const perNome = new Map();
  for (const riga of testo.trim().split('\n')) {
    const [nome, prov, caps, altro] = riga.split('|');
    const c = { nome, prov, caps: caps.split(',') };
    for (const n of new Set([semplice(nome), semplice(altro)])) {
      if (n) perNome.set(n, [...(perNome.get(n) ?? []), c]);
    }
  }
  return (tag, prov) => {
    const nomi = [ALTRI_NOMI[tag.name], tag['name:it'], tag.name, ...(tag.name ?? '').split(/\s*[-/]\s*/), tag.old_name];
    for (const n of nomi) {
      const c = perNome.get(semplice(n)) ?? [];
      if (c.length === 1) return c[0];
      const uno = c.filter((x) => x.prov === prov);
      if (uno.length === 1) return uno[0];
    }
    return null;
  };
}

/** Una riga dell'elenco, o il motivo per cui il negozio resta fuori. */
export function leggiNegozio(tag, comune) {
  const tipologia = (tag.shop ?? '').split(';').map((s) => CATEGORIE[s.trim()]).find(Boolean);
  const nome = pulito(tag.name, 200);
  if (!tipologia) return 'altro tipo';
  if (!nome) return 'senza nome';
  if (tag['brand:wikidata'] || catena(nome)) return 'catena';
  if (!comune) return 'fuori dai comuni';
  const cap = (tag['addr:postcode'] ?? '').trim();
  const via = pulito(tag['addr:street'] ?? tag['addr:place'], 250);
  return {
    nome,
    tipologia,
    // Il CAP scritto sulla mappa vale solo se è del comune; altrimenti lo sceglie l'app.
    cap: comune.caps.includes(cap) ? cap : '',
    comune: comune.nome,
    indirizzo: via && [via, pulito(tag['addr:housenumber'], 20)].filter(Boolean).join(' '),
    telefono: pulito((tag.phone ?? tag['contact:phone'] ?? tag.mobile ?? tag['contact:mobile'] ?? '').split(';')[0], 60),
    email: pulito((tag.email ?? tag['contact:email'] ?? '').split(';')[0], 200).toLowerCase(),
    sito: pulito((tag.website ?? tag['contact:website'] ?? '').split(';')[0], 300),
    partita_iva: partitaIva(tag['ref:vatin']),
  };
}

async function* oggetti(file) {
  for await (const riga of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    const r = riga.replace(/^\x1e/, '');
    if (r) yield JSON.parse(r);
  }
}

async function genera(negozi, confini, data) {
  const radice = new URL('../app/', import.meta.url);
  const testoComuni = readFileSync(new URL('src/dati/comuni.txt', radice), 'utf8');
  const comuneDi = trovaComuni(testoComuni);
  const aree = [];
  for await (const o of oggetti(confini)) {
    const t = o.properties;
    if (!/Polygon$/.test(o.geometry.type) || t.boundary !== 'administrative' || !t['ref:ISTAT']) continue;
    if (t.admin_level === '8') aree.push(o);
  }
  const area = mappa(aree);
  // Le prime tre cifre del codice ISTAT sono la provincia: la sigla si impara dai comuni senza omonimi.
  const sigle = new Map();
  for (const a of aree) {
    const c = comuneDi(a.properties);
    if (c) sigle.set(a.properties['ref:ISTAT'].slice(0, 3), c.prov);
  }

  const righe = new Map(testoComuni.trim().split('\n').map((r) => [r.split('|')[1], []]));
  const fuori = {};
  const senzaComune = new Set();
  const visti = new Set();
  for await (const o of oggetti(negozi)) {
    const t = o.properties;
    const fonte = `${t['@type']?.[0]}${t['@id']}`;
    if (visti.has(fonte)) continue; // un edificio può uscire sia come linea sia come area
    visti.add(fonte);
    const p = centro(o.geometry);
    const a = area(p);
    const c = a ? comuneDi(a.properties, sigle.get(a.properties['ref:ISTAT'].slice(0, 3))) : null;
    if (a && !c) senzaComune.add(a.properties.name);
    const n = leggiNegozio(t, c);
    if (typeof n === 'string') fuori[n] = (fuori[n] ?? 0) + 1;
    else righe.get(c.prov).push({ fonte, ...n, pos: posizione(p) });
  }

  const cartella = fileURLToPath(new URL('public/attivita/', radice));
  rmSync(cartella, { recursive: true, force: true });
  mkdirSync(cartella, { recursive: true });
  const conta = { totale: 0, con_telefono: 0, con_indirizzo: 0 };
  for (const [prov, elenco] of righe) {
    elenco.sort((a, b) => a.comune.localeCompare(b.comune, 'it') || a.nome.localeCompare(b.nome, 'it') || a.fonte.localeCompare(b.fonte));
    for (const n of elenco) {
      conta.totale++;
      conta[n.tipologia] = (conta[n.tipologia] ?? 0) + 1;
      if (n.telefono) conta.con_telefono++;
      if (n.indirizzo) conta.con_indirizzo++;
      for (const k of Object.keys(n)) if (!n[k]) delete n[k];
    }
    // Una riga per negozio: gli aggiornamenti si leggono bene nella storia del repository.
    writeFileSync(`${cartella}${prov}.json`, `{"aggiornato":"${data}","attivita":[\n${elenco.map((n) => JSON.stringify(n)).join(',\n')}\n]}\n`);
  }
  const esito = {
    aggiornato: data, ...conta, escluse: fuori,
    confini_comuni: aree.length, comuni_non_riconosciuti: [...senzaComune].sort(),
  };
  writeFileSync(`${cartella}riepilogo.json`, JSON.stringify(esito, null, 2) + '\n');
  console.log(esito);
  if (conta.totale < 5000) throw new Error('Troppo pochi negozi: qualcosa non va, l’elenco non si aggiorna.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await genera(...process.argv.slice(2));
