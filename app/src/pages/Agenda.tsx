import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { usaRitorno } from '../lib/indietro';
import { Chiama } from '../lib/Chiama';
import { DatiCliente, Ritardo } from '../lib/DatiCliente';
import { ModuloPasso, type BozzaPasso } from '../lib/ProssimoPasso';
import { data, giorni, giorniFa, giorniTra, giorno, giornoVicino, kgAlMese, luogo, maiuscola, oggi } from '../lib/formato';
import { usaAgenti } from '../lib/usaAgenti';
import { vende, type ClienteElenco, type Messaggio, type Opportunita, type Profilo, type Promemoria } from '../lib/tipi';
import { SchedaCliente } from './SchedaCliente';
import { SchedaOpportunita } from './SchedaOpportunita';

const PAGINA = 50;
type Vista = 'fare' | 'prossimi' | 'clienti' | 'ferme';

interface Dati {
  promemoria: Promemoria[];
  clienti: ClienteElenco[];
  nClienti: number;
  ferme: Opportunita[];
  nFerme: number;
}

/** Cosa fare oggi: promemoria, clienti in ritardo e opportunità ferme. L'amministratore vede tutti gli agenti. */
export function Agenda({ profilo, onOrdine, onCambiata }: { profilo: Profilo; onOrdine: (id: number) => void; onCambiata: () => void }) {
  const admin = profilo.ruolo === 'amministratore';
  const agenti = usaAgenti(admin);
  const [vista, setVista] = useState<Vista>('fare');
  const [agente, setAgente] = useState(admin ? '' : profilo.id);
  const [fermaDa, setFermaDa] = useState(14);
  const [limite, setLimite] = useState(PAGINA);
  const [d, setD] = useState<Dati | null>(null);
  const [aperta, setAperta] = useState<number | null>(null);
  const [clienteAperto, setClienteAperto] = useState<number | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);
  const giro = useRef(0);

  const carica = useCallback(async () => {
    const mio = ++giro.current;
    let p = sb().from('promemoria_elenco').select('*');
    let c = sb().from('clienti_elenco').select('*', { count: 'exact' }).eq('da_risentire', true);
    let f = sb().from('opportunita_elenco').select('*', { count: 'exact' }).eq('stato', 'assegnata')
      .lte('ferma_dal', giorniFa(fermaDa)).or(`passo_il.is.null,passo_il.lt.${oggi()}`);
    if (agente) {
      p = p.eq('agente_id', agente);
      c = c.eq('agente_id', agente);
      f = f.eq('agente_id', agente);
    }
    const [rp, rc, rf] = await Promise.all([
      p.order('quando').order('id'),
      c.order('atteso_il').order('id').limit(limite),
      f.order('ferma_dal').order('id').limit(limite),
    ]);
    if (mio !== giro.current) return; // nel frattempo è cambiata la scelta
    const err = rp.error ?? rc.error ?? rf.error;
    if (err) return setMsg({ e: true, t: testoErrore(err) });
    setD({
      promemoria: rp.data as Promemoria[],
      clienti: rc.data as ClienteElenco[], nClienti: rc.count ?? 0,
      ferme: rf.data as Opportunita[], nFerme: rf.count ?? 0,
    });
  }, [agente, fermaDa, limite]);
  useEffect(() => {
    carica();
    // L'app resta aperta da un giorno all'altro: al mattino l'elenco va rifatto.
    const f = () => document.visibilityState === 'visible' && carica();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [carica]);

  usaRitorno(() => { carica(); onCambiata(); });

  async function esegui(fn: string, args: Record<string, unknown>, ok: string): Promise<boolean> {
    setAttesa(true);
    const { error } = await sb().rpc(fn, args);
    setAttesa(false);
    setMsg(error ? { e: true, t: testoErrore(error) } : { t: ok });
    await carica();
    onCambiata();
    return !error;
  }

  async function nuovoOrdine(cliente: number) {
    const { data: id, error } = await sb().rpc('nuovo_ordine', { p_cliente: cliente });
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    onOrdine(id as number);
  }

  if (aperta !== null) {
    return (
      <SchedaOpportunita
        id={aperta}
        profilo={profilo}
        agenti={agenti}
        avviso={null}
        onOrdine={onOrdine}
        onIndietro={(m) => { setAperta(null); setMsg(m ?? null); carica(); onCambiata(); }}
      />
    );
  }

  if (clienteAperto !== null) {
    return (
      <SchedaCliente
        id={clienteAperto}
        profilo={profilo}
        onOrdine={onOrdine}
        onIndietro={(m) => { setClienteAperto(null); setMsg(m ?? null); carica(); onCambiata(); }}
      />
    );
  }

  const fare = d?.promemoria.filter((p) => p.quando <= oggi()) ?? [];
  const prossimi = d?.promemoria.filter((p) => p.quando > oggi()) ?? [];
  const viste: [Vista, string, number][] = [
    ['fare', 'Da fare', fare.length],
    ['clienti', 'Clienti da risentire', d?.nClienti ?? 0],
    ['ferme', 'Opportunità ferme', d?.nFerme ?? 0],
    ['prossimi', 'Prossimi giorni', prossimi.length],
  ];
  const chi = (nome: string | null) => admin && !agente && nome && <span className="m">Agente: {nome}</span>;
  const apri = (id: number) => { setMsg(null); setAperta(id); };
  const apriCliente = (id: number) => { setMsg(null); setClienteAperto(id); };

  const carta = (p: Promemoria) => {
    const ritardo = giorniTra(p.quando, oggi());
    return (
      <div className="c" key={p.id}>
        <span className="row">
          <b>{p.nome}</b>
          <span className={ritardo > 0 ? 'chip off' : 'chip'}>{ritardo > 0 ? `in ritardo di ${giorni(ritardo)}` : giornoVicino(p.quando)}</span>
        </span>
        <div className="nota">{p.testo}</div>
        <div className="m">{p.cliente_id !== null ? 'Cliente' : `Opportunità · ${luogo({ cap: p.cap, comune: p.comune, provincia: p.provincia })}`}{p.referente && ` · ${p.referente}`}</div>
        {chi(p.agente_nome)}
        <Chiama telefono={p.telefono} />
        {p.opportunita_id !== null ? (
          <button className="b" style={{ marginTop: 8 }} onClick={() => apri(p.opportunita_id!)}>{ritardo >= 0 ? 'Registra com’è andata' : 'Apri l’opportunità'}</button>
        ) : (
          <div className="r" style={{ marginTop: 8 }}>
            <button className="b" onClick={() => apriCliente(p.cliente_id!)}>{ritardo >= 0 ? 'Registra com’è andata' : 'Apri il cliente'}</button>
            <button className="b sec" onClick={() => nuovoOrdine(p.cliente_id!)}>Nuovo ordine</button>
          </div>
        )}
        <ModuloPasso
          titolo="Sposta o cambia"
          testo={p.testo}
          attesa={attesa}
          onSalva={(b) => sposta(p, b)}
          onTogli={() => esegui('togli_promemoria', { p_id: p.id }, `${p.nome}: promemoria tolto.`)}
        />
      </div>
    );
  };
  const sposta = (p: Promemoria, b: BozzaPasso) =>
    p.opportunita_id !== null
      ? esegui('promemoria_opportunita', { p_id: p.opportunita_id, p_quando: b.quando, p_testo: b.testo }, `${p.nome}: ${giornoVicino(b.quando)}.`)
      : esegui('promemoria_cliente', { p_cliente: p.cliente_id, p_quando: b.quando, p_testo: b.testo }, `${p.nome}: ${giornoVicino(b.quando)}.`);

  const totale = vista === 'clienti' ? d?.nClienti ?? 0 : vista === 'ferme' ? d?.nFerme ?? 0 : 0;
  return (
    <>
      {admin && (
        <select aria-label="Agente" value={agente} onChange={(e) => { setLimite(PAGINA); setAgente(e.target.value); }}>
          <option value="">Tutti gli agenti</option>
          {agenti.map((a) => <option key={a.id} value={a.id}>{a.id === profilo.id ? `${a.nome} (io)` : a.nome}</option>)}
        </select>
      )}
      <div className="seg" role="group" aria-label="Cosa vedere">
        {viste.map(([k, nome, n]) => (
          <button key={k} className={vista === k ? 'on' : ''} aria-pressed={vista === k} onClick={() => { setMsg(null); setLimite(PAGINA); setVista(k); }}>
            {nome}{n > 0 ? ` (${n})` : ''}
          </button>
        ))}
      </div>
      <Msg m={msg} />
      {!d ? !msg && <p className="m">Caricamento…</p> : (
        <>
          {vista === 'fare' && (fare.length ? fare.map(carta) : (
            <p className="m">Niente in programma per oggi.{vende(profilo) && ' Quando registri una telefonata o una visita puoi fissare il prossimo passo: lo ritrovi qui.'}</p>
          ))}
          {vista === 'prossimi' && (prossimi.length ? prossimi.map(carta) : <p className="m">Nessun promemoria nei prossimi giorni.</p>)}
          {vista === 'clienti' && (
            <>
              <p className="m">{d.nClienti === 0 ? 'Nessun cliente in ritardo. ' : ''}Qui arriva chi non ordina da più tempo del suo solito. Serve che abbia già fatto almeno due ordini. Chi è stato sentito negli ultimi 7 giorni non compare.</p>
              {d.clienti.map((c) => (
                <div className="c" key={c.id}>
                  <b>{c.ragione_sociale}</b>
                  {c.referente && <div className="m">{c.referente}</div>}
                  {chi(c.agente_nome)}
                  <DatiCliente c={c} />
                  <Ritardo c={c} />
                  <Chiama telefono={c.telefono} />
                  {c.ultima_azione && <div className="m" style={{ marginTop: 6 }}>Sentito l’ultima volta il {data(c.ultima_azione)}</div>}
                  <div className="r" style={{ marginTop: 8 }}>
                    <button className="b" onClick={() => apriCliente(c.id)}>Registra com’è andata</button>
                    <button className="b sec" onClick={() => nuovoOrdine(c.id)}>Nuovo ordine</button>
                  </div>
                  <ModuloPasso
                    titolo="Fissa quando risentirlo"
                    testo=""
                    attesa={attesa}
                    onSalva={(b) => esegui('promemoria_cliente', { p_cliente: c.id, p_quando: b.quando, p_testo: b.testo }, `${c.ragione_sociale}: ${giornoVicino(b.quando)}.`)}
                  />
                </div>
              ))}
            </>
          )}
          {vista === 'ferme' && (
            <>
              <label className="m">
                Senza novità né un prossimo passo da almeno
                <select style={{ marginTop: 2 }} value={fermaDa} onChange={(e) => setFermaDa(Number(e.target.value))}>
                  {[7, 14, 30, 60].map((n) => <option key={n} value={n}>{giorni(n)}</option>)}
                </select>
              </label>
              {d.nFerme === 0 && <p className="m">Nessuna opportunità ferma.</p>}
              {d.ferme.map((o) => (
                <div className="c" key={o.id}>
                  <button className="apri" onClick={() => apri(o.id)}>
                    <span className="row"><b>{o.nome}</b><span className="chip off">ferma da {giorni(giorniTra(o.ferma_dal, oggi()))}</span></span>
                    <span className="m">{maiuscola(o.tipologia)} · {luogo({ cap: o.cap, comune: o.comune, provincia: o.provincia })}{o.volume_stimato_kg !== null && ` · ${kgAlMese(o.volume_stimato_kg)}`}</span>
                    {chi(o.agente_nome)}
                    <span className="m">{o.n_azioni === 0 ? 'Mai contattata' : `Ultima azione il ${data(o.ultima_azione)}`}</span>
                    {o.passo_il && <span className="tag">Era da fare il {giorno(o.passo_il)}: {o.passo}</span>}
                  </button>
                  <Chiama telefono={o.telefono} />
                </div>
              ))}
            </>
          )}
          {totale > limite && <button className="b sec" onClick={() => setLimite(limite + PAGINA)}>Mostra altri ({totale - limite})</button>}
        </>
      )}
    </>
  );
}
