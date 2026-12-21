import { FunctionsHttpError } from '@supabase/supabase-js';
import { sb } from './supabase';

/** Chiama la funzione server "gestione-utenti" (crea account, reimposta password). */
export async function gestioneUtenti<T = unknown>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb().functions.invoke('gestione-utenti', { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const j = await error.context.json().catch(() => null);
      throw new Error(j?.errore ?? 'Errore della funzione server.');
    }
    throw new Error('Funzione server non raggiungibile: è stata pubblicata su Supabase?');
  }
  return data as T;
}

/** Password provvisoria leggibile, da comunicare all'agente. */
export function passwordProvvisoria(): string {
  const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const v = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(v, (x) => a[x % a.length]).join('');
}
