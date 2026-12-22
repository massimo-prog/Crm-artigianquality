import { useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { nomeZona } from '../lib/comuni';
import { usaComuni } from '../lib/usaComuni';
import { perc, data } from '../lib/formato';
import type { Aliquota, Messaggio, Profilo, ZonaCap } from '../lib/tipi';

/** Scheda agente: le proprie zone, le aliquote e gli eventuali sub-agenti. */
export function LeMieZone({ profilo }: { profilo: Profilo }) {
  const [zone, setZone] = useState<ZonaCap[]>([]);
  const { comuni } = usaComuni();
  const [aliquota, setAliquota] = useState<Aliquota | null>(null);
  const [sub, setSub] = useState<Profilo[]>([]);
  const [msg, setMsg] = useState<Messaggio | null>(null);

  useEffect(() => {
    (async () => {
      // La Row Level Security restituisce solo le righe di questo agente.
      const [z, a, s] = await Promise.all([
        sb().from('zone_cap').select('cap, agente_id, assegnato_il').order('cap'),
        sb().from('aliquote_correnti').select('*').maybeSingle(),
        sb().from('profili').select('*').eq('capo_agente_id', profilo.id).order('nome'),
      ]);
      const err = z.error ?? a.error ?? s.error;
      if (err) return setMsg({ e: true, t: testoErrore(err) });
      setZone(z.data as ZonaCap[]);
      setAliquota(a.data as Aliquota | null);
      setSub(s.data as Profilo[]);
    })();
  }, [profilo.id]);

  return (
    <>
      <Msg m={msg} />
      <div className="c">
        <div className="row"><b>{profilo.nome}</b><span className="m">{zone.length === 1 ? '1 zona' : `${zone.length} zone`}</span></div>
        <div className="chips">
          {zone.length ? zone.map((z) => <span className="chip" key={z.cap}>{nomeZona(comuni, z.cap)}</span>) : <span className="m">Nessuna zona assegnata</span>}
        </div>
        <p className="m" style={{ margin: '8px 0 0' }}>
          Queste sono le zone che ti ha assegnato l’amministratore. Per averne altre usa “Chiedi una nuova città” nella scheda Richieste.
        </p>
      </div>
      {aliquota && (
        <div className="c">
          <div className="m">Provvigione diretta</div>
          <div className="tot">{perc(aliquota.provvigione_diretta)}</div>
          {sub.length > 0 && (
            <>
              <div className="m" style={{ marginTop: 8 }}>Sul fatturato dei sub-agenti</div>
              <div className="tot">{perc(aliquota.provvigione_sub)}</div>
            </>
          )}
          <div className="m" style={{ marginTop: 8 }}>In vigore dal {data(aliquota.valida_dal)}</div>
        </div>
      )}
      {sub.length > 0 && (
        <div className="c">
          <b>I tuoi sub-agenti</b>
          {sub.map((s) => <div className="m" key={s.id}>{s.nome} · {s.email}</div>)}
        </div>
      )}
    </>
  );
}
