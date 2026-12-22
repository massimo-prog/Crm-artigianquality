import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { espandiCap, MAX_CAP } from '../lib/cap';
import { dataOra } from '../lib/formato';
import { vende, type Messaggio, type Profilo, type ZonaCap, type ZonaStorico } from '../lib/tipi';

/** Scheda amministratore: assegnazione dei CAP (senza esclusiva: un CAP può avere più agenti). */
export function Zone() {
  const [agenti, setAgenti] = useState<Profilo[]>([]);
  const [zone, setZone] = useState<ZonaCap[]>([]);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [sel, setSel] = useState('');
  const [testo, setTesto] = useState('');
  const [attesa, setAttesa] = useState(false);
  const [citta, setCitta] = useState<Record<string, string>>({});

  const carica = useCallback(async () => {
    const [p, z, g] = await Promise.all([
      sb().from('profili').select('*').order('nome'),
      sb().from('zone_cap').select('cap, agente_id, assegnato_il').order('cap'),
      sb().from('cap_generici').select('cap, comune'),
    ]);
    const err = p.error ?? z.error ?? g.error;
    if (err) return setMsg({ e: true, t: testoErrore(err) });
    setAgenti((p.data as Profilo[]).filter(vende));
    setZone(z.data as ZonaCap[]);
    setCitta(Object.fromEntries((g.data as { cap: string; comune: string }[]).map((r) => [r.cap, r.comune])));
  }, []);

  useEffect(() => {
    carica();
  }, [carica]);

  const attivi = agenti.filter((a) => a.attivo);
  const agente = sel && attivi.some((a) => a.id === sel) ? sel : attivi[0]?.id ?? '';
  const nome = (id: string) => agenti.find((a) => a.id === id)?.nome ?? '—';
  const anteprima = espandiCap(testo);

  async function esegui(fn: string, args: Record<string, unknown>, ok: (n: number) => string) {
    setAttesa(true);
    const { data, error } = await sb().rpc(fn, args);
    setAttesa(false);
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setMsg({ t: ok(data as number) });
    setTesto('');
    carica();
  }

  const assegna = () =>
    esegui('assegna_cap', { p_agente: agente, p_cap: testo }, (n) => `${n} CAP assegnati a ${nome(agente)}.`);
  const altri = (cap: string, id: string) => zone.filter((z) => z.cap === cap && z.agente_id !== id).map((z) => nome(z.agente_id));
  const libera = (cap: string, id: string) => {
    const resta = altri(cap, id);
    const dopo = resta.length ? `Resta a ${resta.join(', ')}.` : 'Diventerà zona scoperta.';
    if (!window.confirm(`Togliere il CAP ${cap} a ${nome(id)}? ${dopo}`)) return;
    esegui('libera_cap', { p_cap: cap, p_agente: id }, () => `CAP ${cap} tolto a ${nome(id)}. ${dopo.replace('Diventerà', 'Ora è')}`);
  };

  return (
    <>
      <div className="c">
        <select value={agente} onChange={(e) => setSel(e.target.value)}>
          {attivi.length === 0 && <option value="">Nessun agente attivo</option>}
          {attivi.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
        <input placeholder="CAP, es. 40100, 40033, 40010-40019" inputMode="numeric" value={testo} onChange={(e) => setTesto(e.target.value)} />
        {testo.trim() && (
          <div className={anteprima.errati.length || anteprima.caps.length > MAX_CAP ? 'tag' : 'm'} style={{ marginBottom: 8 }}>
            {anteprima.errati.length
              ? `Formato non valido: ${anteprima.errati.slice(0, 3).join(', ')}`
              : anteprima.caps.length > MAX_CAP
                ? `Al massimo ${MAX_CAP} CAP per operazione (ne hai indicati ${anteprima.caps.length}).`
                : `${anteprima.caps.length} CAP`}
          </div>
        )}
        <button className="b" disabled={attesa || !agente || !testo.trim()} onClick={assegna}>Assegna CAP</button>
        <p className="m" style={{ margin: '8px 0 0' }}>
          Per le città con più CAP usa il CAP generico, ad esempio 40100 per tutta Bologna.
          Lo stesso CAP può essere di più agenti: i CAP condivisi sono segnati con “+”.
        </p>
      </div>
      <Msg m={msg} />
      {agenti.map((a) => {
        const ks = zone.filter((z) => z.agente_id === a.id);
        return (
          <div className="c" key={a.id}>
            <div className="row">
              <b>{a.nome}</b>
              <span className="m">{ks.length} CAP{a.attivo ? '' : ' · disattivato'}</span>
            </div>
            <div className="chips">
              {ks.length ? (
                ks.map((z) => (
                  <button
                    className="chip"
                    key={z.cap}
                    title={altri(z.cap, a.id).length ? `Anche di ${altri(z.cap, a.id).join(', ')}` : 'Togli CAP'}
                    onClick={() => libera(z.cap, a.id)}
                  >
                    {z.cap}{citta[z.cap] ? ` ${citta[z.cap]}` : ''}{altri(z.cap, a.id).length ? ' +' : ''} ✕
                  </button>
                ))
              ) : (
                <span className="m">Nessuna zona</span>
              )}
            </div>
          </div>
        );
      })}
      <StoricoCap nome={nome} />
    </>
  );
}

function StoricoCap({ nome }: { nome: (id: string) => string }) {
  const [cap, setCap] = useState('');
  const [righe, setRighe] = useState<ZonaStorico[] | null>(null);
  const [err, setErr] = useState<Messaggio | null>(null);

  async function cerca() {
    if (!/^\d{5}$/.test(cap.trim())) return setErr({ e: true, t: 'Indica un CAP di 5 cifre.' });
    setErr(null);
    const { data, error } = await sb().from('zone_storico').select('*').eq('cap', cap.trim()).order('dal', { ascending: false });
    if (error) return setErr({ e: true, t: testoErrore(error) });
    setRighe(data as ZonaStorico[]);
  }

  return (
    <details className="c">
      <summary><b>Storico di un CAP</b></summary>
      <div className="r">
        <input placeholder="CAP" inputMode="numeric" maxLength={5} value={cap} onChange={(e) => setCap(e.target.value)} style={{ margin: 0 }} />
        <button className="b auto" onClick={cerca}>Cerca</button>
      </div>
      <Msg m={err} />
      {righe && (righe.length === 0 ? (
        <p className="m">Questo CAP non è mai stato assegnato.</p>
      ) : (
        <div className="sc" style={{ marginTop: 8 }}>
          <table>
            <thead><tr><th>Agente</th><th>Dal</th><th>Al</th><th>Assegnato da</th></tr></thead>
            <tbody>
              {righe.map((r) => (
                <tr key={r.id}>
                  <td>{nome(r.agente_id)}</td>
                  <td>{dataOra(r.dal)}</td>
                  <td>{r.al ? dataOra(r.al) : 'in corso'}</td>
                  <td>{r.assegnato_da ? nome(r.assegnato_da) === '—' ? 'Amministratore' : nome(r.assegnato_da) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </details>
  );
}
