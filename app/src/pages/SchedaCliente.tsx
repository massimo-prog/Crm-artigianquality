import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { CampioniScheda } from '../lib/Campioni';
import { Chiama } from '../lib/Chiama';
import { DatiCliente, Ritardo } from '../lib/DatiCliente';
import { ModificaCliente } from '../lib/ModificaCliente';
import { ProdottiCliente } from '../lib/ProdottiCliente';
import { ProssimoPasso } from '../lib/ProssimoPasso';
import { RegistraAzione, Storico } from '../lib/RegistraAzione';
import { data, giornoVicino, luogo, perc } from '../lib/formato';
import { usaAgenti } from '../lib/usaAgenti';
import type { Azione, ClienteElenco, Messaggio, Profilo } from '../lib/tipi';

/** Un cliente acquisito: dati, nuovo ordine e modifica, registrazione delle azioni, prossimo passo e storico. */
export function SchedaCliente({ id, profilo, onOrdine, onIndietro }: {
  id: number;
  profilo: Profilo;
  onOrdine: (id: number) => void;
  onIndietro: (m?: Messaggio) => void;
}) {
  const admin = profilo.ruolo === 'amministratore';
  const agenti = usaAgenti(admin);
  const [c, setC] = useState<ClienteElenco | null>(null);
  const [azioni, setAzioni] = useState<Azione[]>([]);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);
  const [modifica, setModifica] = useState(false);

  const carica = useCallback(async () => {
    const [r, a] = await Promise.all([
      sb().from('clienti_elenco').select('*, sedi_cliente(*)').eq('id', id).maybeSingle(),
      sb().from('storico_cliente').select('id, tipo, quando, note, autore_nome').eq('cliente_id', id).order('quando', { ascending: false }).order('id', { ascending: false }),
    ]);
    const err = r.error ?? a.error;
    if (err) return setMsg({ e: true, t: testoErrore(err) });
    if (!r.data) return onIndietro({ e: true, t: 'Questo cliente non è più visibile: è passato a un altro agente.' });
    setC(r.data as ClienteElenco);
    setAzioni(a.data as Azione[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    window.scrollTo(0, 0);
    carica();
  }, [carica]);

  /** Chiama una funzione del database e ricarica la scheda. */
  async function esegui(fn: string, args: Record<string, unknown>, ok: string): Promise<boolean> {
    setAttesa(true);
    const { error } = await sb().rpc(fn, args);
    setAttesa(false);
    setMsg(error ? { e: true, t: testoErrore(error) } : { t: ok });
    if (error) return false;
    await carica();
    return true;
  }

  async function nuovoOrdine() {
    setAttesa(true);
    const { data: ordine, error } = await sb().rpc('nuovo_ordine', { p_cliente: id });
    setAttesa(false);
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    onOrdine(ordine as number);
  }

  function togliSconto() {
    if (!window.confirm(`Togliere lo sconto approvato a ${c!.ragione_sociale}? Le righe già scritte nelle bozze lo conservano.`)) return;
    esegui('togli_sconto_cliente', { p_cliente: id }, `Sconto tolto a ${c!.ragione_sociale}.`);
  }

  const indietro = <button className="b sec auto" style={{ marginBottom: 10 }} onClick={() => onIndietro()}>‹ Indietro</button>;
  if (!c) return <>{indietro}<Msg m={msg} />{!msg && <p className="m">Caricamento…</p>}</>;

  return (
    <>
      {indietro}
      <Msg m={msg} />
      <div className="c">
        <div className="row"><span className="tot">{c.ragione_sociale}</span><span className="chip st-vinta">Cliente</span></div>
        <div className="m">Partita IVA {c.partita_iva} · cliente dal {data(c.acquisito_il)}</div>
        {admin && c.agente_nome && <div className="m">Agente: {c.agente_nome}</div>}
        {c.referente && <div className="m">Riferimento: {c.referente}</div>}
        {[...c.sedi_cliente].sort((a, b) => Number(b.principale) - Number(a.principale) || a.id - b.id).map((s) => (
          <div className="m" key={s.id}>{c.sedi_cliente.length > 1 && `${s.nome}: `}{luogo(s)}</div>
        ))}
        {c.sconto_max != null && (
          <div className="chips">
            <span className="chip">Sconto approvato fino al {perc(c.sconto_max)}</span>
            {admin && <button className="chip off" disabled={attesa} onClick={togliSconto}>Togli</button>}
          </div>
        )}
        <DatiCliente c={c} />
        {c.da_risentire && <Ritardo c={c} />}
        <Chiama telefono={c.telefono} />
        <div className="r" style={{ marginTop: 8 }}>
          <button className="b" disabled={attesa} onClick={nuovoOrdine}>Nuovo ordine</button>
          <button className="b sec" aria-expanded={modifica} onClick={() => setModifica(!modifica)}>Modifica</button>
        </div>
        {modifica && (
          <ModificaCliente c={c} admin={admin} agenti={agenti} attesa={attesa} esegui={async (fn, args, ok) => {
            const fatto = await esegui(fn, args, ok);
            if (fatto) setModifica(false);
            return fatto;
          }} />
        )}
      </div>

      <RegistraAzione passoIl={c.passo_il} attesa={attesa} onSalva={(a, ok) => esegui('registra_azione_cliente', { p_cliente: id, ...a }, ok)} />

      <div className="c">
        <b>Prossimo passo</b>
        {!c.passo_il && <div className="m">Lo ritrovi in Agenda nel giorno che scegli.</div>}
        <ProssimoPasso
          p={c}
          attesa={attesa}
          onSalva={(p) => esegui('promemoria_cliente', { p_cliente: id, p_quando: p.quando, p_testo: p.testo }, `Prossimo passo fissato: ${giornoVicino(p.quando)}.`)}
          onTogli={() => esegui('togli_promemoria', { p_id: c.promemoria_id }, 'Prossimo passo tolto.')}
        />
      </div>

      <CampioniScheda cliente={id} attesa={attesa} esegui={esegui} />
      <ProdottiCliente id={id} />
      <Storico azioni={azioni} />
    </>
  );
}
