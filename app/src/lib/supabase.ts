import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Client Supabase. È null se l'app non è ancora configurata (manca .env). */
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

export function sb(): SupabaseClient {
  if (!supabase) throw new Error('App non configurata: mancano VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.');
  return supabase;
}
