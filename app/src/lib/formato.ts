export const data = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' }) : '—';
export const dataOra = (s: string | null) =>
  s ? new Date(s).toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' }) : '—';
export const perc = (n: number) => `${Number(n).toLocaleString('it-IT')}%`;
export const oggi = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
export const euro = (n: number) =>
  Number(n).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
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
