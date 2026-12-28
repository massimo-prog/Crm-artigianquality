import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { EsitoCampione, ProdottiCampione, quantita } from '../lib/Campioni';
import { Fascetta } from '../lib/Linea';
import { giorno, kg, quanti } from '../lib/formato';
import { nomeBreve } from '../lib/linee';
import { inizio, SceltaPeriodo, type Periodo } from '../lib/SceltaPeriodo';
import type { Campione, Messaggio, Profilo, RiepilogoCampioni } from '../lib/tipi';
import { SchedaCliente } from './SchedaCliente';
import { SchedaOpportunita } from './SchedaOpportunita';
import { SceltaAgente } from './Vendite';

const PAGINA = 50;

/** A chi sono stati dati i campioni e quanti sono diventati ordini. */
export function Campioni({ profilo, agenti, onOrdine }: { profilo: Profilo; agenti: Profilo[]; onOrdine: (id: number) => void }) {
  const admin = profilo.ruolo === 'amministratore';
  const [periodo, setPeriodo] = useState<Periodo>(365);
  const [agente, setAgente] = useState('');
  const [r, setR] = useState<RiepilogoCampioni | null>(null);
  const [righe, setRighe] = useState<Campione[]>([]);
  const [aperto, setAperto] = useState<Campione | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const giro = useRef(0);

  const carica = useCallback(async (da = 0) => {
    const mio = ++giro.current;
    const args = { p_agente: agente || null, p_dal: inizio(periodo) };
    const [a, b] = await Promise.all([
      sb().rpc('campioni_riepilogo', args),
      sb().rpc('campioni_elenco', args).range(da, da + PAGINA - 1),
    ]);
    if (mio !== giro.current) return; // nel frattempo è cambiata la scelta
    const err = a.error ?? b.error;
    if (err) return setMsg({ e: true, t: testoErrore(err) });
    setR(a.data as RiepilogoCampioni);
    setRighe((prima) => (da ? [...prima, ...(b.data as Campione[])] : (b.data as Campione[])));
  }, [agente, periodo]);
  useEffect(() => {
    carica();
  }, [carica]);

  if (aperto) {
    const indietro = (m?: Messaggio) => { setAperto(null); setMsg(m ?? null); carica(); };
    return aperto.cliente_id !== null
      ? <SchedaCliente id={aperto.cliente_id} profilo={profilo} onOrdine={onOrdine} onIndietro={indietro} />
      : <SchedaOpportunita id={aperto.opportunita_id!} profilo={profilo} agenti={agenti} avviso={null} onOrdine={onOrdine} onIndietro={indietro} />;
  }

  return (
    <>
      <div className="r">
        <SceltaPeriodo periodo={periodo} onCambia={setPeriodo} />
        <SceltaAgente agenti={agenti} agente={agente} onCambia={setAgente} />
      </div>
      <Msg m={msg} />
      {r === null ? !msg && <p className="m">Caricamento…</p> : r.consegne === 0 ? (
        <p className="m">Nessun campione in questo periodo. Si registrano dalla scheda di un’opportunità o di un cliente, in “Campioni”.</p>
      ) : (
        <>
          <div className="c">
            <div className="row"><b>Campioni dati</b><b>{kg(r.kg)}</b></div>
            <div className="m">{quanti(r.campioni, 'campione', 'campioni')} da 0,3 kg in {quanti(r.consegne, 'consegna', 'consegne')}, a {quanti(r.attivita, 'attività', 'attività')}</div>
          </div>
          <div className="c">
            <b>Hanno ordinato {r.ordinato} su {r.attivita}</b>
            <div className="barra" aria-hidden="true"><span style={{ width: `${(r.ordinato / r.attivita) * 100}%` }} /></div>
            <div className="m">{Math.round((r.ordinato / r.attivita) * 100)}% di chi ha assaggiato</div>
          </div>
          <div className="c sc">
            <b>Per prodotto</b>
            <table>
              <thead><tr><th>Prodotto</th><th>Quantità</th><th className="acapo">Assaggiato da</th><th className="acapo">Comprato da</th></tr></thead>
              <tbody>
                {r.prodotti.map((p) => <tr key={p.nome}><td className="acapo"><Fascetta nome={p.nome} />{nomeBreve(p.nome)}</td><td>{kg(p.kg)}</td><td>{p.attivita}</td><td>{p.comprato}</td></tr>)}
              </tbody>
            </table>
          </div>
          {righe.map((c) => (
            <div className="c" key={c.id}>
              <button className="apri" onClick={() => { setMsg(null); setAperto(c); }}>
                <span className="row"><b>{c.nome}</b><EsitoCampione c={c} /></span>
                <span className="m">
                  {[giorno(c.consegnato_il), quantita(c.prodotti.length, c.kg), c.comune && `${c.comune}${c.provincia ? ` (${c.provincia})` : ''}`, admin && c.agente_nome].filter(Boolean).join(' · ')}
                </span>
                <ProdottiCampione nomi={c.prodotti} />
                {c.note && <span className="m nota">{c.note}</span>}
              </button>
            </div>
          ))}
          {righe.length < r.consegne && <button className="b sec" onClick={() => carica(righe.length)}>Mostra altri ({r.consegne - righe.length})</button>}
          <p className="m">
            Un nuovo cliente conta quando invia il primo ordine, qualunque prodotto compri. Chi era già cliente conta solo se ordina un prodotto che ha assaggiato.
          </p>
        </>
      )}
    </>
  );
}
