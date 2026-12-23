import { useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { FotoProdotto } from '../lib/Linea';
import { Msg } from '../lib/Msg';
import { euro2, kg } from '../lib/formato';
import { numero } from '../lib/ordini';
import type { Messaggio, Prodotto } from '../lib/tipi';

const scritto = (n: number, dec = 0) => Number(n).toLocaleString('it-IT', { minimumFractionDigits: dec, maximumFractionDigits: 3, useGrouping: false });

/** Il listino: gli agenti lo consultano, l'amministratore lo modifica. */
export function Listino({ prodotti, admin, onCambiato }: { prodotti: Prodotto[]; admin: boolean; onCambiato: () => void }) {
  const [aperto, setAperto] = useState<number | 'nuovo' | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const visibili = prodotti.filter((p) => admin || p.attivo);
  const nomi = [...new Set(visibili.map((p) => p.nome))];

  async function salva(id: number | null, d: Bozza): Promise<void> {
    const { error } = await sb().rpc('salva_prodotto', {
      p_id: id, p_nome: d.nome, p_peso: numero(d.peso) || null, p_prezzo: numero(d.prezzo) || null, p_attivo: d.attivo,
    });
    setMsg(error ? { e: true, t: testoErrore(error) } : { t: 'Listino aggiornato: vale per i nuovi ordini.' });
    if (error) return;
    setAperto(null);
    onCambiato();
  }

  return (
    <>
      <p className="m">Prezzi al kg, IVA esclusa.{admin && ' Tocca un formato per modificarlo: gli ordini già creati non cambiano.'}</p>
      <Msg m={msg} />
      {nomi.map((n) => (
        <div className="c" key={n}>
          <b className="prodotto"><FotoProdotto nome={n} />{n}</b>
          {visibili.filter((p) => p.nome === n).map((p) => (
            <div className="passo" key={p.id}>
              {admin ? (
                <button className="apri" aria-expanded={aperto === p.id} onClick={() => setAperto(aperto === p.id ? null : p.id)}>
                  <Formato p={p} />
                </button>
              ) : <Formato p={p} />}
              {aperto === p.id && (
                <Modulo inizio={{ nome: p.nome, peso: scritto(p.peso_kg), prezzo: scritto(p.prezzo_kg, 2), attivo: p.attivo }} onSalva={(d) => salva(p.id, d)} />
              )}
            </div>
          ))}
        </div>
      ))}
      {admin && (
        <div className="c">
          <button className="apri" aria-expanded={aperto === 'nuovo'} onClick={() => setAperto(aperto === 'nuovo' ? null : 'nuovo')}><b>Aggiungi un prodotto</b></button>
          {aperto === 'nuovo' && <Modulo inizio={{ nome: '', peso: '', prezzo: '', attivo: true }} onSalva={(d) => salva(null, d)} />}
        </div>
      )}
    </>
  );
}

function Formato({ p }: { p: Prodotto }) {
  return (
    <span className="row">
      <span>{kg(p.peso_kg)} {!p.attivo && <span className="chip off">non in vendita</span>}</span>
      <b>{euro2(p.prezzo_kg)}/kg</b>
    </span>
  );
}

interface Bozza { nome: string; peso: string; prezzo: string; attivo: boolean }

function Modulo({ inizio, onSalva }: { inizio: Bozza; onSalva: (d: Bozza) => Promise<void> }) {
  const [d, setD] = useState(inizio);
  const [attesa, setAttesa] = useState(false);
  return (
    <div style={{ marginTop: 8 }}>
      <label className="m">Nome<input value={d.nome} onChange={(e) => setD({ ...d, nome: e.target.value })} /></label>
      <div className="r">
        <label className="m">Peso di un pezzo (kg)<input inputMode="decimal" value={d.peso} onChange={(e) => setD({ ...d, peso: e.target.value })} /></label>
        <label className="m">Prezzo al kg (€)<input inputMode="decimal" value={d.prezzo} onChange={(e) => setD({ ...d, prezzo: e.target.value })} /></label>
      </div>
      <label className="m">
        <input type="checkbox" style={{ width: 'auto', marginRight: 8 }} checked={d.attivo} onChange={(e) => setD({ ...d, attivo: e.target.checked })} />
        In vendita
      </label>
      <button className="b" disabled={attesa || !d.nome.trim()} onClick={async () => { setAttesa(true); await onSalva(d); setAttesa(false); }}>Salva</button>
    </div>
  );
}
