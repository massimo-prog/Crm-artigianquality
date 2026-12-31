import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { usaRitorno } from '../lib/indietro';
import { meseCorrente, SceltaMese } from '../lib/SceltaMese';
import { data, euro2, giorno, nomeMese, perc } from '../lib/formato';
import type { Messaggio, ProvvigioneAgente, RigaProvvigione, VariazioneFattura } from '../lib/tipi';

/**
 * Provvigioni del mese, maturate alla data della fattura. L'amministratore
 * vede tutti gli agenti, un agente solo le proprie: lo decide il database.
 */
export function Provvigioni({ admin, onOrdine }: { admin: boolean; onOrdine: (id: number) => void }) {
  const [mese, setMese] = useState(meseCorrente);
  const [righe, setRighe] = useState<ProvvigioneAgente[] | null>(null);
  const [aperto, setAperto] = useState<string | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const giro = useRef(0);

  const carica = useCallback(async () => {
    const mio = ++giro.current;
    setRighe(null);
    setMsg(null);
    const { data: r, error } = await sb().rpc('provvigioni_agenti', { p_mese: mese });
    if (mio !== giro.current) return; // nel frattempo è cambiato il mese
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setRighe(r as ProvvigioneAgente[]);
  }, [mese]);
  useEffect(() => {
    carica();
  }, [carica]);

  usaRitorno(carica);

  const somma = (k: 'fatturato' | 'totale') => (righe ?? []).reduce((t, r) => t + Math.round(Number(r[k]) * 100), 0) / 100;
  return (
    <>
      <SceltaMese mese={mese} onCambia={setMese} />
      <Msg m={msg} />
      {righe === null ? !msg && <p className="m">Caricamento…</p> : (
        <>
          {admin && (
            <div className="c">
              <div className="m">Provvigioni di tutti gli agenti, {nomeMese(mese).toLowerCase()}</div>
              <div className="tot">{euro2(somma('totale'))}</div>
              <div className="row" style={{ marginTop: 6 }}><span className="m">Fatturato</span><b>{euro2(somma('fatturato'))}</b></div>
            </div>
          )}
          {righe.map((a) => (
            <div className="c" key={a.agente_id}>
              {admin
                ? <div className="row"><b>{a.nome}{!a.attivo && <> <span className="chip off">disattivato</span></>}</b><span className="tot">{euro2(a.totale)}</span></div>
                : <><div className="m">La mia provvigione, {nomeMese(mese).toLowerCase()}</div><div className="tot">{euro2(a.totale)}</div></>}
              <div className="row" style={{ marginTop: 6 }}><span className="m">Sul proprio fatturato di {euro2(a.fatturato)}</span><span>{euro2(a.diretta)}</span></div>
              {Number(a.fatturato_sub) > 0 && (
                <div className="row"><span className="m">Sui sub-agenti, fatturato di {euro2(a.fatturato_sub)}</span><span>{euro2(a.da_sub)}</span></div>
              )}
              {admin && (
                <button className="b sec" style={{ marginTop: 10 }} aria-expanded={aperto === a.agente_id}
                  onClick={() => setAperto(aperto === a.agente_id ? null : a.agente_id)}>
                  {aperto === a.agente_id ? 'Chiudi' : 'Vedi le fatture'}
                </button>
              )}
              {(!admin || aperto === a.agente_id) && <Dettaglio key={mese} mese={mese} agente={a.agente_id} onOrdine={onOrdine} />}
            </div>
          ))}
          <p className="m">
            La provvigione matura alla fattura, sul valore senza IVA, nel mese della data della fattura.
            Valgono l’aliquota e il capo agente di quel giorno.
          </p>
        </>
      )}
    </>
  );
}

/** Le fatture che compongono la provvigione, i totali dei sub-agenti e i cambiamenti arrivati a mese finito. */
function Dettaglio({ mese, agente, onOrdine }: { mese: string; agente: string; onOrdine: (id: number) => void }) {
  const [righe, setRighe] = useState<RigaProvvigione[] | null>(null);
  const [variazioni, setVariazioni] = useState<VariazioneFattura[]>([]);
  const [msg, setMsg] = useState<Messaggio | null>(null);

  useEffect(() => {
    let attuale = true;
    const args = { p_mese: mese, p_agente: agente };
    Promise.all([sb().rpc('provvigioni_dettaglio', args), sb().rpc('provvigioni_variazioni', args)]).then(([d, v]) => {
      if (!attuale) return;
      const err = d.error ?? v.error;
      if (err) return setMsg({ e: true, t: testoErrore(err) });
      setRighe(d.data as RigaProvvigione[]);
      setVariazioni(v.data as VariazioneFattura[]);
    });
    return () => { attuale = false; };
  }, [mese, agente]);

  if (!righe) return msg ? <Msg m={msg} /> : <p className="m">Caricamento…</p>;
  return (
    <div style={{ marginTop: 10 }}>
      {righe.length === 0 && <p className="m">Nessuna fattura in questo mese.</p>}
      {righe.map((r) => {
        const testo = (
          <>
            <span className="row"><span>{r.diretta ? r.nome : `Sub-agente ${r.nome}`}</span><b>{euro2(r.provvigione)}</b></span>
            <span className="m">
              {r.diretta && `Ordine n. ${r.ordine_id}, fattura del ${giorno(r.data)} · `}{perc(r.aliquota)} di {euro2(r.imponibile)}
            </span>
          </>
        );
        return (
          <div className="passo" key={r.ordine_id ?? `${r.nome} ${r.aliquota}`}>
            {r.ordine_id !== null ? <button className="apri" onClick={() => onOrdine(r.ordine_id!)}>{testo}</button> : <div className="apri">{testo}</div>}
          </div>
        );
      })}
      {variazioni.length > 0 && (
        <div className="msg ok">
          <b>Cambiato a mese finito</b>
          {variazioni.map((v) => (
            <div key={v.id} style={{ marginTop: 4 }}>
              {data(v.quando)}: {v.nome}{v.ordine_id !== null && `, ordine n. ${v.ordine_id}`}. {testoVariazione(v)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const valore = (imponibile: number | null, quando: string | null) => `${euro2(Number(imponibile))} del ${giorno(quando)}`;
function testoVariazione(v: VariazioneFattura): string {
  if (v.prima_data === null) return `Registrata la fattura di ${valore(v.dopo_imponibile, v.dopo_data)}.`;
  if (v.dopo_data === null) return `Annullata la fattura di ${valore(v.prima_imponibile, v.prima_data)}.`;
  return `Fattura corretta: ${valore(v.dopo_imponibile, v.dopo_data)}. Prima: ${valore(v.prima_imponibile, v.prima_data)}.`;
}
