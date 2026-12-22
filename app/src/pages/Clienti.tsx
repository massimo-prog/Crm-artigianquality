import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { data, luogo } from '../lib/formato';
import { usaAgenti } from '../lib/usaAgenti';
import type { Cliente, Messaggio, Profilo } from '../lib/tipi';

const PAGINA = 50;

/** Clienti acquisiti con un'opportunità vinta: restano al loro agente, con tutte le sedi. */
export function Clienti({ profilo, onOrdine }: { profilo: Profilo; onOrdine: (id: number) => void }) {
  const admin = profilo.ruolo === 'amministratore';
  const agenti = usaAgenti(admin);
  const [clienti, setClienti] = useState<Cliente[]>([]);
  const [totale, setTotale] = useState<number | null>(null);
  const [cerca, setCerca] = useState('');
  const [msg, setMsg] = useState<Messaggio | null>(null);

  const carica = useCallback(async (da = 0) => {
    let q = sb().from('clienti').select('*, sedi_cliente(*)', { count: 'exact' });
    const t = cerca.replace(/[^\p{L}\p{N}' ]/gu, ' ').trim();
    if (t) q = q.or(`ragione_sociale.ilike.*${t}*,partita_iva.like.${t}*`);
    const { data: r, error, count } = await q.order('ragione_sociale').order('id').range(da, da + PAGINA - 1);
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setClienti((prima) => (da ? [...prima, ...(r as Cliente[])] : (r as Cliente[])));
    setTotale(count ?? 0);
  }, [cerca]);

  useEffect(() => {
    const attesa = setTimeout(() => carica(), cerca ? 300 : 0);
    return () => clearTimeout(attesa);
  }, [carica, cerca]);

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

  return (
    <>
      <p className="m">Un cliente nasce da un’opportunità vinta e resta del suo agente, anche con sedi fuori zona.</p>
      <input type="search" placeholder="Cerca per ragione sociale o partita IVA" value={cerca} onChange={(e) => setCerca(e.target.value)} />
      <Msg m={msg} />
      <p className="m">{totale === null ? 'Caricamento…' : totale === 0 ? 'Nessun cliente.' : totale === 1 ? '1 cliente' : `${totale} clienti`}</p>
      {clienti.map((c) => (
        <div className="c" key={c.id}>
          <b>{c.ragione_sociale}</b>
          <div className="m">Partita IVA {c.partita_iva} · cliente dal {data(c.acquisito_il)}</div>
          {[...c.sedi_cliente].sort((a, b) => Number(b.principale) - Number(a.principale) || a.id - b.id).map((s) => (
            <div className="passo" key={s.id}>
              {s.nome} {s.principale && c.sedi_cliente.length > 1 && <span className="chip">principale</span>}
              <div className="m">{luogo(s)}</div>
            </div>
          ))}
          <button className="b" style={{ marginTop: 8 }} onClick={() => nuovoOrdine(c)}>Nuovo ordine</button>
          {admin && (
            <label className="m" style={{ marginTop: 8 }}>
              Agente
              <select style={{ margin: '2px 0 0' }} value={c.agente_id} onChange={(e) => cambiaAgente(c, e.target.value)}>
                {!agenti.some((a) => a.id === c.agente_id) && <option value={c.agente_id}>Agente disattivato</option>}
                {agenti.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
              </select>
            </label>
          )}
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
