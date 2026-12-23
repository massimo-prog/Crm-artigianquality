import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { data, dataOra, giornoVicino, kgAlMese, luogo, maiuscola, oggi } from '../lib/formato';
import { CampiAttivita } from '../lib/CampiAttivita';
import { CampiAzione, istante, type BozzaAzione } from '../lib/CampiAzione';
import { PASSO_VUOTO, ProssimoPasso, SceltaPasso, type BozzaPasso } from '../lib/ProssimoPasso';
import { NOMI_AZIONE, NOMI_STATO, vende, type Azione, type DatiAttivita, type Messaggio, type Opportunita, type Profilo } from '../lib/tipi';

type Pannello = 'modifica' | 'vinta' | 'persa' | null;

/** Un'opportunità: dati, registrazione delle azioni e storico. */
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
  const [bozza, setBozza] = useState<BozzaAzione>({ tipo: 'telefonata', quando: '', note: '' });
  const [passo, setPasso] = useState<BozzaPasso>(PASSO_VUOTO);

  const carica = useCallback(async () => {
    const [r, a, ord] = await Promise.all([
      sb().from('opportunita_elenco').select('*').eq('id', id).maybeSingle(),
      sb().from('azioni').select('id, tipo, quando, note, autore_nome').eq('opportunita_id', id).order('quando', { ascending: false }).order('id', { ascending: false }),
      sb().from('ordini').select('id').eq('opportunita_id', id).order('id').limit(1),
    ]);
    const err = r.error ?? a.error;
    if (err) return setMsg({ e: true, t: testoErrore(err) });
    if (!r.data) return onIndietro({ e: true, t: 'Questa opportunità non è più visibile: l’ha presa un altro agente o è stata tolta.' });
    setO(r.data as Opportunita);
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

  const posso = admin || o.agente_id === profilo.id;
  const aperta = o.stato === 'nuova' || o.stato === 'assegnata';

  async function registra() {
    const fatto = `${NOMI_AZIONE[bozza.tipo]} ${bozza.tipo === 'altro' ? 'registrato' : 'registrata'}.`;
    if (await esegui('registra_azione', {
      p_id: id, p_tipo: bozza.tipo, p_note: bozza.note, p_quando: istante(bozza.quando),
      ...(passo.quando && { p_passo_il: passo.quando, p_passo: passo.testo }),
    }, passo.quando ? `${fatto} Prossimo passo: ${giornoVicino(passo.quando)}.` : fatto)) {
      setBozza({ tipo: bozza.tipo, quando: '', note: '' });
      setPasso(PASSO_VUOTO);
    }
  }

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

      {o.stato === 'assegnata' && (posso || o.passo_il) && (
        <div className="c">
          <b>Prossimo passo</b>
          <ProssimoPasso
            p={o}
            attesa={attesa}
            sola={!posso}
            onSalva={(p) => esegui('promemoria_opportunita', { p_id: id, p_quando: p.quando, p_testo: p.testo }, `Prossimo passo fissato: ${giornoVicino(p.quando)}.`)}
            onTogli={() => esegui('togli_promemoria', { p_id: o.promemoria_id }, 'Prossimo passo tolto.')}
          />
        </div>
      )}

      {posso && o.stato !== 'nuova' && o.stato !== 'persa' && (
        <div className="c">
          <b>Registra un’azione</b>
          <CampiAzione a={bozza} cambia={setBozza} />
          {o.stato === 'assegnata' && (
            <div style={{ marginBottom: 8 }}>
              <span className="m">E poi? Il prossimo passo finisce in Agenda</span>
              <SceltaPasso p={passo} cambia={setPasso} facoltativo />
              {o.passo_il && !passo.quando && (
                <div className="m">{o.passo_il > oggi() ? `Resta quello già fissato: ${giornoVicino(o.passo_il)}.` : 'Salvando, quello già fissato risulta fatto.'}</div>
              )}
            </div>
          )}
          <button className="b" disabled={attesa || !bozza.note.trim()} onClick={registra}>Salva nello storico</button>
        </div>
      )}

      <div className="c">
        <b>Storico</b>
        {azioni.map((a) => (a.tipo === 'evento' ? (
          <div className="passo m" key={a.id}>{dataOra(a.quando)} · {a.note}</div>
        ) : (
          <div className="passo azione" key={a.id}>
            <b>{NOMI_AZIONE[a.tipo]}</b> <span className="m">{dataOra(a.quando)}{a.autore_nome ? ` · ${a.autore_nome}` : ''}</span>
            <div className="nota">{a.note}</div>
          </div>
        )))}
      </div>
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
  const [motivo, setMotivo] = useState('');
  return (
    <div style={{ marginTop: 10 }}>
      <textarea rows={2} placeholder="Perché è persa?" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <button className="b" disabled={attesa || !motivo.trim()} onClick={() => onSalva(motivo)}>Segna persa</button>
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
