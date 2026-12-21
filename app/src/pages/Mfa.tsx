import { useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import type { Messaggio } from '../lib/tipi';

/**
 * Verifica in due passaggi, obbligatoria per l'amministratore.
 * Al primo accesso mostra il QR da inquadrare con un'app di autenticazione
 * (Google Authenticator, Microsoft Authenticator, Password di iPhone…);
 * agli accessi successivi chiede solo il codice a 6 cifre.
 */
export function Mfa({ onFatto, onEsci }: { onFatto: () => void; onEsci: () => void }) {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [segreto, setSegreto] = useState<string | null>(null);
  const [codice, setCodice] = useState('');
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);

  useEffect(() => {
    (async () => {
      const mfa = sb().auth.mfa;
      const { data, error } = await mfa.listFactors();
      if (error) return setMsg({ e: true, t: testoErrore(error) });
      const verificato = data.totp.find((f) => f.status === 'verified');
      if (verificato) return setFactorId(verificato.id);
      // Elimina eventuali registrazioni lasciate a metà e ne crea una nuova.
      for (const f of data.all.filter((f) => f.status !== 'verified')) await mfa.unenroll({ factorId: f.id });
      const en = await mfa.enroll({ factorType: 'totp', friendlyName: 'CRM Artigianquality' });
      if (en.error) return setMsg({ e: true, t: testoErrore(en.error) });
      setFactorId(en.data.id);
      setQr(en.data.totp.qr_code);
      setSegreto(en.data.totp.secret);
    })();
  }, []);

  async function verifica(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setAttesa(true);
    const { error } = await sb().auth.mfa.challengeAndVerify({ factorId, code: codice.trim() });
    setAttesa(false);
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    onFatto();
  }

  return (
    <form className="c" onSubmit={verifica}>
      <b>Verifica in due passaggi</b>
      {qr ? (
        <>
          <p className="m">
            Come amministratore devi proteggere l’accesso con un secondo passaggio. Inquadra il codice con un’app di
            autenticazione (ad esempio Google Authenticator o le Password di iPhone), poi scrivi il codice a 6 cifre.
          </p>
          <img className="qr" src={qr} alt="Codice QR per l'app di autenticazione" />
          {segreto && <p className="m">Se non puoi inquadrarlo, inserisci a mano questa chiave: <code>{segreto}</code></p>}
        </>
      ) : (
        <p className="m">Scrivi il codice a 6 cifre che vedi nella tua app di autenticazione.</p>
      )}
      <input
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="Codice a 6 cifre"
        value={codice}
        onChange={(e) => setCodice(e.target.value.replace(/\D/g, ''))}
      />
      <Msg m={msg} />
      <button className="b" disabled={attesa || codice.length !== 6 || !factorId}>Verifica</button>
      <button type="button" className="b sec" style={{ marginTop: 8 }} onClick={onEsci}>Esci</button>
    </form>
  );
}
