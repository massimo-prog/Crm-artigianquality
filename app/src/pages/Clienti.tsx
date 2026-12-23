import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { data, giorniFa, giornoVicino, luogo, perc } from '../lib/formato';
import { DatiCliente, Ritardo } from '../lib/DatiCliente';
import { ProssimoPasso } from '../lib/ProssimoPasso';
import { numero } from '../lib/ordini';
import { usaAgenti } from '../lib/usaAgenti';
import type { Cliente, ClienteElenco, Messaggio, Profilo } from '../lib/tipi';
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

  async function esegui(fn: string, args: Record<string, unknown>, ok: string): Promise<boolean> {
    const { error } = await sb().rpc(fn, args);
    setMsg(error ? { e: true, t: testoErrore(error) } : { t: ok });
    await carica();
    return !error;
  }

  async function nuovoOrdine(c: Cliente) {
    const { data: id, error } = await sb().rpc('nuovo_ordine', { p_cliente: c.id });
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    onOrdine(id as number);
  }

  function cambiaAgente(c: Cliente, agente: string) {
    const nome = agenti.find((a) => a.id === agente)?.nome;
    if (!window.confirm(`Passare ${c.ragione_sociale} a ${nome}? Passano anche le sue opportunità aperte.`)) return;
    esegui('cambia_agente_cliente', { p_cliente: c.id, p_agente: agente }, `${c.ragione_sociale} è ora di ${nome}.`);
  }

  if (aperto !== null) {
    return <SchedaCliente id={aperto} profilo={profilo} onOrdine={onOrdine} onIndietro={(m) => { setAperto(null); setMsg(m ?? null); carica(); }} />;
  }

  return (
    <>
      <p className="m">Un cliente nasce da un’opportunità vinta e resta del suo agente, anche con sedi fuori zona.</p>
      <input type="search" placeholder="Cerca per ragione sociale o partita IVA" value={cerca} onChange={(e) => setCerca(e.target.value)} />
      <label className="m">
        Ordina per
        <select style={{ marginTop: 2 }} value={ordina} onChange={(e) => setOrdina(e.target.value as Ordinamento)}>
          {Object.entries(ORDINAMENTI).map(([k, [nome]]) => <option key={k} value={k}>{nome}</option>)}
        </select>
      </label>
      <details className="filtri">
        <summary className="m">Filtra per ordini{nFiltri > 0 && ` (${nFiltri} ${nFiltri === 1 ? 'attivo' : 'attivi'})`}</summary>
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
      {clienti.map((c) => (
        <div className="c" key={c.id}>
          <b>{c.ragione_sociale}</b>
          <div className="m">Partita IVA {c.partita_iva} · cliente dal {data(c.acquisito_il)}</div>
          {c.sconto_max != null && (
            <div className="chips">
              <span className="chip">Sconto approvato fino al {perc(c.sconto_max)}</span>
              {admin && <button className="chip off" onClick={() => {
                if (window.confirm(`Togliere lo sconto approvato a ${c.ragione_sociale}? Le righe già scritte nelle bozze lo conservano.`)) esegui('togli_sconto_cliente', { p_cliente: c.id }, `Sconto tolto a ${c.ragione_sociale}.`);
              }}>Togli</button>}
            </div>
          )}
          <DatiCliente c={c} />
          {c.da_risentire && <Ritardo c={c} />}
          {[...c.sedi_cliente].sort((a, b) => Number(b.principale) - Number(a.principale) || a.id - b.id).map((s) => (
            <div className="passo" key={s.id}>
              {s.nome} {s.principale && c.sedi_cliente.length > 1 && <span className="chip">principale</span>}
              <div className="m">{luogo(s)}</div>
            </div>
          ))}
          {c.n_azioni > 0 && <div className="m" style={{ marginTop: 6 }}>{c.n_azioni} {c.n_azioni === 1 ? 'azione' : 'azioni'}, ultima il {data(c.ultima_azione)}</div>}
          <div className="r" style={{ marginTop: 8 }}>
            <button className="b" onClick={() => nuovoOrdine(c)}>Nuovo ordine</button>
            <button className="b sec" onClick={() => { setMsg(null); setAperto(c.id); }}>Telefonate e visite</button>
          </div>
          <ProssimoPasso
            p={c}
            titolo="Fissa quando risentirlo"
            onSalva={(p) => esegui('promemoria_cliente', { p_cliente: c.id, p_quando: p.quando, p_testo: p.testo }, `${c.ragione_sociale} è in Agenda: ${giornoVicino(p.quando)}.`)}
            onTogli={() => esegui('togli_promemoria', { p_id: c.promemoria_id }, `Promemoria di ${c.ragione_sociale} tolto.`)}
          />
          {admin && (
            <label className="m" style={{ marginTop: 8 }}>
              Agente
              <select style={{ margin: '2px 0 0' }} value={c.agente_id} onChange={(e) => cambiaAgente(c, e.target.value)}>
                {!agenti.some((a) => a.id === c.agente_id) && <option value={c.agente_id}>Agente disattivato</option>}
                {agenti.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
              </select>
            </label>
          )}
          <ModificaCliente c={c} onSalva={(d) => esegui('modifica_cliente', { p_cliente: c.id, p_dati: d }, `Dati di ${d.ragione_sociale.trim()} aggiornati.`)} />
          <NuovaSede onSalva={(d) => esegui('aggiungi_sede', { p_cliente: c.id, p_dati: d }, `Sede aggiunta a ${c.ragione_sociale}.`)} />
          {!admin && <ChiediCambio onInvia={(m) => esegui('richiedi_cambio_agente', { p_cliente: c.id, p_motivo: m }, 'Richiesta inviata all’amministratore.')} />}
        </div>
      ))}
      {totale !== null && clienti.length < totale && (
        <button className="b sec" onClick={() => carica(clienti.length)}>Mostra altri ({totale - clienti.length})</button>
      )}
    </>
  );
}

interface DatiModifica {
  ragione_sociale: string;
  partita_iva: string;
  sedi: (typeof SEDE_VUOTA & { id: number })[];
}

/** Correzione dei dati del cliente e delle sue sedi, tutto con un solo salvataggio. */
function ModificaCliente({ c, onSalva }: { c: Cliente; onSalva: (d: DatiModifica) => Promise<boolean> }) {
  const attuali = (): DatiModifica => ({
    ragione_sociale: c.ragione_sociale,
    partita_iva: c.partita_iva,
    sedi: [...c.sedi_cliente].sort((a, b) => Number(b.principale) - Number(a.principale) || a.id - b.id).map((s) => ({
      id: s.id, nome: s.nome, indirizzo: s.indirizzo ?? '', cap: s.cap, comune: s.comune ?? '', provincia: s.provincia ?? '',
    })),
  });
  const [d, setD] = useState<DatiModifica | null>(null);
  const [errore, setErrore] = useState(false);
  const sede = (i: number, k: keyof typeof SEDE_VUOTA) => ({
    value: d!.sedi[i][k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setD({ ...d!, sedi: d!.sedi.map((s, j) => (j === i ? { ...s, [k]: e.target.value } : s)) }),
  });
  const valido = !!d && !!d.ragione_sociale.trim() && !!d.partita_iva.trim() && d.sedi.every((s) => /^\d{5}$/.test(s.cap.trim()));
  return (
    <details style={{ marginTop: 8 }} open={d !== null} onToggle={(e) => { setErrore(false); if (!e.currentTarget.open) setD(null); else if (!d) setD(attuali()); }}>
      <summary className="m">Modifica i dati</summary>
      {d && (
        <>
          <label className="m">Ragione sociale<input value={d.ragione_sociale} onChange={(e) => setD({ ...d, ragione_sociale: e.target.value })} /></label>
          <label className="m">Partita IVA<input inputMode="numeric" value={d.partita_iva} onChange={(e) => setD({ ...d, partita_iva: e.target.value })} /></label>
          {d.sedi.map((s, i) => (
            <div key={s.id}>
              <label className="m">{d.sedi.length > 1 ? `Sede ${i + 1}` : 'Sede'}<input {...sede(i, 'nome')} /></label>
              <label className="m">Indirizzo<input {...sede(i, 'indirizzo')} /></label>
              <div className="r">
                <label className="m">CAP<input inputMode="numeric" maxLength={5} {...sede(i, 'cap')} /></label>
                <label className="m">Comune<input {...sede(i, 'comune')} /></label>
                <label className="m">Prov.<input maxLength={2} {...sede(i, 'provincia')} /></label>
              </div>
            </div>
          ))}
          <p className="m">Le bozze d’ordine si aggiornano. Gli ordini già inviati restano com’erano.</p>
          {errore && <p className="msg er">Non salvato: il motivo è scritto in alto nella pagina.</p>}
          <button className="b" disabled={!valido} onClick={async () => { if (await onSalva(d)) setD(null); else setErrore(true); }}>Salva i dati</button>
        </>
      )}
    </details>
  );
}

const SEDE_VUOTA = { nome: '', indirizzo: '', cap: '', comune: '', provincia: '' };

function NuovaSede({ onSalva }: { onSalva: (d: typeof SEDE_VUOTA) => Promise<boolean> }) {
  const [d, setD] = useState(SEDE_VUOTA);
  const [aperto, setAperto] = useState(false);
  const campo = (k: keyof typeof d) => ({ value: d[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value }) });
  return (
    <details style={{ marginTop: 8 }} open={aperto} onToggle={(e) => setAperto(e.currentTarget.open)}>
      <summary className="m">Aggiungi una sede</summary>
      <input placeholder="Nome della sede (facoltativo)" {...campo('nome')} />
      <input placeholder="Indirizzo" {...campo('indirizzo')} />
      <div className="r">
        <input placeholder="CAP" inputMode="numeric" maxLength={5} {...campo('cap')} />
        <input placeholder="Comune" {...campo('comune')} />
        <input placeholder="Prov." maxLength={2} {...campo('provincia')} />
      </div>
      <button className="b" disabled={!/^\d{5}$/.test(d.cap.trim())} onClick={async () => { if (await onSalva(d)) { setD(SEDE_VUOTA); setAperto(false); } }}>Salva sede</button>
    </details>
  );
}

function ChiediCambio({ onInvia }: { onInvia: (motivo: string) => Promise<boolean> }) {
  const [motivo, setMotivo] = useState('');
  const [aperto, setAperto] = useState(false);
  return (
    <details style={{ marginTop: 8 }} open={aperto} onToggle={(e) => setAperto(e.currentTarget.open)}>
      <summary className="m">Chiedi di passarlo a un altro agente</summary>
      <textarea rows={2} placeholder="Motivo, e a chi vorresti passarlo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <button className="b" disabled={!motivo.trim()} onClick={async () => { if (await onInvia(motivo)) { setMotivo(''); setAperto(false); } }}>Invia richiesta</button>
    </details>
  );
}
