import type { Comune } from './comuni';

// Dove il nome della categoria nel CRM non è la parola giusta da cercare.
const PAROLE: Record<string, string> = { bottega: 'negozio di alimentari', altro: '' };

/** Cosa cercare: le parole scritte a mano, altrimenti la categoria. Vuoto se non basta. */
export const paroleGoogle = (categoria: string, scritte: string) => scritte.trim() || (PAROLE[categoria] ?? categoria);

/** Apre la ricerca in Google Maps (app o sito). Senza comune Google cerca vicino a chi la apre. */
export const linkGoogle = (parole: string, comune: Comune | null) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([parole, comune && `${comune.nome} ${comune.prov}`].filter(Boolean).join(' '))}`;
