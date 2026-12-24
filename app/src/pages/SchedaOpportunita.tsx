import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { data, giornoVicino, kgAlMese, luogo, maiuscola } from '../lib/formato';
import { CampioniScheda } from '../lib/Campioni';
import { componiMotivo, MOTIVI } from '../lib/motivi';
import { CampiAttivita } from '../lib/CampiAttivita';
import { ProssimoPasso } from '../lib/ProssimoPasso';
import { RegistraAzione, Storico } from '../lib/RegistraAzione';
import { NOMI_STATO, vende, type Azione, type DatiAttivita, type Messaggio, type Opportunita, type Profilo } from '../lib/tipi';
import { SchedaCliente } from './SchedaCliente';

type Pannello = 'modifica' | 'vinta' | 'persa' | null;

/** Un'opportunità: dati, registrazione delle azioni, prossimo passo e storico. */
export function SchedaOpportunita({ id, profilo, agenti, avviso, onOrdine, onIndietro }: {
  id: number;
  profilo: Profilo;
  agenti: Profilo[];
  avviso: Messaggio | null;
  onOrdine: (id: number) => void;
  onIndietro: (m?: Messaggio) => void;
}) {
  const admin = profilo.ruolo === 'amministratore';
  const [o, setO] = useState<Opportunita | null>(null);
  const [azioni, setAzioni] = useState<Azione[]>([]);
  const [ordine, setOrdine] = useState<number | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(avviso);
  const [pannello, setPannello] = useState<Pannello>(null);
  const [attesa, setAttesa] = useState(false);
  /** Il cliente nato da qui, se è ancora di chi guarda. */
  const [cliente, setCliente] = useState<number | null>(null);
  const [sulCliente, setSulCliente] = useState(false);

  const carica = useCallback(async () => {
    const [r, a, ord] = await Promise.all([
      sb().from('opportunita_elenco').select('*').eq('id', id).maybeSingle(),
      sb().from('azioni').select('id, tipo, quando, note, autore_nome').eq('opportunita_id', id).order('quando', { ascending: false }).order('id', { ascending: false }),
      sb().from('ordini').select('id').eq('opportunita_id', id).order('id').limit(1),
    ]);
    const err = r.error ?? a.error;
    if (err) return setMsg({ e: true, t: testoErrore(err) });
    if (!r.data) return onIndietro({ e: true, t: 'Questa opportunità non è più visibile: l’ha presa un altro agente o è stata tolta.' });
    const opp = r.data as Opportunita;
    const cli = opp.stato === 'vinta' && opp.cliente_id !== null
      ? await sb().from('clienti').select('id').eq('id', opp.cliente_id).maybeSingle() : null;
    setO(opp);
    setCliente(cli?.data?.id ?? null);
    setAzioni(a.data as Azione[]);
    setOrdine(ord.data?.[0]?.id ?? null);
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
    setPannello(null);
    await carica();
    return true;
  }

  const indietro = <button className="b sec auto" style={{ marginBottom: 10 }} onClick={() => onIndietro()}>‹ Elenco</button>;
  if (!o) return <>{indietro}<Msg m={msg} /><p className="m">Caricamento…</p></>;

  if (sulCliente && cliente !== null) {
    return <SchedaCliente id={cliente} profilo={profilo} onOrdine={onOrdine} onIndietro={(m) => { setSulCliente(false); setMsg(m ?? null); carica(); }} />;
  }

  const posso = admin || o.agente_id === profilo.id;
  const aperta = o.stato === 'nuova' || o.stato === 'assegnata';

  async function elimina() {
    if (!window.confirm(`Eliminare ${o!.nome} e tutto il suo storico? Se non è andata a buon fine conviene segnarla come persa.`)) return;
    const { error } = await sb().rpc('elimina_opportunita', { p_id: id });
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    onIndietro({ t: `${o!.nome} eliminata.` });
  }

  return (
    <>
      {indietro}
      <Msg m={msg} />
      <div className="c">
        <div className="row"><span className="tot">{o.nome}</span><span className={`chip st-${o.stato}`}>{NOMI_STATO[o.stato]}</span></div>
        <div className="m">{maiuscola(o.tipologia)} · {luogo(o)}</div>
        {o.stato === 'nuova'
          ? <div className={o.zona_coperta ? 'm' : 'tag'}>{o.zona_coperta ? 'Libera: la può prendere un agente della zona' : 'Nessun agente copre questa zona'}</div>
          : o.agente_nome && <div className="m">Agente: {o.agente_nome}</div>}
        {o.referente && <div className="m">Riferimento: {o.referente}</div>}
        {o.partita_iva && <div className="m">Partita IVA: {o.partita_iva}</div>}
        {o.volume_stimato_kg !== null && <div className="m">Volume stimato: {kgAlMese(o.volume_stimato_kg)}</div>}
        <div className="m">Inserita il {data(o.creata_il)}{o.provenienza ? ` da ${o.provenienza}` : ''}</div>
        {o.note && <div className="msg ok nota">{o.note}</div>}
        {o.motivo_persa && <div className="msg er nota">Persa: {o.motivo_persa}</div>}
        {(o.telefono || o.email) && (
          <div className="r" style={{ marginTop: 8 }}>
            {o.telefono && <a className="b sec" href={`tel:${o.telefono.replace(/[^\d+]/g, '')}`}>Chiama {o.telefono}</a>}
            {o.email && <a className="b sec" href={`mailto:${encodeURIComponent(o.email).replace('%40', '@')}`}>Scrivi email</a>}
          </div>
        )}
        {o.stato === 'nuova' && vende(profilo) && (
          <button className="b" style={{ marginTop: 8 }} disabled={attesa} onClick={() => esegui('prendi_opportunita', { p_id: id }, 'Ora è tua.').then((ok) => { if (!ok) carica(); })}>La prendo io</button>
        )}
        {o.stato === 'vinta' && ordine !== null && (
          <button className="b" style={{ marginTop: 8 }} onClick={() => onOrdine(ordine)}>Apri l’ordine</button>
        )}
        {admin && aperta && (
          <label className="m" style={{ marginTop: 8 }}>
            Assegnata a
            <select
              style={{ margin: '2px 0 0' }}
              value={o.agente_id ?? ''}
              disabled={attesa}
              onChange={(e) => esegui('assegna_opportunita', { p_id: id, p_agente: e.target.value || null }, 'Assegnazione aggiornata.')}
            >
              <option value="">Nessuno: libera per la zona</option>
              {o.agente_id && !agenti.some((a) => a.id === o.agente_id) && <option value={o.agente_id}>{o.agente_nome} (disattivato)</option>}
              {agenti.map((a) => <option key={a.id} value={a.id}>{a.id === profilo.id ? `${a.nome} (io)` : a.nome}</option>)}
            </select>
          </label>
        )}
        {posso && aperta && (
          <div className="r" style={{ marginTop: 8 }}>
            {o.stato === 'assegnata' && <button className="b" aria-expanded={pannello === 'vinta'} onClick={() => setPannello(pannello === 'vinta' ? null : 'vinta')}>Vinta</button>}
            <button className="b sec" aria-expanded={pannello === 'persa'} onClick={() => setPannello(pannello === 'persa' ? null : 'persa')}>Persa</button>
            <button className="b sec" aria-expanded={pannello === 'modifica'} onClick={() => setPannello(pannello === 'modifica' ? null : 'modifica')}>Modifica</button>
          </div>
        )}
        {posso && o.stato === 'persa' && (
          <button className="b sec" style={{ marginTop: 8 }} disabled={attesa} onClick={() => esegui('riapri_opportunita', { p_id: id }, 'Opportunità riaperta.')}>Riapri</button>
        )}
        {pannello === 'vinta' && <Vinta o={o} attesa={attesa} onSalva={(c) => esegui('segna_vinta', { p_id: id, p_cliente: c }, 'Complimenti! Il cliente è nella scheda Clienti e l’ordine è pronto da compilare.')} />}
        {pannello === 'persa' && <Persa attesa={attesa} onSalva={(m) => esegui('segna_persa', { p_id: id, p_motivo: m }, 'Segnata come persa.')} />}
        {pannello === 'modifica' && (
          <>
            <Modifica admin={admin} o={o} attesa={attesa} onSalva={(d) => esegui('modifica_opportunita', { p_id: id, p_dati: d }, 'Dati salvati.')} />
            {admin && <button className="b sec" style={{ marginTop: 8 }} onClick={elimina}>Elimina opportunità</button>}
          </>
        )}
      </div>

      {posso && o.stato === 'assegnata' && (
        <RegistraAzione passoIl={o.passo_il} senzaPasso attesa={attesa} onSalva={(a, ok) => esegui('registra_azione', { p_id: id, ...a }, ok)} />
      )}

      {o.stato === 'assegnata' && (posso || o.passo_il) && (
        <div className="c">
          <b>Prossimo passo</b>
          {posso && !o.passo_il && <div className="m">Lo ritrovi in Agenda nel giorno che scegli.</div>}
          <ProssimoPasso
            p={o}
            aperto
            attesa={attesa}
            sola={!posso}
            onSalva={(p) => esegui('promemoria_opportunita', { p_id: id, p_quando: p.quando, p_testo: p.testo }, `Prossimo passo fissato: ${giornoVicino(p.quando)}.`)}
            onTogli={() => esegui('togli_promemoria', { p_id: o.promemoria_id }, 'Prossimo passo tolto.')}
          />
        </div>
      )}
      {o.stato === 'vinta' && cliente !== null && (
        <div className="c">
          <b>È diventato cliente</b>
          <div className="m">Telefonate, visite e prossimi passi continuano nella scheda del cliente.</div>
          <button className="b" style={{ marginTop: 8 }} onClick={() => setSulCliente(true)}>Apri il cliente</button>
        </div>
      )}

      <CampioniScheda opportunita={id} attesa={attesa} sola={!posso || o.stato !== 'assegnata'} esegui={esegui} />
      <Storico azioni={azioni} />
    </>
  );
}

function Vinta({ o, attesa, onSalva }: { o: Opportunita; attesa: boolean; onSalva: (c: Record<string, string>) => void }) {
  const [c, setC] = useState({
    ragione_sociale: o.nome, partita_iva: o.partita_iva ?? '', indirizzo: o.indirizzo ?? '', cap: o.cap, comune: o.comune ?? '', provincia: o.provincia ?? '',
  });
  const campo = (k: keyof typeof c) => ({ value: c[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setC({ ...c, [k]: e.target.value }) });
  return (
    <div style={{ marginTop: 10 }}>
      <b>Dati del cliente</b>
      <label className="m">Ragione sociale<input {...campo('ragione_sociale')} /></label>
      <label className="m">Partita IVA<input inputMode="numeric" {...campo('partita_iva')} /></label>
      <label className="m">Indirizzo<input {...campo('indirizzo')} /></label>
      <div className="r">
        <label className="m">CAP<input inputMode="numeric" maxLength={5} {...campo('cap')} /></label>
        <label className="m">Comune<input {...campo('comune')} /></label>
        <label className="m">Prov.<input maxLength={2} {...campo('provincia')} /></label>
      </div>
      <button className="b" disabled={attesa || !c.partita_iva.trim() || !c.ragione_sociale.trim()} onClick={() => onSalva(c)}>Segna vinta e crea il cliente</button>
    </div>
  );
}

function Persa({ attesa, onSalva }: { attesa: boolean; onSalva: (motivo: string) => void }) {
  const [scelto, setScelto] = useState('');
  const [dettaglio, setDettaglio] = useState('');
  const motivo = componiMotivo(scelto, dettaglio);
  return (
    <div style={{ marginTop: 10 }}>
      <span className="m">Perché è persa?</span>
      <div className="seg">
        {MOTIVI.map((m) => <button key={m} type="button" className={scelto === m ? 'on' : ''} aria-pressed={scelto === m} onClick={() => setScelto(scelto === m ? '' : m)}>{m}</button>)}
      </div>
      <textarea rows={2} placeholder={scelto ? 'Aggiungi un dettaglio (facoltativo)' : 'Oppure scrivi il motivo'} value={dettaglio} onChange={(e) => setDettaglio(e.target.value)} />
      <button className="b" disabled={attesa || !motivo} onClick={() => onSalva(motivo)}>Segna persa</button>
    </div>
  );
}

function Modifica({ admin, o, attesa, onSalva }: { admin: boolean; o: Opportunita; attesa: boolean; onSalva: (d: DatiAttivita) => void }) {
  const [d, setD] = useState<DatiAttivita>({
    nome: o.nome, tipologia: o.tipologia, cap: o.cap, indirizzo: o.indirizzo ?? '', comune: o.comune ?? '', provincia: o.provincia ?? '',
    partita_iva: o.partita_iva ?? '', referente: o.referente ?? '', telefono: o.telefono ?? '', email: o.email ?? '', note: o.note ?? '',
    volume_stimato_kg: o.volume_stimato_kg === null ? '' : String(o.volume_stimato_kg),
  });
  return (
    <div style={{ marginTop: 10 }}>
      <CampiAttivita admin={admin} d={d} cambia={setD} />
      <button className="b" disabled={attesa} onClick={() => onSalva(d)}>Salva modifiche</button>
    </div>
  );
}
