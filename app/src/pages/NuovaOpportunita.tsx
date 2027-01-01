import { useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { ATTIVITA_VUOTA, CampiAttivita } from '../lib/CampiAttivita';
import { Dettatura } from '../lib/Dettatura';
import { CampiAzione, istante, type BozzaAzione } from '../lib/CampiAzione';
import type { DatiAttivita, Messaggio, Profilo } from '../lib/tipi';

type Esito = { esito: 'creata' | 'doppione' | 'serve_richiesta' | 'richiesta'; id?: number; messaggio?: string };
const LIBERA = 'libera';

/** Solo i campi toccati a mano: gli altri seguono i dati di partenza quando cambiano. */
const modificati = (nuovi: DatiAttivita, prima: DatiAttivita, scritti: Partial<DatiAttivita>): Partial<DatiAttivita> => ({
  ...scritti,
  ...Object.fromEntries(Object.entries(nuovi).filter(([k, v]) => v !== prima[k as keyof DatiAttivita])),
});

/**
 * Inserimento a mano. Se l'agente non può farlo da solo, diventa una richiesta all'amministratore.
 * Con "rapida" il modulo è breve, resta aperto e parte dai dati già noti: serve per aggiungere più negozi di fila.
 */
export function NuovaOpportunita({ profilo, agenti, onCreata, rapida }: {
  profilo: Profilo;
  agenti: Profilo[];
  onCreata: (id: number | null, m: Messaggio) => void;
  rapida?: Partial<DatiAttivita>;
}) {
  const admin = profilo.ruolo === 'amministratore';
  const azioneVuota = (): BozzaAzione => ({ tipo: 'telefonata', quando: '', note: '' });
  const [aperto, setAperto] = useState(!!rapida);
  const [scritti, setScritti] = useState<Partial<DatiAttivita>>({});
  const d: DatiAttivita = { ...ATTIVITA_VUOTA, ...rapida, ...scritti };
  const dettati = useRef<Partial<DatiAttivita>>({});
  const [giro, setGiro] = useState(0);
  const [azione, setAzione] = useState<BozzaAzione>(azioneVuota);
  const [aChi, setAChi] = useState('');
  const [domanda, setDomanda] = useState<Esito | null>(null);
  const [motivo, setMotivo] = useState('');
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);

  /** I campi letti dalla frase. Correggendo la frase, spariscono quelli di prima che non ci sono più. */
  function compila(dati: Partial<DatiAttivita>): DatiAttivita {
    const tenuti = Object.fromEntries(Object.entries(scritti).filter(([k, v]) => v !== dettati.current[k as keyof DatiAttivita]));
    const nuovi = { ...tenuti, ...dati };
    dettati.current = dati;
    setScritti(nuovi);
    setDomanda(null);
    return { ...ATTIVITA_VUOTA, ...rapida, ...nuovi };
  }

  function azzera() {
    dettati.current = {};
    setGiro(giro + 1);
    setScritti({});
    setAzione(azioneVuota());
    setAChi('');
    setDomanda(null);
    setMotivo('');
    setMsg(null);
    setAperto(!!rapida);
  }

  async function invia(extra: { p_conferma?: boolean; p_motivo?: string } = {}) {
    setAttesa(true);
    const { data, error } = await sb().rpc('inserisci_opportunita', {
      p_dati: d,
      p_agente: admin && aChi ? aChi : null,
      p_libera: !admin && aChi === LIBERA,
      p_azione: azione.note.trim() ? { ...azione, quando: istante(azione.quando) } : null,
      ...extra,
    });
    setAttesa(false);
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setMsg(null);
    const r = data as Esito;
    if (r.esito === 'doppione' || r.esito === 'serve_richiesta') return setDomanda(r);
    azzera();
    if (r.esito === 'creata') onCreata(r.id!, { t: 'Opportunità inserita.' });
    else onCreata(null, { t: 'Richiesta inviata. Trovi la risposta nella scheda Richieste.' });
  }

  return (
    <details className="c" open={aperto} onToggle={(e) => setAperto(e.currentTarget.open)}>
      <summary><b>{rapida ? 'Aggiungi un negozio trovato' : 'Nuova opportunità'}</b></summary>
      {aperto && <Dettatura key={giro} compila={compila} soloLink={!!rapida} />}
      <CampiAttivita admin={admin} d={d} breve={!!rapida} cambia={(x) => { setScritti(modificati(x, d, scritti)); setDomanda(null); }} />
      <label className="m">
        A chi va
        <select value={aChi} onChange={(e) => setAChi(e.target.value)}>
          {admin ? (
            <>
              <option value="">Libera: la prende un agente della zona</option>
              {agenti.map((a) => <option key={a.id} value={a.id}>{a.id === profilo.id ? `${a.nome} (io)` : a.nome}</option>)}
            </>
          ) : (
            <>
              <option value="">A me</option>
              <option value={LIBERA}>Libera: la prende un agente della zona</option>
            </>
          )}
        </select>
      </label>
      {!rapida && (
        <details>
          <summary className="m">Aggiungi un contatto già avvenuto (facoltativo)</summary>
          <CampiAzione a={azione} cambia={setAzione} />
        </details>
      )}
      <Msg m={msg} />
      {domanda ? (
        <div className="msg er">
          <b>{domanda.messaggio}</b>
          {domanda.esito === 'serve_richiesta' ? (
            <>
              <textarea rows={2} style={{ marginTop: 8 }} placeholder="Perché dovrebbe andare a te?" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              <button className="b" disabled={attesa || !motivo.trim()} onClick={() => invia({ p_motivo: motivo })}>Invia richiesta all’amministratore</button>
            </>
          ) : (
            <button className="b" style={{ marginTop: 8 }} disabled={attesa} onClick={() => invia({ p_conferma: true })}>Inserisci lo stesso</button>
          )}
          <button className="b sec" style={{ marginTop: 8 }} onClick={() => setDomanda(null)}>Annulla</button>
        </div>
      ) : (
        <button className="b" disabled={attesa} onClick={() => invia()}>{attesa ? 'Salvataggio…' : 'Aggiungi opportunità'}</button>
      )}
    </details>
  );
}
