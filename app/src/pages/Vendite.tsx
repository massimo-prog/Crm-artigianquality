import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { BarraValore } from '../lib/BarraValore';
import { Fascetta } from '../lib/Linea';
import { euro2, kg, quanti } from '../lib/formato';
import { nomeBreve } from '../lib/linee';
import { inizio, SceltaPeriodo, type Periodo } from '../lib/SceltaPeriodo';
import { usaAgenti } from '../lib/usaAgenti';
import type { Messaggio, Profilo, VenditeProdotti, ZonaVendite } from '../lib/tipi';
import { Campioni } from './Campioni';
import { Provvigioni } from './Provvigioni';

/**
 * Cosa si vende: prodotti e campioni. L'agente qui trova anche le sue provvigioni;
 * l'amministratore le vede in Agenti, insieme a fatturato e obiettivi di ciascuno.
 */
export function Vendite({ profilo, onOrdine }: { profilo: Profilo; onOrdine: (id: number) => void }) {
  const admin = profilo.ruolo === 'amministratore';
  const agenti = usaAgenti(admin);
  const [vista, setVista] = useState<'prodotti' | 'campioni' | 'provvigioni'>('prodotti');
  return (
    <>
      <div className="seg" role="group" aria-label="Vendite">
        <button className={vista === 'prodotti' ? 'on' : ''} aria-pressed={vista === 'prodotti'} onClick={() => setVista('prodotti')}>Prodotti</button>
        <button className={vista === 'campioni' ? 'on' : ''} aria-pressed={vista === 'campioni'} onClick={() => setVista('campioni')}>Campioni</button>
        {!admin && <button className={vista === 'provvigioni' ? 'on' : ''} aria-pressed={vista === 'provvigioni'} onClick={() => setVista('provvigioni')}>Provvigioni</button>}
      </div>
      {vista === 'prodotti' && <VendutoPerProdotto agenti={agenti} />}
      {vista === 'campioni' && <Campioni profilo={profilo} agenti={agenti} onOrdine={onOrdine} />}
      {vista === 'provvigioni' && !admin && <Provvigioni admin={false} onOrdine={onOrdine} />}
    </>
  );
}

export function SceltaAgente({ agenti, agente, onCambia }: { agenti: Profilo[]; agente: string; onCambia: (id: string) => void }) {
  if (agenti.length === 0) return null;
  return (
    <label className="m">
      Agente
      <select style={{ marginTop: 2 }} value={agente} onChange={(e) => onCambia(e.target.value)}>
        <option value="">Tutti gli agenti</option>
        {agenti.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
      </select>
    </label>
  );
}

const nomeZona = (z: string) => z || 'Zona non indicata';

/** Quali prodotti e formati si vendono in ogni provincia. Senza elenco di agenti si vedono solo le proprie vendite. */
export function VendutoPerProdotto({ agenti }: { agenti: Profilo[] }) {
  const [periodo, setPeriodo] = useState<Periodo>(90);
  const [agente, setAgente] = useState('');
  /** Nullo: tutte. Vuota: le sedi senza provincia. */
  const [provincia, setProvincia] = useState<string | null>(null);
  const [d, setD] = useState<VenditeProdotti | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const giro = useRef(0);

  const carica = useCallback(async () => {
    const mio = ++giro.current;
    const { data, error } = await sb().rpc('vendite_prodotti', { p_agente: agente || null, p_dal: inizio(periodo), p_provincia: provincia });
    if (mio !== giro.current) return; // nel frattempo è cambiata la scelta
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setMsg(null);
    setD(data as VenditeProdotti);
  }, [agente, periodo, provincia]);
  useEffect(() => {
    carica();
  }, [carica]);

  const zone = d && (provincia === null ? d.province : d.comuni);
  const massimo = Math.max(0, ...(d?.prodotti ?? []).map((p) => Number(p.kg)));
  return (
    <>
      <div className="r">
        <SceltaPeriodo periodo={periodo} onCambia={setPeriodo} />
        <SceltaAgente agenti={agenti} agente={agente} onCambia={setAgente} />
      </div>
      <label className="m">
        Provincia
        <select style={{ marginTop: 2 }} value={provincia ?? '*'} onChange={(e) => setProvincia(e.target.value === '*' ? null : e.target.value)}>
          <option value="*">Tutte le province</option>
          {provincia !== null && !d?.province.some((z) => z.zona === provincia) && <option value={provincia}>{nomeZona(provincia)}</option>}
          {[...(d?.province ?? [])].sort((a, b) => a.zona.localeCompare(b.zona)).map((z) => <option key={z.zona} value={z.zona}>{nomeZona(z.zona)}</option>)}
        </select>
      </label>
      <Msg m={msg} />
      {!d || !zone ? !msg && <p className="m">Caricamento…</p> : d.prodotti.length === 0 ? (
        <p className="m">Nessun ordine inviato con queste scelte. Le vendite compaiono qui appena parte un ordine.</p>
      ) : (
        <>
          <div className="c">
            <b>Prodotti più venduti</b>
            {d.prodotti.map((p) => (
              <div className="passo" key={p.nome}>
                <BarraValore nome={<><Fascetta nome={p.nome} />{p.nome}</>} valore={Number(p.kg)} testo={kg(p.kg)} massimo={massimo}>
                  {p.formati.map((f) => `${quanti(f.pezzi, 'pezzo', 'pezzi')} da ${kg(f.peso_kg)}`).join(', ')}
                  {` · ${quanti(p.clienti, 'cliente', 'clienti')} · ${euro2(p.importo)}`}
                </BarraValore>
              </div>
            ))}
            {d.non_venduti.length > 0 && <p className="m" style={{ marginBottom: 0 }}>Nessuna vendita: {d.non_venduti.map(nomeBreve).join(', ')}.</p>}
          </div>
          <div className="c">
            <b>{provincia === null ? 'Per provincia' : `Comuni, ${nomeZona(provincia)}`}</b>
            <Zone zone={zone} onScegli={provincia === null ? (z) => { setProvincia(z); window.scrollTo(0, 0); } : undefined} />
          </div>
          <p className="m">Ordini inviati, per sede di consegna. Kg e importi sono stimati sul peso nominale, senza IVA: non coincidono con il fatturato.</p>
        </>
      )}
    </>
  );
}

function Zone({ zone, onScegli }: { zone: ZonaVendite[]; onScegli?: (z: string) => void }) {
  const massimo = Math.max(0, ...zone.map((z) => Number(z.kg)));
  return zone.map((z) => {
    const riga = (
      <BarraValore nome={nomeZona(z.zona)} valore={Number(z.kg)} testo={kg(z.kg)} massimo={massimo}>
        {z.migliori.map((p) => `${nomeBreve(p.nome)} ${kg(p.kg)}`).join(', ')} · {quanti(z.clienti, 'cliente', 'clienti')}
      </BarraValore>
    );
    return (
      <div className="passo" key={z.zona}>
        {onScegli ? <button className="apri" onClick={() => onScegli(z.zona)}>{riga}<span className="vedi">Vedi prodotti e comuni</span></button> : riga}
      </div>
    );
  });
}
