import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { euro2, mesePiu, nomeMese, oggi } from '../lib/formato';
import { importo, importoScritto } from '../lib/ordini';
import type { FatturatoAgente, Messaggio, Obiettivo } from '../lib/tipi';

const meseCorrente = () => `${oggi().slice(0, 7)}-01`;

/** Solo amministratore: fatturato del mese e dell'anno di ogni agente, con gli obiettivi. */
export function FatturatoAgenti() {
  const [mese, setMese] = useState(meseCorrente);
  const [righe, setRighe] = useState<FatturatoAgente[] | null>(null);
  const [obiettivi, setObiettivi] = useState<Obiettivo[]>([]);
  const [aperto, setAperto] = useState<string | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const giro = useRef(0);

  const carica = useCallback(async () => {
    const mio = ++giro.current;
    const [f, o] = await Promise.all([
      sb().rpc('fatturato_agenti', { p_mese: mese }),
      sb().from('obiettivi').select('agente_id, anno, mensile, annuale'),
    ]);
    if (mio !== giro.current) return; // nel frattempo è cambiato il mese
    const err = f.error ?? o.error;
    if (err) return setMsg({ e: true, t: testoErrore(err) });
    setRighe(f.data as FatturatoAgente[]);
    setObiettivi(o.data as Obiettivo[]);
  }, [mese]);
  useEffect(() => {
    carica();
  }, [carica]);

  const somma = (k: 'mese' | 'anno') => (righe ?? []).reduce((t, r) => t + Math.round(Number(r[k]) * 100), 0) / 100;
  return (
    <>
      <label className="m">
        Mese
        <select style={{ marginTop: 2 }} value={mese} onChange={(e) => { setMsg(null); setMese(e.target.value); }}>
          {Array.from({ length: 13 }, (_, i) => mesePiu(meseCorrente(), -i)).map((m) => <option key={m} value={m}>{nomeMese(m)}</option>)}
        </select>
      </label>
      <Msg m={msg} />
      {righe === null ? !msg && <p className="m">Caricamento…</p> : (
        <>
          <div className="c">
            <b>Tutti gli agenti</b>
            <div className="row" style={{ marginTop: 6 }}><span className="m">{nomeMese(mese)}</span><b>{euro2(somma('mese'))}</b></div>
            <div className="row"><span className="m">Da inizio {mese.slice(0, 4)}</span><b>{euro2(somma('anno'))}</b></div>
          </div>
          {righe.map((a) => (
            <div className="c" key={a.agente_id}>
              <div className="row"><b>{a.nome}</b>{!a.attivo && <span className="chip off">disattivato</span>}</div>
              <Avanzamento a={a} mese={mese} />
              {a.attivo && (
                <button className="b sec" style={{ marginTop: 10 }} aria-expanded={aperto === a.agente_id}
                  onClick={() => setAperto(aperto === a.agente_id ? null : a.agente_id)}>
                  {aperto === a.agente_id ? 'Chiudi' : 'Imposta gli obiettivi'}
                </button>
              )}
              {aperto === a.agente_id && (
                <ModuloObiettivi
                  a={a}
                  obiettivi={obiettivi.filter((o) => o.agente_id === a.agente_id)}
                  onFatto={(m) => { setMsg(m); if (!m.e) { setAperto(null); window.scrollTo(0, 0); carica(); } }}
                />
              )}
            </div>
          ))}
          <p className="m">Valore delle fatture senza IVA, inserito alla spedizione degli ordini. Conta la data della fattura.</p>
        </>
      )}
    </>
  );
}

/** Per l'agente: il proprio fatturato di questo mese e dell'anno. */
export function MioFatturato({ mioId }: { mioId: string }) {
  const [mio, setMio] = useState<FatturatoAgente | null>(null);
  const [mese] = useState(meseCorrente);
  useEffect(() => {
    // Se non si carica, l'elenco degli ordini si usa comunque.
    sb().rpc('fatturato_agenti', { p_mese: mese }).then(({ data }) => setMio((data as FatturatoAgente[] | null)?.find((r) => r.agente_id === mioId) ?? null));
  }, [mioId, mese]);
  if (!mio) return null;
  return (
    <div className="c">
      <b>Il mio fatturato</b>
      <Avanzamento a={mio} mese={mese} />
      <p className="m" style={{ margin: '8px 0 0' }}>Fatture degli ordini spediti, senza IVA.</p>
    </div>
  );
}

function Avanzamento({ a, mese }: { a: FatturatoAgente; mese: string }) {
  return (
    <>
      <Barra nome={nomeMese(mese)} valore={Number(a.mese)} obiettivo={a.obiettivo_mese} />
      <Barra nome={`Da inizio ${mese.slice(0, 4)}`} valore={Number(a.anno)} obiettivo={a.obiettivo_anno} />
    </>
  );
}

function Barra({ nome, valore, obiettivo }: { nome: string; valore: number; obiettivo: number | null }) {
  // Per difetto: 100% solo quando l'obiettivo è davvero raggiunto.
  const quota = obiettivo ? Math.floor((valore / Number(obiettivo)) * 100) : 0;
  return (
    <div style={{ marginTop: 8 }}>
      <div className="row"><span className="m">{nome}</span><b>{euro2(valore)}</b></div>
      {obiettivo ? (
        <>
          <div className="barra" role="progressbar" aria-label={`${nome}: obiettivo`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(quota, 100)}>
            <span style={{ width: `${Math.min(quota, 100)}%` }} />
          </div>
          <div className="row m"><span>Obiettivo {euro2(obiettivo)}</span><span>{quota >= 100 ? `Raggiunto, ${quota}%` : `${quota}%`}</span></div>
        </>
      ) : <div className="m">Nessun obiettivo</div>}
    </div>
  );
}

function ModuloObiettivi({ a, obiettivi, onFatto }: { a: FatturatoAgente; obiettivi: Obiettivo[]; onFatto: (m: Messaggio) => void }) {
  const questo = Number(oggi().slice(0, 4));
  const scritti = (n: number) => {
    const o = obiettivi.find((x) => x.anno === n);
    return { mensile: importoScritto(o?.mensile), annuale: importoScritto(o?.annuale) };
  };
  const [anno, setAnno] = useState(questo);
  const [d, setD] = useState(() => scritti(questo));
  const [attesa, setAttesa] = useState(false);
  const valido = (s: string) => !s.trim() || importo(s) > 0;

  async function salva() {
    const v = (s: string) => (s.trim() ? importo(s) : null);
    setAttesa(true);
    const { error } = await sb().rpc('salva_obiettivi', { p_agente: a.agente_id, p_anno: anno, p_mensile: v(d.mensile), p_annuale: v(d.annuale) });
    setAttesa(false);
    onFatto(error ? { e: true, t: testoErrore(error) } : { t: `Obiettivi ${anno} di ${a.nome} salvati.` });
  }

  return (
    <div style={{ marginTop: 10 }}>
      <label className="m">Anno
        <select value={anno} onChange={(e) => { const n = Number(e.target.value); setAnno(n); setD(scritti(n)); }}>
          {[questo, questo + 1].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <div className="r">
        <label className="m">Obiettivo di ogni mese (€)<input inputMode="decimal" placeholder="Nessuno" value={d.mensile} onChange={(e) => setD({ ...d, mensile: e.target.value })} /></label>
        <label className="m">Obiettivo dell’anno (€)<input inputMode="decimal" placeholder="Nessuno" value={d.annuale} onChange={(e) => setD({ ...d, annuale: e.target.value })} /></label>
      </div>
      <button className="b" disabled={attesa || !valido(d.mensile) || !valido(d.annuale)} onClick={salva}>Salva obiettivi</button>
      <p className="m" style={{ margin: '6px 0 0' }}>Importi senza IVA. Lascia vuoto un campo per non avere quell’obiettivo.</p>
    </div>
  );
}
