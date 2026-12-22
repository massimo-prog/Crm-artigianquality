import { useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { perc, data } from '../lib/formato';
import type { Aliquota, Messaggio, Profilo, ZonaCap } from '../lib/tipi';

interface Localita {
  cap: string;
  comune: string;
  provincia: string;
}

/** Scheda agente: i propri CAP, le aliquote e gli eventuali sub-agenti. */
export function LeMieZone({ profilo }: { profilo: Profilo }) {
  const [zone, setZone] = useState<ZonaCap[]>([]);
  const [luoghi, setLuoghi] = useState<Localita[]>([]);
  const [aliquota, setAliquota] = useState<Aliquota | null>(null);
  const [sub, setSub] = useState<Profilo[]>([]);
  const [msg, setMsg] = useState<Messaggio | null>(null);

  useEffect(() => {
    (async () => {
      // Il filtro serve all'amministratore che è anche agente: lui può leggere le righe di tutti.
      const [z, a, s] = await Promise.all([
        sb().from('zone_cap').select('cap, agente_id, assegnato_il').eq('agente_id', profilo.id).order('cap'),
        sb().from('aliquote_correnti').select('*').eq('agente_id', profilo.id).maybeSingle(),
        sb().from('profili').select('*').eq('capo_agente_id', profilo.id).order('nome'),
      ]);
      const err = z.error ?? a.error ?? s.error;
      if (err) return setMsg({ e: true, t: testoErrore(err) });
      const caps = (z.data as ZonaCap[]).map((r) => r.cap);
      setZone(z.data as ZonaCap[]);
      setAliquota(a.data as Aliquota | null);
      setSub(s.data as Profilo[]);
      if (caps.length) {
        const [l, g] = await Promise.all([
          sb().from('cap_localita').select('*').in('cap', caps),
          sb().from('cap_generici').select('*').in('cap', caps),
        ]);
        setLuoghi([
          ...((g.data ?? []) as Localita[]).map((x) => ({ ...x, comune: `${x.comune}, tutta la città` })),
          ...((l.data ?? []) as Localita[]),
        ]);
      }
    })();
  }, [profilo.id]);

  const luogo = (cap: string) => {
    const l = luoghi.filter((x) => x.cap === cap);
    return l.length ? ` · ${l.map((x) => x.comune).join(', ')} (${l[0].provincia})` : '';
  };

  return (
    <>
      <Msg m={msg} />
      <div className="c">
        <div className="row"><b>{profilo.nome}</b><span className="m">{zone.length} CAP</span></div>
        <div className="chips">
          {zone.length ? zone.map((z) => <span className="chip" key={z.cap}>{z.cap}{luogo(z.cap)}</span>) : <span className="m">Nessuna zona assegnata</span>}
        </div>
        <p className="m" style={{ margin: '8px 0 0' }}>
          {profilo.ruolo === 'amministratore'
            ? 'Questi sono i CAP in cui vendi. Puoi cambiarli dalla scheda Zone.'
            : 'Questi sono i CAP che ti ha assegnato l’amministratore. Per averne altri chiedili a lui.'}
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
