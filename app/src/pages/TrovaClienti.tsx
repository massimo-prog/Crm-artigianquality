import { useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import type { Config, Messaggio, Profilo } from '../lib/tipi';
import { CercaGoogle } from './CercaGoogle';

/** Ricerca di nuovi clienti su Google Maps: l'amministratore la accende e la spegne per tutti. */
export function TrovaClienti({ profilo, config, onConfig }: { profilo: Profilo; config: Config | null; onConfig: () => void }) {
  const admin = profilo.ruolo === 'amministratore';
  const accesa = config?.ricerca_clienti === true;
  return (
    <>
      {admin && <Interruttore accesa={accesa} onCambiata={onConfig} />}
      {accesa && <CercaGoogle profilo={profilo} admin={admin} />}
    </>
  );
}

function Interruttore({ accesa, onCambiata }: { accesa: boolean; onCambiata: () => void }) {
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);

  async function cambia() {
    if (!accesa && !window.confirm('Accendere la ricerca per te e per tutti gli agenti?')) return;
    setAttesa(true);
    const { error } = await sb().from('config').update({ ricerca_clienti: !accesa }).eq('id', true);
    setAttesa(false);
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    onCambiata();
  }

  const privacy = (
    <p className="m">
      Molte botteghe sono ditte individuali e i loro dati sono personali. Prima di contattarle vanno definiti con il consulente
      privacy la base giuridica, l’informativa e il controllo del Registro delle opposizioni.
    </p>
  );
  if (accesa) {
    return (
      <details className="c">
        <summary><b>Ricerca accesa per tutti gli agenti</b></summary>
        {privacy}
        <Msg m={msg} />
        <button className="b sec" disabled={attesa} onClick={cambia}>Spegni la ricerca</button>
      </details>
    );
  }
  return (
    <div className="c">
      <b>La ricerca di nuovi clienti è spenta</b>
      <p className="m">
        Apre la ricerca in Google Maps per categoria e città; i negozi interessanti si aggiungono alle opportunità con un modulo breve.
      </p>
      {privacy}
      <Msg m={msg} />
      <button className="b" disabled={attesa} onClick={cambia}>Accendi la ricerca</button>
    </div>
  );
}
