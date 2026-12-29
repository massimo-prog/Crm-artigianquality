import { useEffect, useState } from 'react';
import { sb } from './supabase';
import { TIPOLOGIE } from './tipi';

const CAMBIATE = 'tipologie-cambiate';
/** Da chiamare dopo aver aggiunto o tolto una categoria: aggiorna tutti gli elenchi aperti. */
export const tipologieCambiate = () => window.dispatchEvent(new Event(CAMBIATE));

/** Le categorie delle opportunità in ordine alfabetico, con "altro" in fondo. "ancheTolte" aggiunge quelle tolte ma ancora in uso. */
export function usaTipologie(ancheTolte = false): string[] {
  const [tipologie, setTipologie] = useState<string[]>(TIPOLOGIE);
  useEffect(() => {
    const carica = async () => {
      const q = sb().from('tipologie').select('nome');
      const { data } = await (ancheTolte ? q : q.eq('attiva', true));
      if (!data) return; // senza connessione restano quelle che c'erano
      const nomi = (data as { nome: string }[]).map((t) => t.nome);
      setTipologie(nomi.sort((a, b) => Number(a === 'altro') - Number(b === 'altro') || a.localeCompare(b, 'it')));
    };
    // Tornando all'app compaiono le categorie aggiunte nel frattempo.
    const torna = () => document.visibilityState === 'visible' && carica();
    carica();
    window.addEventListener(CAMBIATE, carica);
    document.addEventListener('visibilitychange', torna);
    return () => {
      window.removeEventListener(CAMBIATE, carica);
      document.removeEventListener('visibilitychange', torna);
    };
  }, [ancheTolte]);
  return tipologie;
}
