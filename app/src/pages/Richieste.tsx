import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { dataOra, euro2, luogo, nomeProdotto, perc } from '../lib/formato';
import { ancheCompresi, comuneEsatto, nomeComune, nomeZona, type Comune, type Comuni } from '../lib/comuni';
import { usaComuni } from '../lib/usaComuni';
import { CercaCitta } from '../lib/CercaCitta';
import { usaAgenti } from '../lib/usaAgenti';
import { NOMI_AZIONE, type Messaggio, type Profilo, type Richiesta } from '../lib/tipi';

const TITOLI = { opportunita: 'Opportunità', cap: 'Nuova zona', cambio_agente: 'Cambio agente', sconto: 'Sconto', modifica_ordine: 'Modifica ordine', categoria: 'Nuova categoria' };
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

  async function decidi(q: Richiesta, approva: boolean, agente: string, nota: string) {
    const { error } = await sb().rpc('decidi_richiesta', { p_id: q.id, p_approva: approva, p_agente: agente || null, p_nota: nota });
    setMsg(error ? { e: true, t: testoErrore(error) } : { t: approva ? 'Richiesta approvata.' : 'Richiesta rifiutata.' });
    carica();
    onDecisa();
  }

  return (
    <>
      {!admin && <ChiediCitta comuni={comuni} errore={errore} onFatto={(m) => { setMsg(m); carica(); }} />}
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
  const oggetto = q.tipo === 'cap' ? nomeZona(comuni, q.dati.cap ?? '') : q.tipo === 'opportunita' || q.tipo === 'categoria' ? q.dati.nome : q.ordine_id ? `${q.dati.cliente}, ordine n. ${q.ordine_id}` : q.cliente?.ragione_sociale;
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
      <div className="nota" style={{ marginTop: 4 }}>{q.motivo}</div>
      {q.dati.azione && <div className="m nota">{NOMI_AZIONE[q.dati.azione.tipo]} già avvenuta: {q.dati.azione.note}</div>}
      {q.ordine_id && <button className="chip" style={{ marginTop: 6 }} onClick={() => onOrdine(q.ordine_id!)}>Apri l’ordine</button>}
    </>
  );
}

function Decisione({ q, agenti, onDecidi }: { q: Richiesta; agenti: Profilo[]; onDecidi: (approva: boolean, agente: string, nota: string) => void }) {
  const cambio = q.tipo === 'cambio_agente';
  const senzaAgente = q.ordine_id !== null || q.tipo === 'categoria';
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
      <input placeholder="Nota per l’agente (facoltativa)" value={nota} onChange={(e) => setNota(e.target.value)} />
      <div className="r">
        <button className="b" disabled={!agente} onClick={() => onDecidi(true, senzaAgente ? '' : agente, nota)}>{q.tipo === 'modifica_ordine' ? 'Approva e riapri' : q.tipo === 'categoria' ? 'Approva e aggiungi' : 'Approva'}</button>
        <button className="b sec" onClick={() => onDecidi(false, '', nota)}>Rifiuta</button>
      </div>
    </div>
  );
}

function ChiediCitta({ comuni, errore, onFatto }: { comuni: Comuni | null; errore: boolean; onFatto: (m: Messaggio) => void }) {
  const [testo, setTesto] = useState('');
  const [scelta, setScelta] = useState<Comune | null>(null);
  const [motivo, setMotivo] = useState('');
  const [attesa, setAttesa] = useState(false);
  const cap = testo.trim();
  const comune = scelta ?? (comuni && cap ? comuneEsatto(comuni, cap) : null);
  const zone = comune?.zone ?? (/^\d{5}$/.test(cap) ? [cap] : []);
  const compresi = comuni && comune ? ancheCompresi(comuni, [comune]) : [];

  async function invia() {
    setAttesa(true);
    // Quasi sempre è una zona sola; pochi comuni nati da fusioni hanno due CAP.
    for (const z of zone) {
      const { error } = await sb().rpc('richiedi_cap', { p_cap: z, p_motivo: motivo });
      if (error) {
        setAttesa(false);
        return onFatto({ e: true, t: testoErrore(error) });
      }
    }
    setAttesa(false);
    setTesto('');
    setScelta(null);
    setMotivo('');
    onFatto({ t: 'Richiesta inviata all’amministratore.' });
  }
  return (
    <details className="c">
      <summary><b>Chiedi una nuova città</b></summary>
      {scelta
        ? <div className="chips" style={{ margin: '0 0 8px' }}><button className="chip" title="Cambia città" onClick={() => setScelta(null)}>{nomeComune(scelta)} ✕</button></div>
        : <CercaCitta comuni={comuni} errore={errore} testo={testo} onTesto={setTesto} onScegli={(c) => { setScelta(c); setTesto(''); }} placeholder="Città, es. Bologna" />}
      {compresi.length > 0 && <div className="m" style={{ marginBottom: 8 }}>Stesso CAP, quindi compresi anche: {compresi.join(', ')}.</div>}
      <textarea rows={2} placeholder="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <button className="b" disabled={attesa || zone.length === 0 || !motivo.trim()} onClick={invia}>Invia richiesta</button>
    </details>
  );
}
