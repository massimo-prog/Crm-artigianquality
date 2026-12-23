import { useState } from 'react';
import { sb } from './supabase';
import { testoErrore } from './errori';
import { maiuscola } from './formato';
import { Msg } from './Msg';
import type { Messaggio } from './tipi';

/** Amministratore: aggiunge e toglie le categorie delle opportunità. */
export function GestisciTipologie({ tipologie, onAggiunta, onTolta }: {
  tipologie: string[];
  onAggiunta: (nome: string) => void;
  onTolta: (nome: string) => void;
}) {
  const [nome, setNome] = useState('');
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);

  async function aggiungi() {
    setAttesa(true);
    const { data, error } = await sb().rpc('aggiungi_tipologia', { p_nome: nome });
    setAttesa(false);
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setNome('');
    setMsg({ t: `Categoria ${maiuscola(data as string)} aggiunta e scelta.` });
    onAggiunta(data as string);
  }

  async function togli(t: string) {
    if (!window.confirm(`Togliere la categoria ${maiuscola(t)}? Le opportunità che la usano già la conservano.`)) return;
    const { error } = await sb().rpc('togli_tipologia', { p_nome: t });
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setMsg({ t: `Categoria ${maiuscola(t)} tolta.` });
    onTolta(t);
  }

  return (
    <details style={{ marginBottom: 8 }}>
      <summary className="m">Aggiungi o togli categorie</summary>
      <div className="r">
        <input placeholder="Nuova categoria, es. Ristorante" maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} />
        <button type="button" className="b auto" style={{ marginBottom: 8 }} disabled={attesa || !nome.trim()} onClick={aggiungi}>Aggiungi</button>
      </div>
      <div className="chips" style={{ marginTop: 0 }}>
        {tipologie.filter((t) => t !== 'altro').map((t) => (
          <button type="button" className="chip" key={t} aria-label={`Togli ${t}`} onClick={() => togli(t)}>{maiuscola(t)} ✕</button>
        ))}
      </div>
      <Msg m={msg} />
    </details>
  );
}

/** Agente: se la categoria non c'è, la chiede all'amministratore. */
export function ChiediTipologia() {
  const [nome, setNome] = useState('');
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);

  async function chiedi() {
    setAttesa(true);
    const { error } = await sb().rpc('richiedi_categoria', { p_nome: nome });
    setAttesa(false);
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setNome('');
    setMsg({ t: 'Richiesta inviata all’amministratore. Intanto scegli Altro: potrai cambiarla con Modifica.' });
  }

  return (
    <details style={{ marginBottom: 8 }}>
      <summary className="m">Manca una categoria?</summary>
      <div className="r">
        <input placeholder="Categoria che manca, es. Ristorante" maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} />
        <button type="button" className="b auto" style={{ marginBottom: 8 }} disabled={attesa || !nome.trim()} onClick={chiedi}>Chiedi</button>
      </div>
      <Msg m={msg} />
    </details>
  );
}
