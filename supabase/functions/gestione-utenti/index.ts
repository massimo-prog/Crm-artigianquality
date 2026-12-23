// Funzione server "gestione-utenti" (Supabase Edge Function).
// Crea gli account (agenti, amministratori, logistica) e reimposta le password.
// La chiave service_role resta solo qui sul server, mai nell'app.
// Solo un amministratore con verifica in due passaggi può usarla:
// il controllo lo fa il database (funzione is_admin) con il token di chi chiama.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const risposta = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const emailValida = (s: unknown): s is string => typeof s === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);
const passwordValida = (s: unknown): s is string => typeof s === 'string' && s.length >= 8 && s.length <= 72;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return risposta(405, { errore: 'Metodo non permesso.' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const authHeader = req.headers.get('Authorization') ?? '';

  // Client con i permessi di chi chiama: passa dalla Row Level Security.
  const utente = createClient(url, anon, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: admin, error: errAdmin } = await utente.rpc('is_admin');
  if (errAdmin || admin !== true) {
    return risposta(403, { errore: 'Operazione riservata all’amministratore con verifica in due passaggi.' });
  }

  // Client con chiave di servizio: solo per le operazioni sugli account.
  const servizio = createClient(url, service, { auth: { persistSession: false } });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return risposta(400, { errore: 'Richiesta non valida.' });
  }

  if (body.azione === 'crea') {
    const nome = typeof body.nome === 'string' ? body.nome.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const ruolo = body.ruolo === 'amministratore' || body.ruolo === 'logistica' ? body.ruolo : 'agente';
    const capo = typeof body.capo_agente_id === 'string' && body.capo_agente_id ? body.capo_agente_id : null;
    if (!nome || !emailValida(email) || !passwordValida(body.password)) {
      return risposta(400, { errore: 'Servono nome, email valida e password di almeno 8 caratteri.' });
    }

    const creato = await servizio.auth.admin.createUser({
      email,
      password: body.password,
      email_confirm: true,
      user_metadata: { nome },
    });
    if (creato.error || !creato.data.user) {
      const giaPresente = /already|registered|exists/i.test(creato.error?.message ?? '');
      return risposta(400, { errore: giaPresente ? `Esiste già un account con l’email ${email}.` : creato.error?.message });
    }
    const id = creato.data.user.id;

    // Il profilo si scrive con i permessi dell'amministratore: così audit_log registra chi l'ha creato.
    const { error } = await utente.from('profili').insert({ id, nome, email, ruolo, capo_agente_id: capo });
    if (error) {
      await servizio.auth.admin.deleteUser(id);
      return risposta(400, { errore: error.message });
    }
    return risposta(200, { id });
  }

  if (body.azione === 'reimposta_password') {
    if (typeof body.utente_id !== 'string' || !passwordValida(body.password)) {
      return risposta(400, { errore: 'Servono l’utente e una password di almeno 8 caratteri.' });
    }
    const { error } = await servizio.auth.admin.updateUserById(body.utente_id, { password: body.password });
    if (error) return risposta(400, { errore: error.message });
    return risposta(200, { ok: true });
  }

  return risposta(400, { errore: 'Azione sconosciuta.' });
});
