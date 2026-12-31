import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { usaRitorno } from '../lib/indietro';
import { dataOra, euro2, luogo, nomeProdotto, perc } from '../lib/formato';
import { ancheCompresi, comuneEsatto, nomeComune, nomeZona, type Comune, type Comuni } from '../lib/comuni';
import { usaComuni } from '../lib/usaComuni';
import { CercaCitta } from '../lib/CercaCitta';
import { usaAgenti } from '../lib/usaAgenti';
import { numero } from '../lib/ordini';
import { NOMI_AZIONE, type Messaggio, type Profilo, type Richiesta } from '../lib/tipi';

const TITOLI = { opportunita: 'Opportunità', cap: 'Nuova zona', cambio_agente: 'Cambio agente', sconto: 'Sconto', modifica_ordine: 'Modifica ordine', categoria: 'Nuova categoria', sconto_cliente: 'Sconto maggiore', altro: 'Altro' };
const STATI = { in_attesa: 'In attesa', approvata: 'Approvata', rifiutata: 'Rifiutata' };

/** Agente: le proprie richieste. Amministratore: quelle di tutti, da approvare o rifiutare. */
export function Richieste({ profilo, onDecisa, onOrdine }: { profilo: Profilo; onDecisa: () => void; onOrdine: (id: number) => void }) {
  const admin = profilo.ruolo === 'amministratore';
  const agenti = usaAgenti(admin);
  const { comuni, errore } = usaComuni();
  const [attesa, setAttesa] = useState<Richiesta[] | null>(null);
  const [decise, setDecise] = useState<Richiesta[]>([]);
  const [msg, setMsg] = useState<Messaggio | null>(null);

  const carica = useCallback(async () => {
    const elenco = () => sb().from('richieste').select('*, richiedente:profili!richiedente_id(nome), cliente:clienti(ragione_sociale)');
    const [a, d] = await Promise.all([
      elenco().eq('stato', 'in_attesa').order('creata_il'),
      elenco().neq('stato', 'in_attesa').order('decisa_il', { ascending: false }).limit(50),
    ]);
    const err = a.error ?? d.error;
    if (err) return setMsg({ e: true, t: testoErrore(err) });
    setAttesa(a.data as unknown as Richiesta[]);
    setDecise(d.data as unknown as Richiesta[]);
  }, []);

  useEffect(() => {
    carica();
  }, [carica]);

  usaRitorno(carica);

  async function decidi(q: Richiesta, approva: boolean, agente: string, nota: string) {
    const { error } = await sb().rpc('decidi_richiesta', { p_id: q.id, p_approva: approva, p_agente: agente || null, p_nota: nota });
    setMsg(error ? { e: true, t: testoErrore(error) } : { t: approva ? 'Richiesta approvata.' : 'Richiesta rifiutata.' });
    carica();
    onDecisa();
  }

  return (
    <>
      {!admin && <NuovaRichiesta comuni={comuni} errore={errore} onFatto={(m) => { setMsg(m); carica(); }} />}
      <Msg m={msg} />
      <p className="m">{attesa === null ? 'Caricamento…' : attesa.length === 0 ? 'Nessuna richiesta in attesa.' : `${attesa.length} in attesa`}</p>
      {attesa?.map((q) => (
        <div className="c" key={q.id}>
          <Dettaglio q={q} comuni={comuni} admin={admin} onOrdine={onOrdine} />
          {admin && <Decisione q={q} agenti={agenti} onDecidi={(ok, ag, nota) => decidi(q, ok, ag, nota)} />}
        </div>
      ))}
      {decise.length > 0 && <p className="m"><b>Già decise</b></p>}
      {decise.map((q) => (
        <div className="c" key={q.id}>
          <Dettaglio q={q} comuni={comuni} admin={admin} onOrdine={onOrdine} />
          {q.nota_decisione && <div className={'msg nota ' + (q.stato === 'rifiutata' ? 'er' : 'ok')}>{q.nota_decisione}</div>}
        </div>
      ))}
    </>
  );
}

function Dettaglio({ q, comuni, admin, onOrdine }: { q: Richiesta; comuni: Comuni | null; admin: boolean; onOrdine: (id: number) => void }) {
  const oggetto = q.tipo === 'altro' ? q.dati.oggetto : q.tipo === 'sconto_cliente' ? q.dati.cliente : q.tipo === 'cap' ? nomeZona(comuni, q.dati.cap ?? '') : q.tipo === 'opportunita' || q.tipo === 'categoria' ? q.dati.nome : q.ordine_id ? `${q.dati.cliente}, ordine n. ${q.ordine_id}` : q.cliente?.ragione_sociale;
  return (
    <>
      <div className="row">
        <b>{TITOLI[q.tipo]}: {oggetto}</b>
        <span className={'chip' + (q.stato === 'rifiutata' ? ' off' : '')}>{STATI[q.stato]}</span>
      </div>
      <div className="m">{admin && q.richiedente ? `${q.richiedente.nome} · ` : ''}{dataOra(q.creata_il)}</div>
      {q.tipo === 'opportunita' && <div className="m">{luogo(q.dati)}{q.dati.perche ? ` · ${q.dati.perche}` : ''}</div>}
      {q.dati.righe?.map((r, i) => (
        <div className="m" key={i}>{nomeProdotto(r)} · {r.pezzi} pz · <b>sconto {perc(r.sconto)}</b> · {euro2(r.imponibile)}</div>
      ))}
      {q.tipo === 'sconto_cliente' && <div className="m">Sconto fino al <b>{perc(q.dati.sconto ?? 0)}</b> sugli ordini di questo cliente</div>}
      <div className="nota" style={{ marginTop: 4 }}>{q.motivo}</div>
      {q.dati.azione && <div className="m nota">{NOMI_AZIONE[q.dati.azione.tipo]} già avvenuta: {q.dati.azione.note}</div>}
      {q.ordine_id && <button className="chip" style={{ marginTop: 6 }} onClick={() => onOrdine(q.ordine_id!)}>Apri l’ordine</button>}
    </>
  );
}

function Decisione({ q, agenti, onDecidi }: { q: Richiesta; agenti: Profilo[]; onDecidi: (approva: boolean, agente: string, nota: string) => void }) {
  const cambio = q.tipo === 'cambio_agente';
  const senzaAgente = q.ordine_id !== null || ['categoria', 'sconto_cliente', 'altro'].includes(q.tipo);
  const [agente, setAgente] = useState(cambio ? '' : q.richiedente_id);
  const [nota, setNota] = useState('');
  return (
    <div style={{ marginTop: 8 }}>
      {!senzaAgente && <label className="m">
        {cambio ? 'Passa il cliente a' : 'Assegna a'}
        <select value={agente} onChange={(e) => setAgente(e.target.value)}>
          {cambio && <option value="">Scegli un agente</option>}
          {agenti.filter((a) => !cambio || a.id !== q.richiedente_id).map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
      </label>}
      {q.tipo === 'sconto_cliente' && <p className="m">Se approvi, gli ordini di questo cliente fino al {perc(q.dati.sconto ?? 0)} non ti chiederanno più l’approvazione. Puoi toglierlo dalla sua scheda.</p>}
      {q.tipo === 'altro' && <p className="m">L’agente leggerà la risposta nella sua scheda Richieste. Nel CRM non cambia altro.</p>}
      <input placeholder={q.tipo === 'altro' ? 'Risposta per l’agente (facoltativa)' : 'Nota per l’agente (facoltativa)'} value={nota} onChange={(e) => setNota(e.target.value)} />
      <div className="r">
        <button className="b" disabled={!agente} onClick={() => onDecidi(true, senzaAgente ? '' : agente, nota)}>{q.tipo === 'modifica_ordine' ? 'Approva e riapri' : q.tipo === 'categoria' ? 'Approva e aggiungi' : 'Approva'}</button>
        <button className="b sec" onClick={() => onDecidi(false, '', nota)}>Rifiuta</button>
      </div>
    </div>
  );
}

const GENERI = {
  cap: 'Una nuova zona',
  sconto_cliente: 'Uno sconto maggiore per un cliente',
  categoria: 'Una nuova categoria di attività',
  altro: 'Altro',
};
type Genere = keyof typeof GENERI;
/** Chiama una funzione del database, una volta per ogni elemento. */
type Invia = (fn: string, args: Record<string, unknown>[]) => void;

/** Agente: sceglie cosa gli serve e compila solo i campi di quel genere. */
function NuovaRichiesta({ comuni, errore, onFatto }: { comuni: Comuni | null; errore: boolean; onFatto: (m: Messaggio) => void }) {
  const [genere, setGenere] = useState<Genere | ''>('');
  const [attesa, setAttesa] = useState(false);

  const invia = async (fn: string, args: Record<string, unknown>[]) => {
    setAttesa(true);
    let err: unknown = null;
    for (const a of args) {
      err = (await sb().rpc(fn, a)).error;
      if (err) break;
    }
    setAttesa(false);
    if (!err) setGenere('');
    onFatto(err ? { e: true, t: testoErrore(err) } : { t: 'Richiesta inviata all’amministratore. Qui sotto troverai la risposta.' });
  };

  return (
    <div className="c">
      <label>
        <b>Nuova richiesta</b>
        <select style={{ marginTop: 6 }} value={genere} onChange={(e) => setGenere(e.target.value as Genere | '')}>
          <option value="">Cosa ti serve?</option>
          {Object.entries(GENERI).map(([k, nome]) => <option key={k} value={k}>{nome}</option>)}
        </select>
      </label>
      {genere === 'cap' && <ChiediZona comuni={comuni} errore={errore} attesa={attesa} onInvia={invia} />}
      {genere === 'sconto_cliente' && <ChiediSconto attesa={attesa} onInvia={invia} />}
      {genere === 'categoria' && <ChiediTesto key="categoria" segnaposto="Categoria che manca, es. Ristorante" lungo={40} attesa={attesa} onInvia={(nome, motivo) => invia('richiedi_categoria', [{ p_nome: nome, p_motivo: motivo }])} />}
      {genere === 'altro' && <ChiediTesto key="altro" segnaposto="Oggetto, es. Campioni per una degustazione" lungo={100} attesa={attesa} onInvia={(oggetto, motivo) => invia('richiedi_altro', [{ p_oggetto: oggetto, p_motivo: motivo }])} />}
    </div>
  );
}

function ChiediZona({ comuni, errore, attesa, onInvia }: { comuni: Comuni | null; errore: boolean; attesa: boolean; onInvia: Invia }) {
  const [testo, setTesto] = useState('');
  const [scelta, setScelta] = useState<Comune | null>(null);
  const [motivo, setMotivo] = useState('');
  const cap = testo.trim();
  const comune = scelta ?? (comuni && cap ? comuneEsatto(comuni, cap) : null);
  const zone = comune?.zone ?? (/^\d{5}$/.test(cap) ? [cap] : []);
  const compresi = comuni && comune ? ancheCompresi(comuni, [comune]) : [];
  return (
    <>
      {scelta
        ? <div className="chips" style={{ margin: '0 0 8px' }}><button className="chip" title="Cambia città" onClick={() => setScelta(null)}>{nomeComune(scelta)} ✕</button></div>
        : <CercaCitta comuni={comuni} errore={errore} testo={testo} onTesto={setTesto} onScegli={(c) => { setScelta(c); setTesto(''); }} placeholder="Città, es. Bologna" />}
      {compresi.length > 0 && <div className="m" style={{ marginBottom: 8 }}>Stesso CAP, quindi compresi anche: {compresi.join(', ')}.</div>}
      <textarea rows={2} aria-label="Motivo" placeholder="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      {/* Quasi sempre è una zona sola; pochi comuni nati da fusioni hanno due CAP. */}
      <button className="b" disabled={attesa || zone.length === 0 || !motivo.trim()} onClick={() => onInvia('richiedi_cap', zone.map((z) => ({ p_cap: z, p_motivo: motivo })))}>Invia richiesta</button>
    </>
  );
}

function ChiediSconto({ attesa, onInvia }: { attesa: boolean; onInvia: Invia }) {
  const [clienti, setClienti] = useState<{ id: number; ragione_sociale: string }[] | null>(null);
  const [err, setErr] = useState('');
  const [cliente, setCliente] = useState('');
  const [sconto, setSconto] = useState('');
  const [motivo, setMotivo] = useState('');
  const s = numero(sconto.replace('%', ''));

  useEffect(() => {
    // La Row Level Security restituisce solo i clienti di questo agente.
    sb().from('clienti').select('id, ragione_sociale').order('ragione_sociale').then(({ data, error }) => {
      if (error) setErr(testoErrore(error));
      else setClienti(data);
    });
  }, []);

  if (err) return <p className="msg er">{err}</p>;
  if (clienti?.length === 0) return <p className="m">Non hai ancora clienti. Per una trattativa in corso scegli “Altro”.</p>;
  return (
    <>
      <select aria-label="Cliente" value={cliente} onChange={(e) => setCliente(e.target.value)}>
        <option value="">{clienti ? 'Scegli il cliente' : 'Caricamento…'}</option>
        {clienti?.map((c) => <option key={c.id} value={c.id}>{c.ragione_sociale}</option>)}
      </select>
      <input inputMode="decimal" aria-label="Sconto massimo in percentuale" placeholder="Sconto massimo %, es. 20" value={sconto} onChange={(e) => setSconto(e.target.value)} />
      <textarea rows={2} aria-label="Motivo" placeholder="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <p className="m" style={{ marginTop: 0 }}>Vale per tutti gli ordini del cliente. Per un ordine solo, chiedi l’approvazione dalla scheda dell’ordine.</p>
      <button className="b" disabled={attesa || !cliente || !(s > 0 && s <= 100) || !motivo.trim()} onClick={() => onInvia('richiedi_sconto_cliente', [{ p_cliente: Number(cliente), p_sconto: s, p_motivo: motivo }])}>Invia richiesta</button>
    </>
  );
}

function ChiediTesto({ segnaposto, lungo, attesa, onInvia }: { segnaposto: string; lungo: number; attesa: boolean; onInvia: (testo: string, motivo: string) => void }) {
  const [testo, setTesto] = useState('');
  const [motivo, setMotivo] = useState('');
  return (
    <>
      <input aria-label={segnaposto} placeholder={segnaposto} maxLength={lungo} value={testo} onChange={(e) => setTesto(e.target.value)} />
      <textarea rows={3} aria-label="Dettagli e motivo" placeholder="Dettagli e motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <button className="b" disabled={attesa || !testo.trim() || !motivo.trim()} onClick={() => onInvia(testo, motivo)}>Invia richiesta</button>
    </>
  );
}
