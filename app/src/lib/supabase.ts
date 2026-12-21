import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Indirizzo e chiave pubblica (publishable) del progetto Supabase.
// La chiave publishable è pubblica per natura: i dati sono protetti dalla Row Level Security.
// Le variabili VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY, se impostate, hanno la precedenza.
const PROGETTO_URL = 'https://itrjazmpttnrmwxepdwi.supabase.co';
const PROGETTO_CHIAVE = 'sb_publishable_o2LsuPcc1ZqruJLeGBi1vw_yjBmWODs';

const env = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const url = env(import.meta.env.VITE_SUPABASE_URL) ?? PROGETTO_URL;
const key = env(import.meta.env.VITE_SUPABASE_ANON_KEY) ?? PROGETTO_CHIAVE;

/** Client Supabase. */
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

export function sb(): SupabaseClient {
  if (!supabase) throw new Error('App non configurata: mancano indirizzo e chiave di Supabase.');
  return supabase;
}
