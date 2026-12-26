import { useMemo, useState } from 'react';
import { CercaCitta } from '../lib/CercaCitta';
import { nomeComune, type Comune } from '../lib/comuni';
import { maiuscola } from '../lib/formato';
import { linkGoogle, paroleGoogle } from '../lib/google';
import { Msg } from '../lib/Msg';
import type { Messaggio, Profilo } from '../lib/tipi';
import { usaAgenti } from '../lib/usaAgenti';
import { usaComuni } from '../lib/usaComuni';
import { usaMieZone } from '../lib/usaMieZone';
import { usaTipologie } from '../lib/usaTipologie';
import { NuovaOpportunita } from './NuovaOpportunita';

/**
 * Apre la ricerca in Google Maps; il negozio scelto si aggiunge a mano, uno alla volta. I risultati non
 * si leggono da qui: in Europa le condizioni di Google non prevedono la ricerca di nuovi clienti.
 */
export function CercaGoogle({ profilo, admin }: { profilo: Profilo; admin: boolean }) {
  const { comuni, errore } = usaComuni();
  const { mie, errore: erroreZone } = usaMieZone(profilo.id, !admin);
  const agenti = usaAgenti(admin);
  const tipologie = usaTipologie();
  const [categoria, setCategoria] = useState('');
  const [scritte, setScritte] = useState('');
  const [testo, setTesto] = useState('');
  const [citta, setCitta] = useState<Comune | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);

  const miei = useMemo(
    () => [...new Set((mie ?? []).flatMap((z) => comuni?.perZona.get(z) ?? []))].sort((a, b) => a.nome.localeCompare(b.nome, 'it')),
    [mie, comuni],
  );
  const parole = paroleGoogle(categoria, scritte);
  // Una città scritta ma non ancora scelta non deve diventare una ricerca "vicino a me".
  const pronta = !!parole && !testo.trim();
  const scegli = (c: Comune | null) => { setCitta(c); setTesto(''); setMsg(null); };

  return (
    <>
      <div className="c">
        <select aria-label="Categoria da cercare" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          <option value="">Scegli la categoria</option>
          {tipologie.map((t) => <option key={t} value={t}>{maiuscola(t)}</option>)}
        </select>
        <input
          placeholder="Oppure scrivi cosa cerchi, es. gastronomia" aria-label="Parole da cercare"
          value={scritte} onChange={(e) => setScritte(e.target.value)}
        />
        {admin ? (
          <>
            <CercaCitta
              comuni={comuni} errore={errore} testo={testo} placeholder="Città, es. Bologna"
              onTesto={(t) => { setTesto(t); setCitta(null); }} onScegli={scegli}
            />
            <p className="m">{citta ? <>Cerchi a <b>{nomeComune(citta)}</b></> : 'Senza città, Google cerca vicino a te.'}</p>
          </>
        ) : (
          <select aria-label="Città" value={citta ? nomeComune(citta) : ''} onChange={(e) => scegli(miei.find((c) => nomeComune(c) === e.target.value) ?? null)}>
            <option value="">Vicino a me</option>
            {miei.map((c) => <option key={nomeComune(c)} value={nomeComune(c)}>{nomeComune(c)}</option>)}
          </select>
        )}
        {pronta
          ? <a className="b" href={linkGoogle(parole, citta)} target="_blank" rel="noreferrer">Cerca su Google Maps</a>
          : <button className="b" disabled>Cerca su Google Maps</button>}
        <p className="m">Quando trovi un negozio interessante, torna qui e aggiungilo con il modulo qui sotto.</p>
      </div>
      <Msg m={erroreZone ?? msg} />
      <NuovaOpportunita
        key={citta ? nomeComune(citta) : ''} // cambiando città si riparte da un modulo pulito
        profilo={profilo}
        agenti={agenti}
        rapida={{
          tipologia: categoria,
          comune: citta?.nome ?? '',
          provincia: citta?.prov ?? '',
          cap: citta ? citta.zone.find((z) => mie?.includes(z)) ?? citta.zone[0] : '',
        }}
        onCreata={(id, m) => setMsg(id === null ? m : { t: 'Aggiunta. La trovi in Opportunità.' })}
      />
    </>
  );
}
