/**
 * Le zone si scelgono scrivendo la città, ma nel database restano CAP: così valgono
 * anche per le opportunità, che hanno sempre il CAP e non sempre il comune.
 */
export interface Comune {
  nome: string;
  prov: string;
  /** I CAP da assegnare per coprire il comune: per le città con più CAP è quello generico. */
  zone: string[];
  /** Parole del nome (e della provincia) per la ricerca. */
  parole: string[];
}

export interface Comuni {
  elenco: Comune[];
  perZona: Map<string, Comune[]>;
  /** I CAP generici delle città con più CAP, come 40100. */
  generici: Set<string>;
}

export const parole = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Oristano e Gorizia hanno un CAP solo, ma con le prime tre cifre di Cagliari e Trieste.
const NON_GENERICI = ['09170', '34170'];

/** Come cap_zona nel database: 40121 → 40100. */
export function capZona(cap: string, generici: Set<string>): string {
  const g = cap.slice(0, 3) + '00';
  return generici.has(g) && !NON_GENERICI.includes(cap) ? g : cap;
}

export function leggiComuni(testo: string, capGenerici: string[]): Comuni {
  const generici = new Set(capGenerici);
  const perZona = new Map<string, Comune[]>();
  const elenco = testo.trim().split('\n').map((riga) => {
    const [nome, prov, caps, altro = ''] = riga.split('|');
    const zone = [...new Set(caps.split(',').map((c) => capZona(c, generici)))];
    const c: Comune = { nome, prov, zone, parole: [...parole(nome), ...parole(altro), prov.toLowerCase()] };
    zone.forEach((z) => perZona.set(z, [...(perZona.get(z) ?? []), c]));
    return c;
  });
  return { elenco, perZona, generici };
}

/** I comuni che corrispondono a quanto scritto; prima il nome esatto, poi chi inizia così. */
export function cercaComuni({ elenco }: Comuni, testo: string, max = 8): Comune[] {
  const cercate = parole(testo);
  if (cercate.join('').length < 2) return [];
  const inizio = cercate.join(' ');
  const voto = (c: Comune) => {
    const n = parole(c.nome).join(' ');
    return n === inizio ? 0 : n.startsWith(inizio) ? 1 : 2;
  };
  return elenco
    .filter((c) => cercate.every((q) => c.parole.some((p) => p.startsWith(q))))
    .map((c) => ({ c, v: voto(c) }))
    .sort((a, b) => a.v - b.v || a.c.nome.length - b.c.nome.length)
    .slice(0, max)
    .map((x) => x.c);
}

/** Il comune scritto per intero, se è uno solo (Castro esiste a Bergamo e a Lecce). */
export function comuneEsatto(comuni: Comuni, testo: string): Comune | null {
  const t = parole(testo).join(' ');
  const trovati = comuni.elenco.filter((c) => {
    const n = parole(c.nome).join(' ');
    return n === t || `${n} ${c.prov.toLowerCase()}` === t;
  });
  return trovati.length === 1 ? trovati[0] : null;
}

export const nomeComune = (c: Comune) => `${c.nome} (${c.prov})`;

/** I comuni di una zona, per esteso. */
export const comuniDi = (comuni: Comuni | null, cap: string) => (comuni?.perZona.get(cap) ?? []).map((c) => c.nome);

/** "Bologna · 40100", oppure "Marzabotto, Monzuno e altri 3 · 40043" se il CAP è di più comuni. */
export function nomeZona(comuni: Comuni | null, cap: string): string {
  const n = comuniDi(comuni, cap);
  if (n.length === 0) return cap;
  const nomi = n.length <= 3 ? n.join(', ') : `${n.slice(0, 2).join(', ')} e altri ${n.length - 2}`;
  return `${nomi} · ${cap}`;
}

/** Gli altri comuni che si prendono insieme a quelli scelti, perché hanno lo stesso CAP. */
export function ancheCompresi(comuni: Comuni, scelti: Comune[]): string[] {
  const zone = [...new Set(scelti.flatMap((c) => c.zone))];
  return [...new Set(zone.flatMap((z) => comuni.perZona.get(z) ?? []))].filter((c) => !scelti.includes(c)).map((c) => c.nome);
}
