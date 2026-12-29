import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { data, giornoVicino, luogo, maiuscola, oggi } from '../lib/formato';
import { usaTipologie } from '../lib/usaTipologie';
import { usaAgenti } from '../lib/usaAgenti';
import { NOMI_STATO, vende, type Messaggio, type Opportunita as Opp, type Profilo } from '../lib/tipi';
import { NuovaOpportunita } from './NuovaOpportunita';
import { ImportaElenco } from './ImportaElenco';
import { SchedaOpportunita } from './SchedaOpportunita';

const PAGINA = 50;
type Vista = 'mie' | 'libere' | 'chiuse' | 'sub' | 'assegnate' | 'scoperte' | 'vinte' | 'perse';

const VISTE_AGENTE: [Vista, string][] = [['mie', 'Le mie'], ['libere', 'Libere in zona'], ['chiuse', 'Chiuse']];
const VISTE_ADMIN: [Vista, string][] = [
  ['libere', 'Nuove'], ['assegnate', 'Assegnate'], ['vinte', 'Vinte'], ['perse', 'Perse'], ['scoperte', 'Zone scoperte'],
];

/** Elenco delle opportunità. La Row Level Security decide quali righe arrivano a chi. */
export function Opportunita({ profilo, haSub, onOrdine }: { profilo: Profilo; haSub: boolean; onOrdine: (id: number) => void }) {
  const admin = profilo.ruolo === 'amministratore';
  const agenti = usaAgenti(admin);
  const viste: [Vista, string][] = admin ? VISTE_ADMIN : haSub ? [...VISTE_AGENTE, ['sub', 'Sub-agenti']] : VISTE_AGENTE;
  const [vista, setVista] = useState<Vista>(viste[0][0]);
  const [agente, setAgente] = useState('');
  const categorie = usaTipologie(true);
  const [categoria, setCategoria] = useState('');
  const [cerca, setCerca] = useState('');
  const [righe, setRighe] = useState<Opp[]>([]);
  const [totale, setTotale] = useState<number | null>(null);
  const [libere, setLibere] = useState(0);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [aperta, setAperta] = useState<number | null>(null);
  const giro = useRef(0);

  const carica = useCallback(async (da = 0) => {
    const mio = ++giro.current;
    let q = sb().from('opportunita_elenco').select('*', { count: 'exact' });
    if (vista === 'mie') q = q.eq('stato', 'assegnata').eq('agente_id', profilo.id);
    if (vista === 'libere') q = q.eq('stato', 'nuova');
    if (vista === 'scoperte') q = q.eq('stato', 'nuova').eq('zona_coperta', false);
    if (vista === 'chiuse') q = q.in('stato', ['vinta', 'persa']);
    if (vista === 'sub') q = q.eq('stato', 'assegnata').neq('agente_id', profilo.id);
    if (vista === 'assegnate') q = q.eq('stato', 'assegnata');
    if (vista === 'vinte') q = q.eq('stato', 'vinta');
    if (vista === 'perse') q = q.eq('stato', 'persa');
    if (admin && agente && vista !== 'libere' && vista !== 'scoperte') q = q.eq('agente_id', agente);
    if (categoria) q = q.eq('tipologia', categoria);
    const t = cerca.replace(/[^\p{L}\p{N}' ]/gu, ' ').trim();
    if (t) q = q.or(`nome.ilike.*${t}*,comune.ilike.*${t}*,cap.like.${t}*`);
    const [r, l] = await Promise.all([
      q.order('creata_il', { ascending: false }).order('id', { ascending: false }).range(da, da + PAGINA - 1),
      sb().from('opportunita').select('id', { count: 'exact', head: true }).eq('stato', 'nuova'),
    ]);
    if (mio !== giro.current) return; // nel frattempo è partita un'altra ricerca
    if (r.error) return setMsg({ e: true, t: testoErrore(r.error) });
    setRighe((prima) => (da ? [...prima, ...(r.data as Opp[])] : (r.data as Opp[])));
    setTotale(r.count ?? 0);
    setLibere(l.count ?? 0);
  }, [vista, agente, categoria, cerca, admin, profilo.id]);

  useEffect(() => {
    const attesa = setTimeout(() => carica(), cerca ? 300 : 0);
    return () => clearTimeout(attesa);
  }, [carica, cerca]);

  // Tornando all'app si vedono subito le opportunità nuove o già prese da altri.
  useEffect(() => {
    const f = () => document.visibilityState === 'visible' && carica();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [carica]);

  function vai(v: Vista) {
    setMsg(null);
    setTotale(null);
    setRighe([]);
    setVista(v);
  }

  async function prendi(o: Opp) {
    const { error } = await sb().rpc('prendi_opportunita', { p_id: o.id });
    setMsg(error ? { e: true, t: testoErrore(error) } : { t: `${o.nome} è tua.` });
    if (error) carica();
    else setAperta(o.id);
  }

  if (aperta !== null) {
    return (
      <SchedaOpportunita
        id={aperta}
        profilo={profilo}
        agenti={agenti}
        avviso={msg}
        onOrdine={onOrdine}
        onIndietro={(m) => { setAperta(null); setMsg(m ?? null); carica(); }}
      />
    );
  }

  return (
    <>
      <NuovaOpportunita
        profilo={profilo}
        agenti={agenti}
        onCreata={(id, m) => { setMsg(m); if (id !== null) setAperta(id); }}
      />
      {admin && <ImportaElenco onFatto={() => (vista === 'libere' ? carica() : vai('libere'))} />}
      <div className="seg" role="group" aria-label="Quali opportunità">
        {viste.map(([k, n]) => (
          <button key={k} className={vista === k ? 'on' : ''} aria-pressed={vista === k} onClick={() => vai(k)}>
            {n}{k === 'libere' && libere > 0 ? ` (${libere})` : ''}
          </button>
        ))}
      </div>
      {admin && vista !== 'libere' && vista !== 'scoperte' && (
        <select aria-label="Agente" value={agente} onChange={(e) => setAgente(e.target.value)}>
          <option value="">Tutti gli agenti</option>
          {agenti.map((a) => <option key={a.id} value={a.id}>{a.id === profilo.id ? `${a.nome} (io)` : a.nome}</option>)}
        </select>
      )}
      <select aria-label="Categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
        <option value="">Tutte le categorie</option>
        {categorie.map((t) => <option key={t} value={t}>{maiuscola(t)}</option>)}
      </select>
      <input type="search" placeholder="Cerca per nome, comune o CAP" value={cerca} onChange={(e) => setCerca(e.target.value)} />
      <Msg m={msg} />
      <p className="m">{totale === null ? 'Caricamento…' : totale === 0 ? vuoto(vista, !!(cerca.trim() || categoria)) : totale === 1 ? '1 opportunità' : `${totale} opportunità`}</p>
      {righe.map((o) => (
        <div className="c" key={o.id}>
          <button className="apri" onClick={() => { setMsg(null); setAperta(o.id); }}>
            <span className="row">
              <b>{o.nome}</b>
              <span className={`chip st-${o.stato}`}>{NOMI_STATO[o.stato]}</span>
            </span>
            <span className="m">{maiuscola(o.tipologia)} · {luogo({ cap: o.cap, comune: o.comune, provincia: o.provincia })}</span>
            {(admin || vista === 'sub') && o.agente_nome && <span className="m">Agente: {o.agente_nome}</span>}
            {admin && o.stato === 'nuova' && !o.zona_coperta && <span className="tag">Nessun agente copre questa zona</span>}
            {o.provenienza && <span className="m">Da: {o.provenienza}</span>}
            {o.stato !== 'nuova' && (
              <span className="m">
                {o.n_azioni === 0 ? 'Nessuna azione registrata' : `${o.n_azioni} ${o.n_azioni === 1 ? 'azione' : 'azioni'}, ultima il ${data(o.ultima_azione)}`}
              </span>
            )}
            {o.passo_il && <span className={o.passo_il < oggi() ? 'tag' : 'm'}>Prossimo passo: {giornoVicino(o.passo_il)}, {o.passo}</span>}
          </button>
          {o.stato === 'nuova' && vende(profilo) && (
            <button className="b" style={{ marginTop: 8 }} onClick={() => prendi(o)}>La prendo io</button>
          )}
        </div>
      ))}
      {totale !== null && righe.length < totale && (
        <button className="b sec" onClick={() => carica(righe.length)}>Mostra altre ({totale - righe.length})</button>
      )}
    </>
  );
}

function vuoto(v: Vista, filtrate: boolean): string {
  if (filtrate) return 'Nessun risultato.';
  if (v === 'mie') return 'Non hai opportunità aperte. Inseriscine una o prendine una tra le libere.';
  if (v === 'libere') return 'Nessuna opportunità libera in questo momento.';
  return 'Nessuna opportunità.';
}
