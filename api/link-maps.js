// Funzione di Vercel: dice dove porta un link breve di Google Maps (maps.app.goo.gl).
// Il browser non può leggerlo da solo. Si guarda solo l'indirizzo a cui il link rimanda, che contiene
// nome e indirizzo del posto condiviso: la pagina di Google Maps non si apre e non si legge.

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() || 'https://itrjazmpttnrmwxepdwi.supabase.co';
const SUPABASE_CHIAVE = process.env.VITE_SUPABASE_ANON_KEY?.trim() || 'sb_publishable_o2LsuPcc1ZqruJLeGBi1vw_yjBmWODs';

const risposta = (status, corpo) => Response.json(corpo, { status, headers: { 'cache-control': 'no-store' } });
const indirizzo = (s) => {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && !u.port && !u.username ? u : null;
  } catch {
    return null;
  }
};
/** Gli unici indirizzi che la funzione apre: non deve diventare un modo per raggiungere altri siti. */
const breve = (u) => u.hostname === 'maps.app.goo.gl' || (u.hostname === 'goo.gl' && u.pathname.startsWith('/maps/'));
const google = (u) => /^(?:(?:www|maps|consent)\.)?google\.(?:com|it)$/.test(u.hostname);

export async function POST(richiesta) {
  const accesso = richiesta.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(accesso)) return risposta(401, { errore: 'Accesso richiesto.' });
  const { link } = await richiesta.json().catch(() => ({}));
  let u = typeof link === 'string' && link.length < 500 ? indirizzo(link) : null;
  if (!u || !breve(u)) return risposta(400, { errore: 'Non è un link di Google Maps.' });

  try {
    const utente = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { authorization: accesso, apikey: SUPABASE_CHIAVE }, signal: AbortSignal.timeout(5000),
    });
    if (!utente.ok) return risposta(401, { errore: 'Accesso scaduto: esci e rientra.' });

    for (let i = 0; i < 3 && breve(u); i++) {
      const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
      const dove = r.headers.get('location');
      const poi = dove && indirizzo(new URL(dove, u).href.replace(/^http:/, 'https:'));
      if (!poi || !(breve(poi) || google(poi))) break;
      u = poi;
    }
  } catch {
    return risposta(502, { errore: 'Google non risponde: riprova tra poco.' });
  }
  if (breve(u)) return risposta(404, { errore: 'Il link non porta a un posto di Google Maps.' });
  return risposta(200, { url: u.href });
}
