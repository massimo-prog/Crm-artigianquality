import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { DatiCliente } from '../lib/DatiCliente';
import { data, euro2, giorniFa, kg, kgAlMese, luogo } from '../lib/formato';
import { usaAgenti } from '../lib/usaAgenti';
import {
  NOMI_STATO_ORDINE, type ClienteElenco, type LavoroAgente, type Messaggio, type Opportunita, type OrdineInviato, type Profilo,
} from '../lib/tipi';
import { SchedaCliente } from './SchedaCliente';
import { SchedaOpportunita } from './SchedaOpportunita';

const PAGINA = 50;
const PERIODI = { 30: 'Ultimi 30 giorni', 90: 'Ultimi 90 giorni', 365: 'Ultimi 12 mesi', 0: 'Da sempre' } as const;
type Periodo = keyof typeof PERIODI;
const inizio = (p: Periodo) => (p === 0 ? null : giorniFa(p));
const quanti = (n: number, uno: string, tanti: string) => `${n} ${n === 1 ? uno : tanti}`;

/** Solo amministratore: opportunità in corso, clienti e ordini di ogni agente. */
export function LavoroAgenti({ profilo, onOrdine }: { profilo: Profilo; onOrdine: (id: number) => void }) {
  const [periodo, setPeriodo] = useState<Periodo>(90);
  const [righe, setRighe] = useState<LavoroAgente[] | null>(null);
  const [aperto, setAperto] = useState<string | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const giro = useRef(0);

  const carica = useCallback(async () => {
    const mio = ++giro.current;
    const { data: r, error } = await sb().rpc('lavoro_agenti', { p_dal: inizio(periodo) });
    if (mio !== giro.current) return; // nel frattempo è cambiato il periodo
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setMsg(null);
    setRighe(r as LavoroAgente[]);
  }, [periodo]);
  useEffect(() => {
    carica();
  }, [carica]);

  const scelto = righe?.find((r) => r.agente_id === aperto);
  const scegliPeriodo = (
    <label className="m">
      Periodo di ordini, azioni e opportunità vinte
      <select style={{ marginTop: 2 }} value={periodo} onChange={(e) => setPeriodo(Number(e.target.value) as Periodo)}>
        {([30, 90, 365, 0] as Periodo[]).map((p) => <option key={p} value={p}>{PERIODI[p]}</option>)}
      </select>
    </label>
  );

  if (scelto) {
    return (
      <DettaglioAgente
        a={scelto}
        periodo={periodo}
        scegliPeriodo={scegliPeriodo}
        profilo={profilo}
        onOrdine={onOrdine}
        onCambiato={carica}
        onIndietro={() => setAperto(null)}
      />
    );
  }

  return (
    <>
      {scegliPeriodo}
      <Msg m={msg} />
      {righe === null ? !msg && <p className="m">Caricamento…</p> : righe.length === 0 && <p className="m">Nessun agente.</p>}
      {righe?.map((a) => (
        <div className="c" key={a.agente_id}>
          <button className="apri" onClick={() => setAperto(a.agente_id)}>
            <span className="row">
              <b>{a.nome}</b>
              {!a.attivo && <span className="chip off">disattivato</span>}
            </span>
            <Riepilogo a={a} />
          </button>
        </div>
      ))}
      <p className="m">Tocca un agente per vedere opportunità, clienti e ordini. Importi stimati sul peso nominale, senza IVA.</p>
    </>
  );
}

function Riepilogo({ a }: { a: LavoroAgente }) {
  return (
    <>
      <span className="dati">
        <span><small>In corso</small><b>{quanti(a.opportunita_in_corso, 'opportunità', 'opportunità')}</b><small>{Number(a.volume_kg) > 0 ? kgAlMese(a.volume_kg) : 'volume non indicato'}</small></span>
        <span><small>Ordini inviati</small><b>{a.ordini}</b><small>{euro2(a.totale)}</small></span>
        <span><small>Ordine medio</small><b>{a.ordine_medio === null ? '—' : euro2(a.ordine_medio)}</b><small>{quanti(a.clienti, 'cliente', 'clienti')}</small></span>
      </span>
      <span className="m" style={{ marginTop: 6 }}>
        {quanti(a.azioni, 'azione', 'azioni')}, {quanti(a.vinte, 'opportunità vinta', 'opportunità vinte')}
        {' · '}ultima azione {a.ultima_azione ? data(a.ultima_azione) : 'mai'}
        {' · '}ultimo ordine {a.ultimo_ordine ? data(a.ultimo_ordine) : 'mai'}
      </span>
    </>
  );
}

type Sezione = 'opportunita' | 'clienti' | 'ordini';
const SEZIONI: [Sezione, string][] = [['opportunita', 'In corso'], ['clienti', 'Clienti'], ['ordini', 'Ordini']];
const VUOTI: Record<Sezione, string> = {
  opportunita: 'Nessuna opportunità in corso.',
  clienti: 'Nessun cliente.',
  ordini: 'Nessun ordine inviato in questo periodo.',
};
type Elenco =
  | { s: 'opportunita'; righe: Opportunita[] }
  | { s: 'clienti'; righe: ClienteElenco[] }
  | { s: 'ordini'; righe: OrdineInviato[] };

function DettaglioAgente({ a, periodo, scegliPeriodo, profilo, onOrdine, onCambiato, onIndietro }: {
  a: LavoroAgente;
  periodo: Periodo;
  scegliPeriodo: React.ReactNode;
  profilo: Profilo;
  onOrdine: (id: number) => void;
  onCambiato: () => void;
  onIndietro: () => void;
}) {
  const agenti = usaAgenti(true);
  const [sezione, setSezione] = useState<Sezione>('opportunita');
  const [elenco, setElenco] = useState<Elenco | null>(null);
  const [totale, setTotale] = useState(0);
  const [opp, setOpp] = useState<number | null>(null);
  const [cliente, setCliente] = useState<number | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const giro = useRef(0);

  const carica = useCallback(async (da = 0) => {
    const mio = ++giro.current;
    const conta = { count: 'exact' } as const;
    const fine = da + PAGINA - 1;
    // Prima ciò che è fermo da più tempo; gli ordini dal più recente.
    const { data: r, error, count } = await (
      sezione === 'opportunita'
        ? sb().from('opportunita_elenco').select('*', conta).eq('stato', 'assegnata').eq('agente_id', a.agente_id)
            .order('ultima_azione', { ascending: true, nullsFirst: true }).order('id').range(da, fine)
        : sezione === 'clienti'
          ? sb().from('clienti_elenco').select('*', conta).eq('agente_id', a.agente_id)
              .order('ultimo_ordine', { ascending: true, nullsFirst: true }).order('id').range(da, fine)
          : sb().rpc('ordini_inviati_agente', { p_agente: a.agente_id, p_dal: inizio(periodo) }, conta).range(da, fine)
    );
    if (mio !== giro.current) return; // nel frattempo è cambiata la scelta
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setElenco((prima) => ({
      s: sezione,
      righe: da && prima?.s === sezione ? [...prima.righe, ...(r as never[])] : r,
    }) as Elenco);
    setTotale(count ?? 0);
  }, [a.agente_id, sezione, periodo]);
  useEffect(() => {
    carica();
  }, [carica]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  if (opp !== null) {
    return (
      <SchedaOpportunita
        id={opp}
        profilo={profilo}
        agenti={agenti}
        avviso={null}
        onOrdine={onOrdine}
        onIndietro={(m) => { setOpp(null); setMsg(m ?? null); carica(); onCambiato(); }}
      />
    );
  }

  if (cliente !== null) {
    return (
      <SchedaCliente
        id={cliente}
        profilo={profilo}
        onOrdine={onOrdine}
        onIndietro={(m) => { setCliente(null); setMsg(m ?? null); carica(); onCambiato(); }}
      />
    );
  }

  const pronto = elenco?.s === sezione ? elenco : null;
  return (
    <>
      <button className="b sec" style={{ marginBottom: 10 }} onClick={onIndietro}>Tutti gli agenti</button>
      {scegliPeriodo}
      <div className="c">
        <b>{a.nome}</b>
        <Riepilogo a={a} />
      </div>
      <div className="seg" role="group" aria-label="Cosa vedere">
        {SEZIONI.map(([k, n]) => (
          <button key={k} className={sezione === k ? 'on' : ''} aria-pressed={sezione === k} onClick={() => { setMsg(null); setSezione(k); }}>{n}</button>
        ))}
      </div>
      <Msg m={msg} />
      {!pronto ? !msg && <p className="m">Caricamento…</p> : pronto.righe.length === 0 ? <p className="m">{VUOTI[sezione]}</p> : (
        <p className="m">{sezione === 'ordini' ? 'Dal più recente.' : sezione === 'clienti' ? 'Prima chi non ordina da più tempo.' : 'Prima quelle ferme da più tempo.'}</p>
      )}
      {pronto?.s === 'opportunita' && pronto.righe.map((o) => (
        <div className="c" key={o.id}>
          <button className="apri" onClick={() => setOpp(o.id)}>
            <b>{o.nome}</b>
            <span className="m">{luogo({ cap: o.cap, comune: o.comune, provincia: o.provincia })}{o.volume_stimato_kg !== null && ` · ${kgAlMese(o.volume_stimato_kg)}`}</span>
            <span className="m">{o.n_azioni === 0 ? 'Nessuna azione registrata' : `${quanti(o.n_azioni, 'azione', 'azioni')}, ultima il ${data(o.ultima_azione)}`}</span>
          </button>
        </div>
      ))}
      {pronto?.s === 'clienti' && pronto.righe.map((c) => (
        <div className="c" key={c.id}>
          <button className="apri" onClick={() => setCliente(c.id)}>
            <b>{c.ragione_sociale}</b>
            <span className="m">{c.n_azioni === 0 ? 'Nessuna azione registrata da cliente' : `${quanti(c.n_azioni, 'azione', 'azioni')}, ultima il ${data(c.ultima_azione)}`}</span>
          </button>
          <DatiCliente c={c} />
        </div>
      ))}
      {pronto?.s === 'ordini' && pronto.righe.map((o) => (
        <div className="c" key={o.id}>
          <button className="apri" onClick={() => onOrdine(o.id)}>
            <span className="row"><b>{o.ragione_sociale}</b><span className="chip">{NOMI_STATO_ORDINE[o.stato]}</span></span>
            <span className="row"><span className="m">N. {o.id} · {data(o.data_ordine)} · {kg(o.kg)} stimati</span><b>{euro2(o.totale)}</b></span>
          </button>
        </div>
      ))}
      {pronto && pronto.righe.length < totale && (
        <button className="b sec" onClick={() => carica(pronto.righe.length)}>Mostra altri ({totale - pronto.righe.length})</button>
      )}
    </>
  );
}
