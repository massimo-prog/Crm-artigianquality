import { useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { applicaTema, temaSalvato, type Tema } from '../lib/tema';
import { nomeRuolo, type Config, type Messaggio, type Profilo } from '../lib/tipi';

/** Profilo dell'utente e, per l'amministratore, impostazioni generali. */
export function Account({ profilo, onEsci, onConfig }: { profilo: Profilo; onEsci: () => void; onConfig: () => void }) {
  const [tema, setTema] = useState<Tema>(temaSalvato);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState<Messaggio | null>(null);

  async function cambiaPassword() {
    if (pw.length < 8) return setMsg({ e: true, t: 'La password deve avere almeno 8 caratteri.' });
    if (pw !== pw2) return setMsg({ e: true, t: 'Le due password non coincidono.' });
    const { error } = await sb().auth.updateUser({ password: pw });
    setMsg(error ? { e: true, t: testoErrore(error) } : { t: 'Password aggiornata.' });
    if (!error) {
      setPw('');
      setPw2('');
    }
  }

  return (
    <>
      {profilo.ruolo === 'amministratore' && <Impostazioni onSalvato={onConfig} />}
      <div className="c">
        <div className="row"><b>{profilo.nome}</b><span className="chip">{nomeRuolo(profilo)}</span></div>
        <div className="m">{profilo.email}</div>
      </div>
      <div className="c">
        <b>Cambia password</b>
        <input type="password" autoComplete="new-password" placeholder="Nuova password" value={pw} onChange={(e) => setPw(e.target.value)} style={{ marginTop: 8 }} />
        <input type="password" autoComplete="new-password" placeholder="Ripeti la nuova password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        <Msg m={msg} />
        <button className="b" onClick={cambiaPassword}>Salva password</button>
      </div>
      <div className="c">
        <label className="m">Aspetto</label>
        <select value={tema} onChange={(e) => { const t = e.target.value as Tema; setTema(t); applicaTema(t); }}>
          <option value="auto">Automatico (come il telefono)</option>
          <option value="light">Chiaro</option>
          <option value="dark">Scuro</option>
        </select>
        <button className="b sec" onClick={onEsci}>Esci</button>
      </div>
    </>
  );
}

function Impostazioni({ onSalvato }: { onSalvato: () => void }) {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [email, setEmail] = useState('');
  const [mittente, setMittente] = useState('');
  const [tetto, setTetto] = useState('');
  const [msg, setMsg] = useState<Messaggio | null>(null);

  useEffect(() => {
    sb().from('config').select('*').maybeSingle<Config>().then(({ data, error }) => {
      if (error) return setMsg({ e: true, t: testoErrore(error) });
      setCfg(data);
      setEmail(data?.email_ufficio_ordini ?? '');
      setMittente(data?.email_mittente ?? '');
      setTetto(String(data?.tetto_sconto ?? 15).replace('.', ','));
    });
  }, []);

  async function salva() {
    const t = parseFloat(tetto.replace(',', '.'));
    if (!(t >= 0 && t <= 100)) return setMsg({ e: true, t: 'Il tetto di sconto deve essere tra 0 e 100.' });
    const { error } = await sb()
      .from('config')
      .update({ email_ufficio_ordini: email.trim() || null, email_mittente: mittente.trim() || null, tetto_sconto: t })
      .eq('id', true);
    setMsg(error ? { e: true, t: testoErrore(error) } : { t: 'Impostazioni salvate.' });
    if (!error) onSalvato();
  }

  if (!cfg) return <Msg m={msg} />;
  return (
    <div className="c">
      <b>Impostazioni generali</b>
      <label className="m" style={{ marginTop: 8 }}>Email ufficio ordini</label>
      <input type="email" placeholder="ordini@azienda.it" value={email} onChange={(e) => setEmail(e.target.value)} />
      <label className="m">Email da cui partono gli ordini (il mittente verificato in Brevo)</label>
      <input type="email" placeholder="commerciale@azienda.it" value={mittente} onChange={(e) => setMittente(e.target.value)} />
      <label className="m">Tetto di sconto senza approvazione (%)</label>
      <input inputMode="decimal" value={tetto} onChange={(e) => setTetto(e.target.value)} />
      <Msg m={msg} />
      <button className="b" onClick={salva}>Salva impostazioni</button>
    </div>
  );
}
