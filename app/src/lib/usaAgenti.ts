import { useEffect, useState } from 'react';
import { sb } from './supabase';
import { vende, type Profilo } from './tipi';

/** Gli agenti a cui l'amministratore può assegnare qualcosa. */
export function usaAgenti(admin: boolean): Profilo[] {
  const [agenti, setAgenti] = useState<Profilo[]>([]);
  useEffect(() => {
    if (!admin) return;
    sb().from('profili').select('*').order('nome').then(({ data }) => setAgenti(((data ?? []) as Profilo[]).filter((p) => vende(p) && p.attivo)));
  }, [admin]);
  return agenti;
}
