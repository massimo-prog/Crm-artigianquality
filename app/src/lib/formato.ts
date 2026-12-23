export const data = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' }) : '—';
export const dataOra = (s: string | null) =>
  s ? new Date(s).toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' }) : '—';
export const perc = (n: number) => `${Number(n).toLocaleString('it-IT')}%`;
export const oggi = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
export const maiuscola = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Adesso, nel formato dei campi "data e ora" del browser (ora del dispositivo). */
export const adessoLocale = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
/** "Via Roma 1, 40033 Casalecchio (BO)" con le sole parti presenti. */
export const luogo = (x: { indirizzo?: string | null; cap?: string | null; comune?: string | null; provincia?: string | null }) =>
  [x.indirizzo, [x.cap, x.comune, x.provincia && `(${x.provincia})`].filter(Boolean).join(' ')].filter(Boolean).join(', ');
export const euro2 = (n: number) => Number(n).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
export const kg = (n: number) => `${Number(n).toLocaleString('it-IT', { maximumFractionDigits: 3 })} kg`;
/** "Mortadella Classica 13 kg" */
export const nomeProdotto = (p: { nome: string; peso_kg: number }) => `${p.nome} ${kg(p.peso_kg)}`;
export const kgAlMese = (n: number) => `${Number(n).toLocaleString('it-IT')} kg al mese`;
/** "1 cliente", "3 clienti" */
export const quanti = (n: number, uno: string, tanti: string) => `${n} ${n === 1 ? uno : tanti}`;
/** "1 giorno", "22 giorni" */
export const giorni = (n: number) => {
  const g = Math.round(Number(n));
  return g === 1 ? '1 giorno' : `${g.toLocaleString('it-IT')} giorni`;
};
/** Il giorno di n giorni fa (AAAA-MM-GG), in Italia. */
export const giorniFa = (n: number, da = oggi()) => {
  const d = new Date(`${da}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
/** Il primo giorno di n mesi dopo (AAAA-MM-01). */
export const mesePiu = (mese: string, n: number) => {
  const d = new Date(`${mese.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
/** "Dicembre 2026" */
export const nomeMese = (mese: string) =>
  maiuscola(new Date(`${mese.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' }));
/** Una data senza ora (AAAA-MM-GG) come "23/12/2026". */
export const giorno = (s: string | null) => (s ? s.slice(0, 10).split('-').reverse().join('/') : '—');
/** Giorni da "da" ad "a" (AAAA-MM-GG); negativi se "a" viene prima. */
export const giorniTra = (da: string, a: string) =>
  Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${da}T12:00:00Z`)) / 86_400_000);
/** "oggi", "domani", "domenica 10/01/2027"; per il passato solo la data. */
export const giornoVicino = (g: string, da = oggi()) => {
  const n = giorniTra(da, g);
  if (n === 0) return 'oggi';
  if (n === 1) return 'domani';
  if (n < 0) return giorno(g);
  return `${new Date(`${g}T12:00:00Z`).toLocaleDateString('it-IT', { weekday: 'long', timeZone: 'UTC' })} ${giorno(g)}`;
};
