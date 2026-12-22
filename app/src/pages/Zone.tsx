import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { espandiCap, MAX_CAP } from '../lib/cap';
import { ancheCompresi, comuneEsatto, comuniDi, nomeComune, nomeZona, type Comune, type Comuni } from '../lib/comuni';
import { usaComuni } from '../lib/usaComuni';
import { CercaCitta } from '../lib/CercaCitta';
import { dataOra } from '../lib/formato';
import { vende, type Messaggio, type Profilo, type ZonaCap, type ZonaStorico } from '../lib/tipi';

/** Scheda amministratore: assegnazione delle città (senza esclusiva: una città può avere più agenti). */
export function Zone() {
  const [agenti, setAgenti] = useState<Profilo[]>([]);
  const [zone, setZone] = useState<ZonaCap[]>([]);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [sel, setSel] = useState('');
  const [testo, setTesto] = useState('');
  const [attesa, setAttesa] = useState(false);
  const [scelti, setScelti] = useState<Comune[]>([]);
  const { comuni, errore } = usaComuni();

  const carica = useCallback(async () => {
    const [p, z] = await Promise.all([
      sb().from('profili').select('*').order('nome'),
      sb().from('zone_cap').select('cap, agente_id, assegnato_il').order('cap'),
    ]);
    const err = p.error ?? z.error;
    if (err) return setMsg({ e: true, t: testoErrore(err) });
    setAgenti((p.data as Profilo[]).filter(vende));
    setZone(z.data as ZonaCap[]);
  }, []);

  useEffect(() => {
    carica();
  }, [carica]);

  const attivi = agenti.filter((a) => a.attivo);
  const agente = sel && attivi.some((a) => a.id === sel) ? sel : attivi[0]?.id ?? '';
  const nome = (id: string) => agenti.find((a) => a.id === id)?.nome ?? '—';
  // Chi preferisce può ancora scrivere i CAP, anche a intervalli.
  const conCap = /^\s*\d/.test(testo);
  const anteprima = espandiCap(conCap ? testo : '');
  // Una città scritta per intero vale anche senza toccarla nell'elenco.
  const scritta = comuni && testo.trim() && !conCap ? comuneEsatto(comuni, testo) : null;
  const daAssegnare = scritta && !scelti.includes(scritta) ? [...scelti, scritta] : scelti;
  const compresi = comuni ? ancheCompresi(comuni, daAssegnare) : [];
  const pronto = conCap ? scelti.length === 0 : daAssegnare.length > 0 && (!testo.trim() || scritta !== null);

  async function esegui(fn: string, args: Record<string, unknown>, ok: (n: number) => string) {
    setAttesa(true);
    const { data, error } = await sb().rpc(fn, args);
    setAttesa(false);
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setMsg({ t: ok(data as number) });
    setTesto('');
    setScelti([]);
    carica();
  }

  const scegli = (c: Comune) => {
    setScelti((v) => (v.includes(c) ? v : [...v, c]));
    setTesto('');
  };
  const assegna = () => {
    const caps = conCap ? testo : [...new Set(daAssegnare.flatMap((c) => c.zone))].join(', ');
    const cosa = conCap ? '' : daAssegnare.map((c) => c.nome).join(', ');
    esegui('assegna_cap', { p_agente: agente, p_cap: caps }, (n) =>
      n === 0 ? `${nome(agente)} ha già ${cosa || 'questi CAP'}.` : cosa ? `Assegnato a ${nome(agente)}: ${cosa}.` : `${n} CAP assegnati a ${nome(agente)}.`);
  };
  const altri = (cap: string, id: string) => zone.filter((z) => z.cap === cap && z.agente_id !== id).map((z) => nome(z.agente_id));
  const libera = (cap: string, id: string) => {
    const resta = altri(cap, id);
    const dopo = resta.length ? `Resta a ${resta.join(', ')}.` : 'Diventerà zona scoperta.';
    const luoghi = comuniDi(comuni, cap).join(', ');
    const zona = luoghi ? `${luoghi} (CAP ${cap})` : `il CAP ${cap}`;
    if (!window.confirm(`Togliere ${zona} a ${nome(id)}? ${dopo}`)) return;
    esegui('libera_cap', { p_cap: cap, p_agente: id }, () => `Tolto a ${nome(id)}: ${nomeZona(comuni, cap)}. ${dopo.replace('Diventerà', 'Ora è')}`);
  };

  return (
    <>
      <div className="c">
        <select value={agente} onChange={(e) => setSel(e.target.value)}>
          {attivi.length === 0 && <option value="">Nessun agente attivo</option>}
          {attivi.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
        {scelti.length > 0 && (
          <div className="chips" style={{ margin: '0 0 8px' }}>
            {scelti.map((c) => (
              <button className="chip" key={nomeComune(c)} title="Non assegnare" onClick={() => setScelti(scelti.filter((x) => x !== c))}>{nomeComune(c)} ✕</button>
            ))}
          </div>
        )}
        <CercaCitta
          comuni={comuni} errore={errore} testo={testo} onTesto={setTesto} onScegli={scegli}
          placeholder={scelti.length ? 'Aggiungi un’altra città' : 'Città, es. Bologna'}
        />
        {compresi.length > 0 && (
          <div className="m" style={{ marginBottom: 8 }}>
            Stesso CAP, quindi compresi anche: {compresi.slice(0, 12).join(', ')}{compresi.length > 12 ? ` e altri ${compresi.length - 12}` : ''}.
          </div>
        )}
        {conCap && scelti.length > 0 && <div className="tag" style={{ marginBottom: 8 }}>Assegna prima le città scelte, poi i CAP.</div>}
        {conCap && (
          <div className={anteprima.errati.length || anteprima.caps.length > MAX_CAP ? 'tag' : 'm'} style={{ marginBottom: 8 }}>
            {anteprima.errati.length
              ? `Formato non valido: ${anteprima.errati.slice(0, 3).join(', ')}`
              : anteprima.caps.length > MAX_CAP
                ? `Al massimo ${MAX_CAP} CAP per operazione (ne hai indicati ${anteprima.caps.length}).`
                : anteprima.caps.length === 1 ? nomeZona(comuni, anteprima.caps[0]) : `${anteprima.caps.length} CAP`}
          </div>
        )}
        <button className="b" disabled={attesa || !agente || !pronto} onClick={assegna}>Assegna</button>
        <p className="m" style={{ margin: '8px 0 0' }}>
          Scrivi la città e toccala nell’elenco: la zona è tutta la città. Puoi sceglierne più di una.
          La stessa città può essere di più agenti: quelle condivise sono segnate con “+”.
        </p>
      </div>
      <Msg m={msg} />
      {agenti.map((a) => {
        const ks = zone.filter((z) => z.agente_id === a.id);
        return (
          <div className="c" key={a.id}>
            <div className="row">
              <b>{a.nome}</b>
              <span className="m">{ks.length === 1 ? '1 zona' : `${ks.length} zone`}{a.attivo ? '' : ' · disattivato'}</span>
            </div>
            <div className="chips">
              {ks.length ? (
                ks.map((z) => (
                  <button
                    className="chip"
                    key={z.cap}
                    title={altri(z.cap, a.id).length ? `Anche di ${altri(z.cap, a.id).join(', ')}` : 'Togli zona'}
                    onClick={() => libera(z.cap, a.id)}
                  >
                    {nomeZona(comuni, z.cap)}{altri(z.cap, a.id).length ? ' +' : ''} ✕
                  </button>
                ))
              ) : (
                <span className="m">Nessuna zona</span>
              )}
            </div>
          </div>
        );
      })}
      <StoricoZona nome={nome} comuni={comuni} errore={errore} />
    </>
  );
}

function StoricoZona({ nome, comuni, errore }: { nome: (id: string) => string; comuni: Comuni | null; errore: boolean }) {
  const [testo, setTesto] = useState('');
  const [righe, setRighe] = useState<ZonaStorico[] | null>(null);
  const [err, setErr] = useState<Messaggio | null>(null);

  async function cerca(caps: string[]) {
    setErr(null);
    const { data, error } = await sb().from('zone_storico').select('*').in('cap', caps).order('dal', { ascending: false });
    if (error) return setErr({ e: true, t: testoErrore(error) });
    setRighe(data as ZonaStorico[]);
  }
  const cap = testo.trim();

  return (
    <details className="c">
      <summary><b>Storico di una zona</b></summary>
      <CercaCitta
        comuni={comuni} errore={errore} testo={testo} placeholder="Città o CAP"
        onTesto={(t) => { setTesto(t); setRighe(null); }}
        onScegli={(c) => { setTesto(''); cerca(c.zone); }}
      />
      {/^\d{5}$/.test(cap) && <button className="b" onClick={() => cerca([cap])}>Cerca</button>}
      <Msg m={err} />
      {righe && (righe.length === 0 ? (
        <p className="m">Questa zona non è mai stata assegnata.</p>
      ) : (
        <div className="sc" style={{ marginTop: 8 }}>
          <table>
            <thead><tr><th>Agente</th><th>Zona</th><th>Dal</th><th>Al</th><th>Assegnato da</th></tr></thead>
            <tbody>
              {righe.map((r) => (
                <tr key={r.id}>
                  <td>{nome(r.agente_id)}</td>
                  <td>{nomeZona(comuni, r.cap)}</td>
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
