import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { BarraValore } from '../lib/BarraValore';
import { meseCorrente, SceltaMese } from '../lib/SceltaMese';
import { data, euro2, giorni, giorniFa, giorniTra, kgAlMese, nomeMese, oggi, quanti } from '../lib/formato';
import { contaMotivi } from '../lib/motivi';
import { usaAgenti } from '../lib/usaAgenti';
import type { ClienteElenco, DatiCruscotto, FatturatoAgente, Messaggio, OpportunitaChiusa, Profilo } from '../lib/tipi';
import { Campioni } from './Campioni';
import { Barra } from './Fatturato';
import { SchedaCliente } from './SchedaCliente';
import { SchedaOpportunita } from './SchedaOpportunita';
import { VendutoPerProdotto } from './Vendite';

/** Solo amministratore: il mese in una pagina, le vendite per prodotto e i campioni. */
export function Cruscotto({ profilo, onOrdine }: { profilo: Profilo; onOrdine: (id: number) => void }) {
  const agenti = usaAgenti(true);
  const [vista, setVista] = useState<'mese' | 'prodotti' | 'campioni'>('mese');
  return (
    <>
      <div className="seg" role="group" aria-label="Cruscotto">
        <button className={vista === 'mese' ? 'on' : ''} aria-pressed={vista === 'mese'} onClick={() => setVista('mese')}>Il mese</button>
        <button className={vista === 'prodotti' ? 'on' : ''} aria-pressed={vista === 'prodotti'} onClick={() => setVista('prodotti')}>Vendite per prodotto</button>
        <button className={vista === 'campioni' ? 'on' : ''} aria-pressed={vista === 'campioni'} onClick={() => setVista('campioni')}>Campioni</button>
      </div>
      {vista === 'mese' && <Mese profilo={profilo} agenti={agenti} onOrdine={onOrdine} />}
      {vista === 'prodotti' && <VendutoPerProdotto agenti={agenti} />}
      {vista === 'campioni' && <Campioni profilo={profilo} agenti={agenti} onOrdine={onOrdine} />}
    </>
  );
}

type Aperta = { tipo: 'opportunita' | 'cliente'; id: number };

function Mese({ profilo, agenti, onOrdine }: { profilo: Profilo; agenti: Profilo[]; onOrdine: (id: number) => void }) {
  const [mese, setMese] = useState(meseCorrente);
  const [f, setF] = useState<FatturatoAgente[] | null>(null);
  const [d, setD] = useState<DatiCruscotto | null>(null);
  const [aperta, setAperta] = useState<Aperta | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const giro = useRef(0);

  const carica = useCallback(async () => {
    const mio = ++giro.current;
    const [a, b] = await Promise.all([sb().rpc('fatturato_agenti', { p_mese: mese }), sb().rpc('cruscotto', { p_mese: mese })]);
    if (mio !== giro.current) return; // nel frattempo è cambiato il mese
    const err = a.error ?? b.error;
    if (err) return setMsg({ e: true, t: testoErrore(err) });
    setF(a.data as FatturatoAgente[]);
    setD(b.data as DatiCruscotto);
  }, [mese]);
  useEffect(() => {
    carica();
  }, [carica]);

  if (aperta) {
    const indietro = (m?: Messaggio) => { setAperta(null); setMsg(m ?? null); carica(); };
    return aperta.tipo === 'cliente'
      ? <SchedaCliente id={aperta.id} profilo={profilo} onOrdine={onOrdine} onIndietro={indietro} />
      : <SchedaOpportunita id={aperta.id} profilo={profilo} agenti={agenti} avviso={null} onOrdine={onOrdine} onIndietro={indietro} />;
  }

  const apriOpp = (id: number) => { setMsg(null); setAperta({ tipo: 'opportunita', id }); };
  const apriCliente = (id: number) => { setMsg(null); setAperta({ tipo: 'cliente', id }); };
  return (
    <>
      <SceltaMese mese={mese} onCambia={(m) => { setMsg(null); setMese(m); }} />
      <Msg m={msg} />
      {!f || !d ? !msg && <p className="m">Caricamento…</p> : (
        <>
          <Fatturato f={f} mese={mese} />
          <Classifica f={f} mese={mese} />
          <Chiuse d={d} mese={mese} onApri={apriOpp} />
          <div className="c">
            <b>Clienti nuovi: {d.nuovi.length}</b>
            {d.nuovi.length === 0 && <div className="m">Nessun cliente acquisito in {nomeMese(mese).toLowerCase()}.</div>}
            <Elenco righe={d.nuovi} riga={(c) => (
              <button className="apri" onClick={() => apriCliente(c.id)}>
                <span>{c.nome}</span>
                <span className="m">{[c.agente, `dal ${data(c.acquisito_il)}`, c.ordini === 0 ? 'nessun ordine inviato' : quanti(c.ordini, 'ordine', 'ordini')].filter(Boolean).join(' · ')}</span>
              </button>
            )} />
          </div>
        </>
      )}
      <Fermi onApri={apriCliente} />
    </>
  );
}

const somma = (righe: FatturatoAgente[], k: 'mese' | 'anno' | 'obiettivo_mese' | 'obiettivo_anno') =>
  righe.reduce((t, r) => t + Math.round(Number(r[k] ?? 0) * 100), 0) / 100;

function Fatturato({ f, mese }: { f: FatturatoAgente[]; mese: string }) {
  // L'obiettivo dell'azienda è la somma di quelli degli agenti in attività.
  const attivi = f.filter((a) => a.attivo);
  const senza = attivi.filter((a) => a.obiettivo_mese === null).length;
  return (
    <div className="c">
      <b>Fatturato</b>
      <Barra nome={nomeMese(mese)} valore={somma(f, 'mese')} obiettivo={somma(attivi, 'obiettivo_mese') || null} />
      <Barra nome={`Da inizio ${mese.slice(0, 4)}`} valore={somma(f, 'anno')} obiettivo={somma(attivi, 'obiettivo_anno') || null} />
      <p className="m" style={{ margin: '8px 0 0' }}>
        Fatture senza IVA. L’obiettivo è la somma di quelli degli agenti
        {senza > 0 && `: ${senza === 1 ? 'un agente non ne ha' : `${senza} agenti non ne hanno`} uno mensile, si imposta in Agenti > Fatturato`}.
      </p>
    </div>
  );
}

function Classifica({ f, mese }: { f: FatturatoAgente[]; mese: string }) {
  const [periodo, setPeriodo] = useState<'mese' | 'anno'>('mese');
  const righe = f.filter((a) => a.attivo || Number(a[periodo]) > 0).sort((a, b) => Number(b[periodo]) - Number(a[periodo]));
  const massimo = Math.max(0, ...righe.map((a) => Number(a[periodo])));
  return (
    <div className="c">
      <b>Classifica agenti</b>
      <div className="seg" role="group" aria-label="Periodo della classifica">
        <button className={periodo === 'mese' ? 'on' : ''} aria-pressed={periodo === 'mese'} onClick={() => setPeriodo('mese')}>{nomeMese(mese)}</button>
        <button className={periodo === 'anno' ? 'on' : ''} aria-pressed={periodo === 'anno'} onClick={() => setPeriodo('anno')}>Da inizio {mese.slice(0, 4)}</button>
      </div>
      {righe.length === 0 && <div className="m">Nessun agente.</div>}
      {righe.length > 0 && massimo === 0 && <div className="m">Nessuna fattura in questo periodo: la classifica conta gli ordini spediti.</div>}
      {massimo > 0 && righe.map((a) => {
        const valore = Number(a[periodo]);
        const obiettivo = Number(periodo === 'mese' ? a.obiettivo_mese : a.obiettivo_anno);
        // A pari importo, pari posto.
        const posto = righe.findIndex((x) => Number(x[periodo]) === valore) + 1;
        return (
          <div className="passo" key={a.agente_id}>
            <BarraValore nome={<>{valore > 0 && `${posto}. `}{a.nome}</>} valore={valore} testo={euro2(valore)} massimo={massimo}>
              {obiettivo ? `${Math.floor((valore / obiettivo) * 100)}% del suo obiettivo di ${euro2(obiettivo)}` : 'Nessun obiettivo'}
            </BarraValore>
          </div>
        );
      })}
    </div>
  );
}

function Chiuse({ d, mese, onApri }: { d: DatiCruscotto; mese: string; onApri: (id: number) => void }) {
  const chiuse = d.vinte.length + d.perse.length;
  const motivi = contaMotivi(d.perse.map((o) => o.motivo));
  const riga = (o: OpportunitaChiusa) => (
    <button className="apri" onClick={() => onApri(o.id)}>
      <span>{o.nome}</span>
      <span className="m">{[o.agente ?? 'Non assegnata', o.volume_kg !== null && kgAlMese(o.volume_kg)].filter(Boolean).join(' · ')}</span>
      {o.motivo && <span className="m nota">{o.motivo}</span>}
    </button>
  );
  return (
    <div className="c">
      <b>Opportunità</b>
      <div className="dati">
        <span><small>Vinte</small><b>{d.vinte.length}</b><small>{chiuse ? `${Math.round((d.vinte.length / chiuse) * 100)}% delle chiuse` : 'nessuna chiusa'}</small></span>
        <span><small>Perse</small><b>{d.perse.length}</b><small>in {nomeMese(mese).toLowerCase()}</small></span>
        <span><small>In corso</small><b>{d.in_corso}</b><small>oggi</small></span>
      </div>
      {motivi.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <span className="m">Perché si perdono</span>
          {motivi.map(([m, n]) => (
            <div style={{ marginTop: 6 }} key={m}><BarraValore nome={m} valore={n} testo={String(n)} massimo={Math.max(...motivi.map((x) => x[1]))} /></div>
          ))}
        </div>
      )}
      {d.perse.length > 0 && <details style={{ marginTop: 10 }}><summary className="m">Vedi le perse</summary><Elenco righe={d.perse} riga={riga} /></details>}
      {d.vinte.length > 0 && <details style={{ marginTop: 10 }}><summary className="m">Vedi le vinte</summary><Elenco righe={d.vinte} riga={riga} /></details>}
    </div>
  );
}

/** Le prime dieci righe, le altre a richiesta. */
function Elenco<T extends { id: number }>({ righe, riga }: { righe: T[]; riga: (r: T) => React.ReactNode }) {
  const [tutte, setTutte] = useState(false);
  return (
    <>
      {(tutte ? righe : righe.slice(0, 10)).map((r) => <div className="passo" key={r.id}>{riga(r)}</div>)}
      {!tutte && righe.length > 10 && <button className="b sec" style={{ marginTop: 8 }} onClick={() => setTutte(true)}>Mostra tutti ({righe.length})</button>}
    </>
  );
}

/** Chi non ordina da un po', a oggi: anche chi è cliente da allora e non ha mai ordinato. */
function Fermi({ onApri }: { onApri: (id: number) => void }) {
  const [da, setDa] = useState(60);
  const [limite, setLimite] = useState(10);
  const [clienti, setClienti] = useState<ClienteElenco[] | null>(null);
  const [totale, setTotale] = useState(0);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const giro = useRef(0);

  useEffect(() => {
    const mio = ++giro.current;
    const g = giorniFa(da);
    sb().from('clienti_elenco').select('*', { count: 'exact' })
      .or(`ultimo_ordine.lte.${g},and(n_ordini.eq.0,acquisito_il.lte.${g})`)
      .order('ultimo_ordine', { nullsFirst: false }).order('acquisito_il').order('id').limit(limite)
      .then(({ data: r, error, count }) => {
        if (mio !== giro.current) return; // nel frattempo è cambiata la scelta
        if (error) return setMsg({ e: true, t: testoErrore(error) });
        setMsg(null);
        setClienti(r as ClienteElenco[]);
        setTotale(count ?? 0);
      });
  }, [da, limite]);

  return (
    <div className="c">
      <b>Clienti fermi{clienti && `: ${totale}`}</b>
      <label className="m">
        Senza ordini, a oggi, da almeno
        <select style={{ marginTop: 2 }} value={da} onChange={(e) => { setDa(Number(e.target.value)); setLimite(10); }}>
          {[30, 60, 90, 180].map((n) => <option key={n} value={n}>{n} giorni</option>)}
        </select>
      </label>
      <Msg m={msg} />
      {clienti?.length === 0 && <div className="m">Nessun cliente fermo.</div>}
      {clienti?.map((c) => (
        <div className="passo" key={c.id}>
          <button className="apri" onClick={() => onApri(c.id)}>
            <span>{c.ragione_sociale}</span>
            <span className="m">
              {[
                c.agente_nome,
                c.ultimo_ordine ? `ultimo ordine ${giorni(giorniTra(c.ultimo_ordine, oggi()))} fa` : `cliente dal ${data(c.acquisito_il)}, mai un ordine`,
                c.giorni_riacquisto !== null && `di solito ogni ${giorni(c.giorni_riacquisto)}`,
              ].filter(Boolean).join(' · ')}
            </span>
          </button>
        </div>
      ))}
      {clienti && clienti.length < totale && <button className="b sec" style={{ marginTop: 8 }} onClick={() => setLimite(limite + 50)}>Mostra altri ({totale - clienti.length})</button>}
    </div>
  );
}
