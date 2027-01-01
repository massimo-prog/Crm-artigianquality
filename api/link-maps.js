// Funzione di Vercel: dice dove porta un link breve di Google Maps (maps.app.goo.gl).
// Il browser non può leggerlo da solo. Si guarda solo l'indirizzo a cui il link rimanda, che contiene
// nome e indirizzo del posto condiviso: la pagina di Google Maps non si apre e non si legge.

import { google, indirizzo, risposta, senzaAccesso } from './_comune.js';

/** Gli unici indirizzi che la funzione apre: non deve diventare un modo per raggiungere altri siti. */
const breve = (u) => u.hostname === 'maps.app.goo.gl' || (u.hostname === 'goo.gl' && u.pathname.startsWith('/maps/'));

export async function POST(richiesta) {
  if (!richiesta.headers.has('authorization')) return risposta(401, { errore: 'Accesso richiesto.' });
  const { link } = await richiesta.json().catch(() => ({}));
  let u = typeof link === 'string' && link.length < 500 ? indirizzo(link) : null;
  if (!u || !breve(u)) return risposta(400, { errore: 'Non è un link di Google Maps.' });

  const negato = await senzaAccesso(richiesta);
  if (negato) return negato;

  try {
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
