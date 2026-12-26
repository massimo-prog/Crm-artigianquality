import { useEffect, useState } from 'react';
import { sb } from './supabase';
import { testoErrore } from './errori';
import type { Messaggio } from './tipi';

/** I CAP assegnati a un agente; null finché non sono caricati. */
export function usaMieZone(id: string, attivo: boolean): { mie: string[] | null; errore: Messaggio | null } {
  const [mie, setMie] = useState<string[] | null>(null);
  const [errore, setErrore] = useState<Messaggio | null>(null);
  useEffect(() => {
    if (!attivo) return;
    sb().from('zone_cap').select('cap').eq('agente_id', id).order('cap').then(({ data, error }) => {
      if (error) return setErrore({ e: true, t: testoErrore(error) });
      setMie((data as { cap: string }[]).map((z) => z.cap));
    });
  }, [id, attivo]);
  return { mie, errore };
}
