import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { inviaOrdine } from '../lib/funzioni';
import { Fascetta } from '../lib/Linea';
import { Msg } from '../lib/Msg';
import { dataOra, euro2, giorno, kg, luogo, nomeProdotto, oggi, perc } from '../lib/formato';
import { imponibile, importo, importoScritto, numero } from '../lib/ordini';
import { NOMI_STATO_ORDINE, type Config, type Messaggio, type Ordine, type Prodotto, type RigaOrdine, type Sede } from '../lib/tipi';

interface Evento { id: number; quando: string; testo: string; autore_nome: string | null }
interface InAttesa { id: number; tipo: string; motivo: string }

/** Un ordine: righe, consegna, invio all'ufficio ordini, spedizione e fattura, richieste e storico. */
export function SchedaOrdine({ id, admin, logistica, mioId, config, prodotti, onIndietro }: {
  id: number;
  admin: boolean;
  /** Corregge gli ordini inviati, senza riaprirli, e li segna spediti. */
  logistica: boolean;
  mioId: string;
  config: Config | null;
  prodotti: Prodotto[];
  onIndietro: (m?: Messaggio) => void;
}) {
  const [o, setO] = useState<Ordine | null>(null);
  const [righe, setRighe] = useState<RigaOrdine[]>([]);
  const [eventi, setEventi] = useState<Evento[]>([]);
  const [richieste, setRichieste] = useState<InAttesa[]>([]);
  const [sedi, setSedi] = useState<Sede[]>([]);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);
  const [inCorso, setInCorso] = useState(false);
  const [modifica, setModifica] = useState<number | null>(null);
  const [correzione, setCorrezione] = useState(false);
  // Sede e note scritte ma non ancora salvate: l'invio le salva da solo.
  const [consegna, setConsegna] = useState<DatiConsegna | null>(null);

  const tetto = Number(config?.tetto_sconto ?? 15);

  const carica = useCallback(async () => {
    const [r, l, e, q] = await Promise.all([
      sb().from('ordini_elenco').select('*').eq('id', id).maybeSingle<Ordine>(),
      sb().from('righe_ordine').select('*').eq('ordine_id', id).order('id'),
      sb().from('eventi_ordine').select('id, quando, testo, autore_nome').eq('ordine_id', id).order('id', { ascending: false }),
      sb().from('richieste').select('id, tipo, motivo').eq('ordine_id', id).eq('stato', 'in_attesa'),
    ]);
    const err = r.error ?? l.error ?? e.error ?? q.error;
    if (err) return setMsg({ e: true, t: testoErrore(err) });
    if (!r.data) return onIndietro({ e: true, t: 'Questo ordine non c’è più.' });
    setO(r.data);
    setRighe(l.data as RigaOrdine[]);
    setEventi(e.data as Evento[]);
    setRichieste(q.data as InAttesa[]);
    const s = logistica
      ? await sb().rpc('sedi_ordine', { p_id: id })
      : await sb().from('sedi_cliente').select('*').eq('cliente_id', r.data.cliente_id).order('id');
    setSedi((s.data ?? []) as Sede[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    window.scrollTo(0, 0);
    carica();
  }, [carica]);

  /** Chiama una funzione del database e ricarica l'ordine. */
  async function esegui(fn: string, args: Record<string, unknown>, ok: string): Promise<boolean> {
    setAttesa(true);
    const { error } = await sb().rpc(fn, args);
    setMsg(error ? { e: true, t: testoErrore(error) } : { t: ok });
    await carica();
    setAttesa(false);
    return !error;
  }

  const indietro = <button className="b sec auto" style={{ marginBottom: 10 }} onClick={() => onIndietro()}>‹ Ordini</button>;
  if (!o) return <>{indietro}<Msg m={msg} /><p className="m">Caricamento…</p></>;

  const bozza = o.stato === 'bozza';
  /** Righe, consegna e note si possono cambiare. */
  const aperto = bozza || (logistica && correzione && o.stato === 'inviato');
  const riaperto = bozza && o.n_invii > 0;
  const sconto = richieste.find((q) => q.tipo === 'sconto');
  const modificaChiesta = richieste.find((q) => q.tipo === 'modifica_ordine');
  const daApprovare = (r: RigaOrdine) => r.sconto > tetto && r.sconto > (r.sconto_approvato ?? 0);

  async function invia() {
    if (!window.confirm(`Inviare l’ordine di ${o!.ragione_sociale} all’ufficio ordini? Dopo l’invio non si modifica più.`)) return;
    setAttesa(true);
    setInCorso(true);
    try {
      if (consegna) {
        const { error } = await sb().rpc('modifica_ordine', { p_id: id, p_sede: consegna.sede, p_note: consegna.note });
        if (error) throw error;
        setConsegna(null);
      }
      const r = await inviaOrdine(id);
      setMsg({ t: `Ordine inviato a ${r.destinatario}${r.copia ? `, in copia ${r.copia}` : ''}.` });
      setModifica(null);
    } catch (e) {
      setMsg({ e: true, t: testoErrore(e) });
    }
    await carica();
    setInCorso(false);
    setAttesa(false);
    window.scrollTo(0, 0);
  }

  async function elimina() {
    if (!window.confirm('Eliminare questa bozza?')) return;
    const { error } = await sb().rpc('elimina_ordine', { p_id: id });
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    onIndietro({ t: 'Bozza eliminata.' });
  }

  return (
    <>
      {indietro}
      <Msg m={msg} />
      <div className="c">
        <div className="row"><span className="tot">{o.ragione_sociale}</span><span className="chip">{riaperto ? 'Riaperto' : NOMI_STATO_ORDINE[o.stato]}</span></div>
        <div className="m">Ordine n. {o.id} · Partita IVA {o.partita_iva}</div>
        {(admin || logistica || o.agente_id !== mioId) && o.agente_nome && <div className="m">Agente: {o.agente_nome}</div>}
        {!aperto && o.consegna && <div className="m">Consegna: {o.consegna}</div>}
        {!aperto && o.note && <div className="msg ok nota">{o.note}</div>}
        {riaperto && <div className="msg ok">Ordine riaperto: correggilo e invialo di nuovo. L’ufficio ordini riceverà un’email che sostituisce la precedente.</div>}
        {o.stato === 'inviato' && <div className="msg ok">Inviato il {dataOra(o.inviato_il)}{logistica ? '.' : ': non si modifica più.'}</div>}
        {o.stato === 'spedito' && <div className="msg ok">Spedito il {dataOra(o.spedito_il)}. Manca il valore della fattura.</div>}
        {o.fattura_imponibile !== null && (
          <div className="msg ok">
            Spedito il {dataOra(o.spedito_il)}.<br />
            Fattura del {giorno(o.fattura_data)}: <b>{euro2(o.fattura_imponibile)}</b> senza IVA{o.fattura_totale !== null && `, ${euro2(o.fattura_totale)} con IVA`}.
          </div>
        )}
      </div>

      <div className="c">
        <b>Prodotti</b>
        {righe.length === 0 && <p className="m">Nessun prodotto: aggiungi la prima riga qui sotto.</p>}
        {righe.map((r) => (
          <div className="passo" key={r.id}>
            <div className="row"><span><Fascetta nome={r.nome} />{nomeProdotto(r)}</span><b>{euro2(r.imponibile)}</b></div>
            <div className="m">{r.pezzi} pz · {kg(r.pezzi * r.peso_kg)} · {euro2(r.prezzo_kg)}/kg{r.sconto > 0 ? ` · sconto ${perc(r.sconto)}` : ''}</div>
            {r.nota && modifica !== r.id && <div className="nota">{r.nota}</div>}
            {bozza && daApprovare(r) && <div className="tag">Sconto oltre il {perc(tetto)}: da approvare</div>}
            {aperto && modifica !== r.id && (
              <div className="chips">
                <button className="chip" disabled={attesa} onClick={() => setModifica(r.id)}>Modifica</button>
                <button className="chip off" disabled={attesa} onClick={() => esegui('togli_riga', { p_ordine: id, p_riga: r.id }, 'Riga tolta.')}>Togli</button>
              </div>
            )}
            {modifica === r.id && (
              <ModuloRiga
                prodotti={prodotti}
                riga={r}
                attesa={attesa}
                onAnnulla={() => setModifica(null)}
                onSalva={async (d) => {
                  const ok = await esegui('salva_riga', { p_ordine: id, p_riga: r.id, ...d }, 'Riga aggiornata.');
                  if (ok) setModifica(null);
                  return ok;
                }}
              />
            )}
          </div>
        ))}
        {righe.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <div className="row tot"><span>Imponibile stimato</span><span>{euro2(o.totale)}</span></div>
            <div className="m">{kg(o.kg)} stimati, IVA esclusa. Il peso esatto sarà quello della fattura.</div>
          </div>
        )}
      </div>

      {aperto && modifica === null && (
        <div className="c">
          <b>Aggiungi un prodotto</b>
          <ModuloRiga prodotti={prodotti} attesa={attesa} onSalva={(d) => esegui('salva_riga', { p_ordine: id, p_riga: null, ...d }, 'Riga aggiunta.')} />
        </div>
      )}

      {aperto && (
        <Consegna
          o={o}
          sedi={sedi}
          d={consegna}
          cambia={setConsegna}
          attesa={attesa}
          onSalva={async (d) => { if (await esegui('modifica_ordine', { p_id: id, p_sede: d.sede, p_note: d.note }, 'Consegna e note salvate.')) setConsegna(null); }}
        />
      )}

      {bozza && !admin && o.sconti_da_approvare > 0 && (
        <div className="c">
          <b>Sconto da approvare</b>
          <p className="m">
            {sconto
              ? `Richiesta in attesa dell’amministratore: “${sconto.motivo}”. Se hai cambiato le righe, inviala di nuovo.`
              : `Oltre il ${perc(tetto)} serve l’approvazione dell’amministratore: fino ad allora l’ordine non si può inviare.`}
          </p>
          <Motivo testo="Perché serve questo sconto?" pulsante={sconto ? 'Aggiorna la richiesta' : 'Chiedi l’approvazione'} attesa={attesa}
            onInvia={(m) => esegui('richiedi_sconto', { p_ordine: id, p_motivo: m }, 'Richiesta inviata all’amministratore.')} />
        </div>
      )}

      {bozza && (
        <div className="c">
          {admin && o.sconti_da_approvare > 0 && <p className="tag">Inviando approvi anche gli sconti oltre il {perc(tetto)}.</p>}
          <button className="b" disabled={attesa || righe.length === 0 || modifica !== null || (!admin && o.sconti_da_approvare > 0)} onClick={invia}>
            {inCorso ? 'Invio in corso…' : riaperto ? 'Invia l’ordine modificato' : 'Invia ordine'}
          </button>
          {o.n_invii === 0 && <button className="b sec" style={{ marginTop: 8 }} disabled={attesa} onClick={elimina}>Elimina bozza</button>}
        </div>
      )}

      {logistica && o.stato === 'inviato' && (
        <div className="c">
          {modificaChiesta && <div className="msg er nota" style={{ marginTop: 0 }}><b>L’agente ha chiesto una modifica:</b> {modificaChiesta.motivo}</div>}
          {correzione ? (
            <>
              <p className="m" style={{ marginTop: 0 }}>Ogni correzione è già salvata e resta nello storico, dove la vede anche l’agente.</p>
              <button className="b" disabled={attesa || modifica !== null || consegna !== null} onClick={() => { setCorrezione(false); setMsg(null); window.scrollTo(0, 0); }}>Fine correzioni</button>
              {consegna !== null && <p className="tag">Prima salva consegna e note.</p>}
            </>
          ) : <button className="b sec" disabled={attesa} onClick={() => { setMsg(null); setCorrezione(true); }}>Correggi l’ordine</button>}
        </div>
      )}

      {(admin || logistica) && !aperto && (
        <Fattura
          key={`${o.stato} ${o.fattura_imponibile} ${o.fattura_totale} ${o.fattura_data}`}
          o={o}
          attesa={attesa}
          modificaChiesta={modificaChiesta?.motivo}
          onSalva={async (d) => {
            if (await esegui('registra_fattura', { p_id: id, ...d }, o.stato === 'fatturato' ? 'Fattura corretta.' : 'Ordine spedito e fatturato.')) window.scrollTo(0, 0);
          }}
          onAnnulla={async () => {
            if (await esegui('annulla_spedizione', { p_id: id }, 'Spedizione annullata: l’ordine è di nuovo da spedire.')) window.scrollTo(0, 0);
          }}
        />
      )}

      {!logistica && (o.stato === 'inviato' || o.stato === 'spedito') && (
        <div className="c">
          {modificaChiesta && <div className="msg er nota"><b>Modifica chiesta:</b> {modificaChiesta.motivo}</div>}
          {admin ? (
            <>
              <button className="b sec" disabled={attesa} onClick={() => {
                if (window.confirm('Riaprire l’ordine? Andrà corretto e inviato di nuovo all’ufficio ordini.')) esegui('riapri_ordine', { p_id: id }, 'Ordine riaperto: ora si può modificare.');
              }}>Riapri per modificarlo</button>
            </>
          ) : modificaChiesta ? <p className="m">In attesa dell’amministratore.</p> : (
            <>
              <b>Serve una modifica?</b>
              <Motivo testo="Cosa va cambiato, e perché" pulsante="Chiedi la modifica" attesa={attesa}
                onInvia={(m) => esegui('richiedi_modifica_ordine', { p_ordine: id, p_motivo: m }, 'Richiesta inviata all’amministratore.')} />
            </>
          )}
        </div>
      )}

      <div className="c">
        <b>Storico</b>
        {eventi.map((e) => (
          <div className="passo m nota" key={e.id}>{dataOra(e.quando)} · {e.testo}{e.autore_nome ? ` · ${e.autore_nome}` : ''}</div>
        ))}
      </div>
    </>
  );
}

interface DatiFattura { p_imponibile: number; p_totale: number; p_data: string }

/** Spedito vuol dire fatturato: si scrivono i valori della fattura. Dopo, si possono correggere. */
function Fattura({ o, attesa, modificaChiesta, onSalva, onAnnulla }: {
  o: Ordine;
  attesa: boolean;
  modificaChiesta?: string;
  onSalva: (d: DatiFattura) => Promise<void>;
  onAnnulla: () => Promise<void>;
}) {
  const fatturato = o.stato === 'fatturato';
  const [aperto, setAperto] = useState(!fatturato);
  const [senza, setSenza] = useState(importoScritto(o.fattura_imponibile));
  const [con, setCon] = useState(importoScritto(o.fattura_totale));
  const [quando, setQuando] = useState(o.fattura_data ?? oggi());
  const imp = importo(senza);
  const tot = importo(con);
  const scambiati = imp > 0 && tot > 0 && tot < imp;
  const valida = imp > 0 && tot >= imp && !!quando;

  function salva() {
    const avviso = modificaChiesta && !fatturato ? `Attenzione, l’agente ha chiesto una modifica: “${modificaChiesta}”.\n\n` : '';
    if (!window.confirm(`${avviso}${fatturato ? 'Correggere la fattura' : 'Segnare come spedito e fatturato l’ordine'} di ${o.ragione_sociale}? ${euro2(imp)} senza IVA, ${euro2(tot)} con IVA.`)) return;
    onSalva({ p_imponibile: imp, p_totale: tot, p_data: quando });
  }

  const annulla = o.stato !== 'inviato' && (
    <button className="b sec" style={{ marginTop: 8 }} disabled={attesa} onClick={() => {
      if (window.confirm(`Annullare la spedizione? L’ordine torna da spedire${fatturato ? ' e la fattura esce dal fatturato dell’agente' : ''}.`)) onAnnulla();
    }}>Annulla la spedizione</button>
  );
  if (!aperto) return <div className="c"><button className="b sec" disabled={attesa} onClick={() => setAperto(true)}>Correggi la fattura</button>{annulla}</div>;
  return (
    <div className="c">
      <b>{fatturato ? 'Correggi la fattura' : 'Spedizione e fattura'}</b>
      <div className="r" style={{ marginTop: 8 }}>
        <label className="m">Valore senza IVA (€)<input inputMode="decimal" value={senza} onChange={(e) => setSenza(e.target.value)} /></label>
        <label className="m">Totale con IVA (€)<input inputMode="decimal" value={con} onChange={(e) => setCon(e.target.value)} /></label>
      </div>
      <label className="m">Data della fattura<input type="date" max={oggi()} value={quando} onChange={(e) => setQuando(e.target.value)} /></label>
      {scambiati && <p className="tag">Il totale con IVA è più basso del valore senza IVA: controlla di non averli scambiati.</p>}
      <p className="m" style={{ marginTop: 0 }}>Nel fatturato dell’agente entra il valore senza IVA. L’ordine era stimato {euro2(o.totale)}.</p>
      <button className="b" disabled={attesa || !valida} onClick={salva}>{fatturato ? 'Salva la fattura' : 'Segna spedito e fatturato'}</button>
      {annulla}
    </div>
  );
}

interface DatiRiga { p_prodotto: number; p_pezzi: number; p_sconto: number; p_nota: string }

/** Prodotto, pezzi, nota di preparazione e sconto, con l'imponibile calcolato mentre si scrive. */
function ModuloRiga({ prodotti, riga, attesa, onSalva, onAnnulla }: {
  prodotti: Prodotto[];
  riga?: RigaOrdine;
  attesa: boolean;
  onSalva: (d: DatiRiga) => Promise<boolean>;
  onAnnulla?: () => void;
}) {
  const [prodotto, setProdotto] = useState(riga ? String(riga.prodotto_id) : '');
  const [pezzi, setPezzi] = useState(riga ? String(riga.pezzi) : '');
  const [nota, setNota] = useState(riga?.nota ?? '');
  const [sconto, setSconto] = useState(riga && riga.sconto > 0 ? String(riga.sconto).replace('.', ',') : '');
  const attivi = prodotti.filter((p) => p.attivo);
  const nomi = [...new Set(attivi.map((p) => p.nome))];
  // Sulla stessa riga resta il prezzo copiato quando è stata creata.
  const scelto = riga && prodotto === String(riga.prodotto_id) ? riga : attivi.find((p) => String(p.id) === prodotto);
  const n = numero(pezzi);
  const s = sconto.trim() ? numero(sconto) : 0;
  const valida = !!scelto && Number.isInteger(n) && n >= 1 && n <= 9999 && s >= 0 && s <= 100;

  async function salva() {
    if (await onSalva({ p_prodotto: Number(prodotto), p_pezzi: n, p_sconto: s, p_nota: nota }) && !riga) {
      setProdotto('');
      setPezzi('');
      setNota('');
      setSconto('');
    }
  }

  return (
    <div style={{ marginTop: 8 }}>
      <select aria-label="Prodotto" value={prodotto} onChange={(e) => setProdotto(e.target.value)}>
        <option value="">Scegli il prodotto</option>
        {riga && !attivi.some((p) => p.id === riga.prodotto_id) && <option value={riga.prodotto_id}>{nomeProdotto(riga)}</option>}
        {nomi.map((nome) => (
          <optgroup key={nome} label={nome}>
            {attivi.filter((p) => p.nome === nome).map((p) => <option key={p.id} value={p.id}>{nomeProdotto(p)} · {euro2(p.prezzo_kg)}/kg</option>)}
          </optgroup>
        ))}
      </select>
      <label className="m">Pezzi<input inputMode="numeric" value={pezzi} onChange={(e) => setPezzi(e.target.value)} /></label>
      <label className="m">Note per la preparazione<textarea rows={2} maxLength={500} placeholder="Facoltative, ad esempio: tagliata a metà" value={nota} onChange={(e) => setNota(e.target.value)} /></label>
      <label className="m">Sconto %<input inputMode="decimal" placeholder="0" value={sconto} onChange={(e) => setSconto(e.target.value)} /></label>
      <div className="row" style={{ marginBottom: 8 }}>
        <span className="m">{valida ? `${kg(n * scelto.peso_kg)} stimati` : 'Imponibile riga'}</span>
        <b>{valida ? euro2(imponibile(n, scelto.peso_kg, scelto.prezzo_kg, s)) : '—'}</b>
      </div>
      <div className="r">
        <button className="b" disabled={attesa || !valida} onClick={salva}>{riga ? 'Salva' : 'Aggiungi'}</button>
        {onAnnulla && <button className="b sec" onClick={onAnnulla}>Annulla</button>}
      </div>
    </div>
  );
}

interface DatiConsegna { sede: number | null; note: string }

function Consegna({ o, sedi, d, cambia, attesa, onSalva }: {
  o: Ordine;
  sedi: Sede[];
  /** Le modifiche non ancora salvate, se ce ne sono. */
  d: DatiConsegna | null;
  cambia: (d: DatiConsegna) => void;
  attesa: boolean;
  onSalva: (d: DatiConsegna) => void;
}) {
  const { sede, note } = d ?? { sede: o.sede_id, note: o.note ?? '' };
  return (
    <div className="c">
      <b>Consegna e note</b>
      {sedi.length > 1 ? (
        <select aria-label="Sede di consegna" style={{ marginTop: 8 }} value={sede ?? ''} onChange={(e) => cambia({ sede: Number(e.target.value) || null, note })}>
          {sede === null && <option value="">Scegli la sede</option>}
          {sedi.map((s) => <option key={s.id} value={s.id}>{s.nome}, {luogo(s)}</option>)}
        </select>
      ) : <p className="m">{o.consegna}</p>}
      <textarea rows={2} aria-label="Note" placeholder="Note per l’ufficio ordini (facoltative)" value={note} onChange={(e) => cambia({ sede, note: e.target.value })} />
      {d && <button className="b sec" disabled={attesa} onClick={() => onSalva(d)}>Salva consegna e note</button>}
    </div>
  );
}

function Motivo({ testo, pulsante, attesa, onInvia }: { testo: string; pulsante: string; attesa: boolean; onInvia: (m: string) => Promise<boolean> }) {
  const [motivo, setMotivo] = useState('');
  return (
    <>
      <textarea rows={2} aria-label={testo} placeholder={testo} style={{ marginTop: 8 }} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <button className="b" disabled={attesa || !motivo.trim()} onClick={async () => { if (await onInvia(motivo)) setMotivo(''); }}>{pulsante}</button>
    </>
  );
}
