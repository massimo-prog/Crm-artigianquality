import { FunctionsHttpError } from '@supabase/supabase-js';
import { sb } from './supabase';

async function chiama<T>(nome: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb().functions.invoke(nome, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const j = await error.context.json().catch(() => null);
      throw new Error(j?.errore ?? (error.context.status === 404 ? `La funzione ${nome} non è ancora stata pubblicata su Supabase.` : 'Errore della funzione server.'));
    }
    throw new Error('Funzione server non raggiungibile: controlla la connessione, o che sia stata pubblicata su Supabase.');
  }
  return data as T;
}

/** Chiama la funzione server "gestione-utenti" (crea account, reimposta password). */
export const gestioneUtenti = <T = unknown>(body: Record<string, unknown>) => chiama<T>('gestione-utenti', body);

/** Manda l'ordine per email all'ufficio ordini: diventa "inviato" solo se l'email parte. */
export const inviaOrdine = (ordine: number) => chiama<{ destinatario: string; copia: string | null }>('invia-ordine', { ordine });

/** Password provvisoria leggibile, da comunicare all'agente. */
export function passwordProvvisoria(): string {
  const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const v = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(v, (x) => a[x % a.length]).join('');
}
