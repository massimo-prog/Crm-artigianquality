import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { data, euro2, giorno, kg } from '../lib/formato';
import { usaAgenti } from '../lib/usaAgenti';
import { NOMI_STATO_ORDINE, vende, type Config, type Messaggio, type Ordine, type Prodotto, type Profilo } from '../lib/tipi';
import { MioFatturato } from './Fatturato';
import { Listino } from './Listino';
import { SchedaOrdine } from './SchedaOrdine';

const PAGINA = 50;
type Vista = 'bozza' | 'inviato' | 'conclusi' | 'listino';
const VISTE: [Vista, string][] = [['bozza', 'Da inviare'], ['inviato', 'Inviati'], ['conclusi', 'Spediti'], ['listino', 'Listino']];
const VISTE_LOGISTICA: [Vista, string][] = [['inviato', 'Da spedire'], ['conclusi', 'Spediti']];
const VUOTI: Record<Vista, string> = {
  bozza: 'Nessun ordine da inviare. Un ordine nasce da un’opportunità vinta o dal pulsante “Nuovo ordine” nella scheda del cliente.',
  inviato: 'Nessun ordine inviato in attesa di spedizione.',
  conclusi: 'Nessun ordine spedito.',
  listino: '',
};

export function Ordini({ profilo, config, aperto, onApri }: {
  profilo: Profilo;
  config: Config | null;
  aperto: number | null;
  onApri: (id: number | null) => void;
}) {
  const admin = profilo.ruolo === 'amministratore';
  const logistica = profilo.ruolo === 'logistica';
  const agenti = usaAgenti(admin);
  const [vista, setVista] = useState<Vista>(logistica ? 'inviato' : 'bozza');
  const [agente, setAgente] = useState('');
  const [cerca, setCerca] = useState('');
  const [righe, setRighe] = useState<Ordine[]>([]);
  const [totale, setTotale] = useState<number | null>(null);
  const [prodotti, setProdotti] = useState<Prodotto[]>([]);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const giro = useRef(0);

  const caricaListino = useCallback(async () => {
    const { data: r, error } = await sb().from('prodotti').select('*').order('id');
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setProdotti(r as Prodotto[]);
  }, []);
  useEffect(() => {
    caricaListino();
  }, [caricaListino]);

  const carica = useCallback(async (da = 0) => {
    if (vista === 'listino') return;
    const mio = ++giro.current;
    let q = sb().from('ordini_elenco').select('*', { count: 'exact' });
    q = vista === 'conclusi' ? q.in('stato', ['spedito', 'fatturato']) : q.eq('stato', vista);
    if (admin && agente) q = q.eq('agente_id', agente);
    const t = cerca.replace(/[^\p{L}\p{N}' ]/gu, ' ').trim();
    if (t) q = /^\d{1,9}$/.test(t) ? q.or(`id.eq.${t},ragione_sociale.ilike.*${t}*`) : q.ilike('ragione_sociale', `%${t}%`);
    const { data: r, error, count } = await q
      .order(vista === 'bozza' ? 'creato_il' : 'inviato_il', { ascending: false }).order('id', { ascending: false }).range(da, da + PAGINA - 1);
    if (mio !== giro.current) return; // nel frattempo è partita un'altra ricerca
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setRighe((prima) => (da ? [...prima, ...(r as Ordine[])] : (r as Ordine[])));
    setTotale(count ?? 0);
  }, [vista, agente, cerca, admin]);

  // "aperto": tornando dalla scheda di un ordine l'elenco si aggiorna.
  useEffect(() => {
    if (aperto !== null) return;
    const attesa = setTimeout(() => carica(), cerca ? 300 : 0);
    return () => clearTimeout(attesa);
  }, [carica, cerca, aperto]);

  if (aperto !== null) {
    return (
      <SchedaOrdine
        key={aperto}
        id={aperto}
        admin={admin}
        logistica={logistica}
        mioId={profilo.id}
        config={config}
        prodotti={prodotti}
        onIndietro={(m) => { setMsg(m ?? null); onApri(null); }}
      />
    );
  }

  function vai(v: Vista) {
    setMsg(null);
    setTotale(null);
    setRighe([]);
    setVista(v);
  }

  return (
    <>
      {!admin && vende(profilo) && <MioFatturato mioId={profilo.id} />}
      <div className="seg" role="group" aria-label="Quali ordini">
        {(logistica ? VISTE_LOGISTICA : VISTE).map(([k, n]) => (
          <button key={k} className={vista === k ? 'on' : ''} aria-pressed={vista === k} onClick={() => vai(k)}>{n}</button>
        ))}
      </div>
      <Msg m={msg} />
      {vista === 'listino' ? <Listino prodotti={prodotti} admin={admin} onCambiato={caricaListino} /> : (
        <>
          {admin && (
            <select aria-label="Agente" value={agente} onChange={(e) => setAgente(e.target.value)}>
              <option value="">Tutti gli agenti</option>
              {agenti.map((a) => <option key={a.id} value={a.id}>{a.id === profilo.id ? `${a.nome} (io)` : a.nome}</option>)}
            </select>
          )}
          <input type="search" placeholder="Cerca per cliente o numero d’ordine" value={cerca} onChange={(e) => setCerca(e.target.value)} />
          <p className="m">
            {totale === null ? 'Caricamento…' : totale === 0 ? (cerca.trim() ? 'Nessun risultato.' : VUOTI[vista]) : totale === 1 ? '1 ordine' : `${totale} ordini`}
          </p>
          {righe.map((o) => (
            <div className="c" key={o.id}>
              <button className="apri" onClick={() => { setMsg(null); onApri(o.id); }}>
                <span className="row">
                  <b>{o.ragione_sociale}</b>
                  <span className="chip">{o.stato === 'bozza' && o.n_invii > 0 ? 'Riaperto' : NOMI_STATO_ORDINE[o.stato]}</span>
                </span>
                <span className="m">
                  N. {o.id} · {o.inviato_il && o.stato !== 'bozza' ? `inviato il ${data(o.inviato_il)}` : `creato il ${data(o.creato_il)}`}
                  {(admin || logistica) && o.agente_nome ? ` · ${o.agente_nome}` : ''}
                </span>
                {o.n_righe === 0
                  ? <span className="tag">Da compilare</span>
                  : o.fattura_imponibile !== null
                    ? <span className="row"><span className="m">Fattura del {giorno(o.fattura_data)}, senza IVA</span><b>{euro2(o.fattura_imponibile)}</b></span>
                    : <span className="row"><span className="m">{kg(o.kg)} stimati</span><b>{euro2(o.totale)}</b></span>}
                {o.stato === 'spedito' && <span className="tag">Manca il valore della fattura</span>}
                {o.modifica_chiesta && <span className="tag">L’agente ha chiesto una modifica</span>}
                {o.stato === 'bozza' && o.sconti_da_approvare > 0 && <span className="tag">Sconto da approvare</span>}
              </button>
            </div>
          ))}
          {totale !== null && righe.length < totale && (
            <button className="b sec" onClick={() => carica(righe.length)}>Mostra altri ({totale - righe.length})</button>
          )}
        </>
      )}
    </>
  );
}
