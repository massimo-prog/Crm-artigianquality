/** Traduce un errore di Supabase in un messaggio comprensibile. */
export function testoErrore(err: unknown): string {
  const e = err as { message?: string; code?: string } | null;
  const msg = e?.message ?? String(err);
  if (e?.code === '42501' && /permission denied|row-level security/i.test(msg)) {
    return 'Operazione non permessa per il tuo ruolo.';
  }
  if (/Invalid login credentials/i.test(msg)) return 'Email o password non corretti.';
  if (/Email not confirmed/i.test(msg)) return 'Email non ancora confermata.';
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Connessione assente: riprova tra poco.';
  if (/Password should be at least/i.test(msg)) return 'La password deve avere almeno 8 caratteri.';
  if (/Invalid TOTP code|invalid.*code/i.test(msg)) return 'Codice non valido o scaduto: riprova.';
  return msg;
}
