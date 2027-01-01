// Parti in comune tra le funzioni di Vercel. Il trattino basso nel nome evita che diventi una funzione.

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() || 'https://itrjazmpttnrmwxepdwi.supabase.co';
const SUPABASE_CHIAVE = process.env.VITE_SUPABASE_ANON_KEY?.trim() || 'sb_publishable_o2LsuPcc1ZqruJLeGBi1vw_yjBmWODs';

export const risposta = (status, corpo) => Response.json(corpo, { status, headers: { 'cache-control': 'no-store' } });

/** Un indirizzo web normale: niente porte insolite né nome utente. */
export function indirizzo(s, protocolli = ['https:']) {
  try {
    const u = new URL(s);
    return protocolli.includes(u.protocol) && !u.port && !u.username && !u.password ? u : null;
  } catch {
    return null;
  }
}

/** Null se chi chiede è entrato nel CRM, altrimenti la risposta da dare. */
export async function senzaAccesso(richiesta) {
  const accesso = richiesta.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(accesso)) return risposta(401, { errore: 'Accesso richiesto.' });
  try {
    const utente = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { authorization: accesso, apikey: SUPABASE_CHIAVE }, signal: AbortSignal.timeout(5000),
    });
    return utente.ok ? null : risposta(401, { errore: 'Accesso scaduto: esci e rientra.' });
  } catch {
    return risposta(502, { errore: 'Controllo dell’accesso non riuscito: riprova tra poco.' });
  }
}

export const google = (u) => /^(?:(?:www|maps|consent)\.)?google\.(?:com|it)$/.test(u.hostname);
