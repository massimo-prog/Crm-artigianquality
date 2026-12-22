import { useEffect, useState } from 'react';
import { sb } from './supabase';
import { leggiComuni, type Comuni } from './comuni';

let caricati: Promise<Comuni> | null = null;

async function carica(): Promise<Comuni> {
  // L'elenco (circa 200 KB) si scarica solo nelle schede che lo usano.
  const [testo, g] = await Promise.all([import('../dati/comuni.txt?raw'), sb().from('cap_generici').select('cap')]);
  if (g.error) throw g.error;
  return leggiComuni(testo.default, (g.data as { cap: string }[]).map((r) => r.cap));
}

/** I comuni italiani con i loro CAP; null finché non sono caricati. */
export function usaComuni(): { comuni: Comuni | null; errore: boolean } {
  const [comuni, setComuni] = useState<Comuni | null>(null);
  const [errore, setErrore] = useState(false);
  useEffect(() => {
    caricati ??= carica();
    caricati.then(setComuni, () => {
      caricati = null; // si riprova alla prossima apertura
      setErrore(true);
    });
  }, []);
  return { comuni, errore };
}
