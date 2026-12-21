import { useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import type { Messaggio } from '../lib/tipi';

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);

  async function entra(e: React.FormEvent) {
    e.preventDefault();
    setAttesa(true);
    setMsg(null);
    const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password });
    setAttesa(false);
    if (error) setMsg({ e: true, t: testoErrore(error) });
  }

  return (
    <form className="c" onSubmit={entra}>
      <b>Accedi</b>
      <p className="m" style={{ margin: '4px 0 10px' }}>Usa l’email e la password che ti ha dato l’amministratore.</p>
      <input type="email" autoComplete="username" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      <Msg m={msg} />
      <button className="b" disabled={attesa}>{attesa ? 'Accesso…' : 'Entra'}</button>
    </form>
  );
}
