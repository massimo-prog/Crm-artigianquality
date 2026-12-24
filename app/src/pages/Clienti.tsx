import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { data, euro2, giorni, giorniFa, giornoVicino, luogo, oggi } from '../lib/formato';
import { Ritardo } from '../lib/DatiCliente';
import { numero } from '../lib/ordini';
import { usaAgenti } from '../lib/usaAgenti';
import type { ClienteElenco, Messaggio, Profilo } from '../lib/tipi';
import { SchedaCliente } from './SchedaCliente';

const PAGINA = 50;

/** Ordinamenti: colonna di clienti_elenco e verso. Chi non ha il dato resta in fondo. */
const ORDINAMENTI = {
  nome: ['Nome', 'ragione_sociale', true],
  recenti: ['Ultimo ordine, dal più recente', 'ultimo_ordine', false],
  fermi: ['Ultimo ordine, dal più lontano', 'ultimo_ordine', true],
  medio: ['Ordine medio, dal più alto', 'ordine_medio', false],
  spesso: ['Riacquisto, dal più frequente', 'giorni_riacquisto', true],
  raro: ['Riacquisto, dal meno frequente', 'giorni_riacquisto', false],
} as const;
type Ordinamento = keyof typeof ORDINAMENTI;

const FILTRI_VUOTI = { agente: '', ordini: '', fermoDa: '', medioDa: '', medioA: '', riacquistoDa: '', riacquistoA: '' };

/** Legge un numero, anche con il punto delle migliaia ("1.500"). */
const leggi = (s: string) => numero(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s.trim()) ? s.replaceAll('.', '') : s);

/** Clienti acquisiti con un'opportunità vinta: restano al loro agente, con tutte le sedi. */
export function Clienti({ profilo, onOrdine }: { profilo: Profilo; onOrdine: (id: number) => void }) {
  const admin = profilo.ruolo === 'amministratore';
  const agenti = usaAgenti(admin);
  const [clienti, setClienti] = useState<ClienteElenco[]>([]);
  const [totale, setTotale] = useState<number | null>(null);
  const [cerca, setCerca] = useState('');
  const [ordina, setOrdina] = useState<Ordinamento>('nome');
  const [filtri, setFiltri] = useState(FILTRI_VUOTI);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [aperto, setAperto] = useState<number | null>(null);
  const giro = useRef(0);
  const nFiltri = Object.values(filtri).filter((v) => v.trim()).length;
  const { agente: _, ordini: __, ...numerici } = filtri;
  const illeggibile = Object.values(numerici).some((v) => v.trim() && Number.isNaN(leggi(v)));

  const carica = useCallback(async (da = 0) => {
    const mio = ++giro.current;
    let q = sb().from('clienti_elenco').select('*, sedi_cliente(*)', { count: 'exact' });
    const t = cerca.replace(/[^\p{L}\p{N}' ]/gu, ' ').trim();
    if (t) q = q.or(`ragione_sociale.ilike.*${t}*,partita_iva.like.${t}*`);
    if (filtri.agente) q = q.eq('agente_id', filtri.agente);
    if (filtri.ordini === 'mai') q = q.eq('n_ordini', 0);
    if (filtri.ordini === 'uno') q = q.eq('n_ordini', 1);
    if (filtri.ordini === 'piu') q = q.gte('n_ordini', 2);
    if (filtri.ordini === 'ritardo') q = q.eq('da_risentire', true);
    const n = (s: string) => { const v = leggi(s); return Number.isNaN(v) ? null : v; };
    const fermoDa = n(filtri.fermoDa), medioDa = n(filtri.medioDa), medioA = n(filtri.medioA);
    const riacquistoDa = n(filtri.riacquistoDa), riacquistoA = n(filtri.riacquistoA);
    if (fermoDa !== null) q = q.lte('ultimo_ordine', giorniFa(Math.min(Math.round(fermoDa), 36500)));
    if (medioDa !== null) q = q.gte('ordine_medio', medioDa);
    if (medioA !== null) q = q.lte('ordine_medio', medioA);
    if (riacquistoDa !== null) q = q.gte('giorni_riacquisto', riacquistoDa);
    if (riacquistoA !== null) q = q.lte('giorni_riacquisto', riacquistoA);
    const [, colonna, ascending] = ORDINAMENTI[ordina];
    q = q.order(colonna, { ascending, nullsFirst: false });
    if (ordina !== 'nome') q = q.order('ragione_sociale');
    const { data: r, error, count } = await q.order('id').range(da, da + PAGINA - 1);
    if (mio !== giro.current) return; // nel frattempo è partita un'altra ricerca
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setClienti((prima) => (da ? [...prima, ...(r as ClienteElenco[])] : (r as ClienteElenco[])));
    setTotale(count ?? 0);
  }, [cerca, ordina, filtri]);

  useEffect(() => {
    const attesa = setTimeout(() => carica(), cerca || nFiltri ? 300 : 0);
    return () => clearTimeout(attesa);
  }, [carica, cerca, nFiltri]);

  const campo = (k: keyof typeof FILTRI_VUOTI) => ({
    value: filtri[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFiltri({ ...filtri, [k]: e.target.value }),
  });

  if (aperto !== null) {
    return <SchedaCliente id={aperto} profilo={profilo} onOrdine={onOrdine} onIndietro={(m) => { setAperto(null); setMsg(m ?? null); carica(); }} />;
  }

  return (
    <>
      <input type="search" placeholder="Cerca per ragione sociale o partita IVA" value={cerca} onChange={(e) => setCerca(e.target.value)} />
      <details className="filtri">
        <summary className="m">Ordina e filtra{nFiltri > 0 && ` (${nFiltri} ${nFiltri === 1 ? 'attivo' : 'attivi'})`}</summary>
        <label className="m">
          Ordina per
          <select style={{ marginTop: 2 }} value={ordina} onChange={(e) => setOrdina(e.target.value as Ordinamento)}>
            {Object.entries(ORDINAMENTI).map(([k, [nome]]) => <option key={k} value={k}>{nome}</option>)}
          </select>
        </label>
        {admin && (
          <label className="m">
            Agente
            <select {...campo('agente')}>
              <option value="">Tutti gli agenti</option>
              {agenti.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
            </select>
          </label>
        )}
        <label className="m">
          Ordini inviati
          <select {...campo('ordini')}>
            <option value="">Tutti i clienti</option>
            <option value="mai">Nessun ordine</option>
            <option value="uno">Un solo ordine</option>
            <option value="piu">Due o più ordini</option>
            <option value="ritardo">In ritardo, da risentire</option>
          </select>
        </label>
        <label className="m">Non ordina da almeno (giorni)<input inputMode="numeric" placeholder="es. 60" {...campo('fermoDa')} /></label>
        <div className="r">
          <label className="m">Ordine medio da €<input inputMode="decimal" {...campo('medioDa')} /></label>
          <label className="m">a €<input inputMode="decimal" {...campo('medioA')} /></label>
        </div>
        <div className="r">
          <label className="m">Riacquisto da (giorni)<input inputMode="numeric" {...campo('riacquistoDa')} /></label>
          <label className="m">a (giorni)<input inputMode="numeric" {...campo('riacquistoA')} /></label>
        </div>
        {illeggibile && <p className="msg er">Nei filtri scrivi solo numeri, ad esempio 1500 o 12,5.</p>}
        {nFiltri > 0 && <button className="b sec" onClick={() => setFiltri(FILTRI_VUOTI)}>Togli i filtri</button>}
      </details>
      <Msg m={msg} />
      <p className="m">{totale === null ? 'Caricamento…' : totale === 0 ? (nFiltri || cerca.trim() ? 'Nessun cliente con questi criteri.' : 'Nessun cliente.') : totale === 1 ? '1 cliente' : `${totale} clienti`}</p>
      {clienti.map((c) => {
        const sede = c.sedi_cliente.find((x) => x.principale) ?? c.sedi_cliente[0];
        const altre = c.sedi_cliente.length - 1;
        return (
          <div className="c" key={c.id}>
            <button className="apri" onClick={() => { setMsg(null); setAperto(c.id); }}>
              <b>{c.ragione_sociale}</b>
              {sede && <span className="m">{luogo({ cap: sede.cap, comune: sede.comune, provincia: sede.provincia })}{altre > 0 && ` e ${altre === 1 ? 'un’altra sede' : `altre ${altre} sedi`}`}</span>}
              {admin && c.agente_nome && <span className="m">Agente: {c.agente_nome}</span>}
              <span className="m">{c.n_ordini === 0 ? 'Nessun ordine inviato' : `Ultimo ordine il ${data(c.ultimo_ordine)}${dettaglio(c, ordina)}`}</span>
              {c.da_risentire && <Ritardo c={c} />}
              {c.passo_il && <span className={c.passo_il < oggi() ? 'tag' : 'm'}>Prossimo passo: {giornoVicino(c.passo_il)}, {c.passo}</span>}
            </button>
          </div>
        );
      })}
      {totale !== null && clienti.length < totale && (
        <button className="b sec" onClick={() => carica(clienti.length)}>Mostra altri ({totale - clienti.length})</button>
      )}
    </>
  );
}

/** Il dato per cui l'elenco è ordinato, se non è già scritto. */
function dettaglio(c: ClienteElenco, ordina: Ordinamento): string {
  if (ordina === 'medio' && c.ordine_medio !== null) return ` · in media ${euro2(c.ordine_medio)}`;
  if ((ordina === 'spesso' || ordina === 'raro') && c.giorni_riacquisto !== null) return ` · riordina ogni ${giorni(c.giorni_riacquisto)}`;
  return '';
}
