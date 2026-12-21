export const data = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' }) : '—';
export const dataOra = (s: string | null) =>
  s ? new Date(s).toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' }) : '—';
export const perc = (n: number) => `${Number(n).toLocaleString('it-IT')}%`;
export const oggi = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
