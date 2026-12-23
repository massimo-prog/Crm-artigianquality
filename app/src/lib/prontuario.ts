import type { SchedaProntuario } from './tipi';

const semplice = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Le schede che contengono tutte le parole cercate, senza badare ad accenti e maiuscole. Prima quelle col titolo giusto. */
export function cercaSchede(schede: SchedaProntuario[], testo: string): SchedaProntuario[] {
  const parole = semplice(testo).split(/[^a-z0-9]+/).filter(Boolean);
  const inTitolo = (s: SchedaProntuario) => parole.every((p) => semplice(s.titolo).includes(p));
  return schede
    .filter((s) => {
      const tutto = semplice([s.titolo, s.risposta, s.approfondimento, s.evita].filter(Boolean).join(' '));
      return parole.every((p) => tutto.includes(p));
    })
    .sort((a, b) => Number(inTitolo(b)) - Number(inTitolo(a)));
}

/** Legge le fonti, una per riga. Diventa un link solo un indirizzo https. */
export function leggiFonti(testo: string | null): { nome: string; url: string | null }[] {
  return (testo ?? '').split('\n').map((r) => r.trim()).filter(Boolean).map((r) => {
    const i = r.lastIndexOf('|');
    const url = i < 0 ? r : r.slice(i + 1).trim();
    if (!/^https:\/\/\S+$/.test(url)) return { nome: r, url: null };
    return { nome: (i < 0 ? '' : r.slice(0, i).trim()) || url, url };
  });
}
