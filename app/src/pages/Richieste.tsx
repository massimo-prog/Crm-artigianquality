import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { dataOra, luogo } from '../lib/formato';
import { usaAgenti } from '../lib/usaAgenti';
import { NOMI_AZIONE, type Messaggio, type Profilo, type Richiesta } from '../lib/tipi';

const TITOLI = { opportunita: 'Opportunità', cap: 'Nuovo CAP', cambio_agente: 'Cambio agente' };
const STATI = { in_attesa: 'In attesa', approvata: 'Approvata', rifiutata: 'Rifiutata' };

/** Agente: le proprie richieste. Amministratore: quelle di tutti, da approvare o rifiutare. */
export function Richieste({ profilo, onDecisa }: { profilo: Profilo; onDecisa: () => void }) {
  const admin = profilo.ruolo === 'amministratore';
  const agenti = usaAgenti(admin);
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
      {!admin && <ChiediCap onFatto={(m) => { setMsg(m); carica(); }} />}
      <Msg m={msg} />
      <p className="m">{attesa === null ? 'Caricamento…' : attesa.length === 0 ? 'Nessuna richiesta in attesa.' : `${attesa.length} in attesa`}</p>
      {attesa?.map((q) => (
        <div className="c" key={q.id}>
          <Dettaglio q={q} admin={admin} />
          {admin && <Decisione q={q} agenti={agenti} onDecidi={(ok, ag, nota) => decidi(q, ok, ag, nota)} />}
        </div>
      ))}
      {decise.length > 0 && <p className="m"><b>Già decise</b></p>}
      {decise.map((q) => (
        <div className="c" key={q.id}>
          <Dettaglio q={q} admin={admin} />
          {q.nota_decisione && <div className={'msg nota ' + (q.stato === 'rifiutata' ? 'er' : 'ok')}>{q.nota_decisione}</div>}
        </div>
      ))}
    </>
  );
}

function Dettaglio({ q, admin }: { q: Richiesta; admin: boolean }) {
  const oggetto = q.tipo === 'cap' ? `CAP ${q.dati.cap}` : q.tipo === 'opportunita' ? q.dati.nome : q.cliente?.ragione_sociale;
  return (
    <>
      <div className="row">
        <b>{TITOLI[q.tipo]}: {oggetto}</b>
        <span className={'chip' + (q.stato === 'rifiutata' ? ' off' : '')}>{STATI[q.stato]}</span>
      </div>
      <div className="m">{admin && q.richiedente ? `${q.richiedente.nome} · ` : ''}{dataOra(q.creata_il)}</div>
      {q.tipo === 'opportunita' && <div className="m">{luogo(q.dati)}{q.dati.perche ? ` · ${q.dati.perche}` : ''}</div>}
      <div className="nota" style={{ marginTop: 4 }}>{q.motivo}</div>
      {q.dati.azione && <div className="m nota">{NOMI_AZIONE[q.dati.azione.tipo]} già avvenuta: {q.dati.azione.note}</div>}
    </>
  );
}

function Decisione({ q, agenti, onDecidi }: { q: Richiesta; agenti: Profilo[]; onDecidi: (approva: boolean, agente: string, nota: string) => void }) {
  const cambio = q.tipo === 'cambio_agente';
  const [agente, setAgente] = useState(cambio ? '' : q.richiedente_id);
  const [nota, setNota] = useState('');
  return (
    <div style={{ marginTop: 8 }}>
      <label className="m">
        {cambio ? 'Passa il cliente a' : 'Assegna a'}
        <select value={agente} onChange={(e) => setAgente(e.target.value)}>
          {cambio && <option value="">Scegli un agente</option>}
          {agenti.filter((a) => !cambio || a.id !== q.richiedente_id).map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
      </label>
      <input placeholder="Nota per l’agente (facoltativa)" value={nota} onChange={(e) => setNota(e.target.value)} />
      <div className="r">
        <button className="b" disabled={!agente} onClick={() => onDecidi(true, agente, nota)}>Approva</button>
        <button className="b sec" onClick={() => onDecidi(false, '', nota)}>Rifiuta</button>
      </div>
    </div>
  );
}

function ChiediCap({ onFatto }: { onFatto: (m: Messaggio) => void }) {
  const [cap, setCap] = useState('');
  const [motivo, setMotivo] = useState('');
  async function invia() {
    const { error } = await sb().rpc('richiedi_cap', { p_cap: cap, p_motivo: motivo });
    if (!error) {
      setCap('');
      setMotivo('');
    }
    onFatto(error ? { e: true, t: testoErrore(error) } : { t: 'Richiesta inviata all’amministratore.' });
  }
  return (
    <details className="c">
      <summary><b>Chiedi un nuovo CAP</b></summary>
      <input placeholder="CAP" inputMode="numeric" maxLength={5} value={cap} onChange={(e) => setCap(e.target.value)} />
      <textarea rows={2} placeholder="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <button className="b" disabled={!/^\d{5}$/.test(cap.trim()) || !motivo.trim()} onClick={invia}>Invia richiesta</button>
    </details>
  );
}
