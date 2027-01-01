import { useEffect, useRef, useState } from 'react';
import { ascolta, puoAscoltare } from './ascolta';
import { comuniCaricati } from './usaComuni';
import { usaTipologie } from './usaTipologie';
import { apriLink, leggiLink, trovaLink, unisciLink } from './linkMaps';
import { testoErrore } from './errori';
import { Msg } from './Msg';
import type { DatiAttivita, Messaggio } from './tipi';

const OBBLIGATORI: [keyof DatiAttivita, string][] = [['nome', 'nome'], ['tipologia', 'categoria'], ['cap', 'CAP']];

/** I campi del modulo breve: gli altri non si vedrebbero. */
const BREVI: (keyof DatiAttivita)[] = ['nome', 'tipologia', 'cap', 'indirizzo', 'comune', 'provincia', 'telefono'];

/**
 * Una frase dettata o scritta, o il link di un posto di Google Maps, che compila i campi dell'opportunità.
 * Non salva niente: si controlla e poi si aggiunge. Con "soloLink" c'è solo la casella del link.
 */
export function Dettatura({ compila, soloLink = false }: { compila: (dati: Partial<DatiAttivita>) => DatiAttivita; soloLink?: boolean }) {
  const tipologie = usaTipologie();
  const [testo, setTesto] = useState('');
  const [ascolto, setAscolto] = useState<ReturnType<typeof ascolta> | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const attivo = useRef<ReturnType<typeof ascolta> | null>(null);
  const giro = useRef(0);
  const microfono = !soloLink && puoAscoltare();

  useEffect(() => {
    comuniCaricati().catch(() => {}); // pronti quando si finisce di parlare
    return () => attivo.current?.annulla();
  }, []);

  async function leggi(frase: string) {
    const mio = ++giro.current;
    const link = trovaLink(frase);
    let erroreLink = '';
    let posto: Partial<DatiAttivita> = {};
    try {
      if (link) {
        setMsg({ t: 'Leggo il link di Google Maps…' });
        try {
          posto = leggiLink(await apriLink(link), await comuniCaricati().catch(() => null));
          if (!posto.nome && !posto.indirizzo) erroreLink = 'In questo link non c’è il nome di un’attività: aprila in Google Maps e usa Condividi.';
        } catch (e) {
          erroreLink = testoErrore(e);
        }
      }
      // Caricato solo quando serve.
      const [{ leggiDettato }, comuni] = await Promise.all([import('./dettatura'), comuniCaricati().catch(() => null)]);
      if (mio !== giro.current) return; // nel frattempo il testo è cambiato
      const resto = leggiDettato(link ? frase.replace(link, ' ') : frase, comuni, tipologie);
      const { dati, avvisi } = link ? unisciLink(posto, resto, tipologie) : resto;
      if (erroreLink && !Object.keys(dati).length) return setMsg({ e: true, t: erroreLink });
      const d = compila(soloLink ? Object.fromEntries(BREVI.filter((k) => dati[k]).map((k) => [k, dati[k]])) : dati);
      const mancano = OBBLIGATORI.filter(([k]) => !d[k]).map(([, n]) => n);
      setMsg({
        e: mancano.length > 0 || !!erroreLink,
        t: [erroreLink, mancano.length ? `Ho compilato i campi. Manca ancora: ${mancano.join(', ')}.` : 'Ho compilato i campi: controllali e aggiungi.', link && !erroreLink && !d.telefono ? 'Il telefono nel link non c’è: se lo sai, scrivilo.' : '', ...avvisi].filter(Boolean).join(' '),
      });
    } catch {
      setMsg({ e: true, t: 'Non riesco a leggere la frase su questo dispositivo: compila i campi a mano.' });
    }
  }

  function scrivi(t: string) {
    setTesto(t);
    giro.current++;
    setMsg(null);
    // Appena si incolla un link i campi si compilano da soli.
    const link = trovaLink(t);
    if (link && link !== trovaLink(testo)) leggi(t);
    else if (soloLink && !link && t.trim().length > 10) setMsg({ e: true, t: 'Non è un link di Google Maps: nel negozio tocca Condividi, poi Copia.' });
  }

  function parla() {
    const prima = testo.trim();
    const intero = (t: string) => [prima, t].filter(Boolean).join(' ');
    setMsg(null);
    try {
      attivo.current = ascolta((t) => setTesto(intero(t)), (t, errore) => {
        attivo.current = null;
        setAscolto(null);
        if (t) leggi(intero(t));
        else if (errore) setMsg({ e: true, t: errore });
      });
      setAscolto(attivo.current);
    } catch {
      setMsg({ e: true, t: 'Il microfono non parte: usa quello della tastiera.' });
    }
  }

  return (
    <div className="detta">
      {soloLink ? (
        <input
          placeholder="Incolla qui il link del negozio da Google Maps"
          aria-label="Link di Google Maps"
          autoComplete="off"
          value={testo}
          onChange={(e) => scrivi(e.target.value)}
        />
      ) : (<>
      <textarea
        rows={3}
        aria-label="Detta l’opportunità"
        placeholder="Es. Macelleria Da Gino, via Roma 12 a Imola, telefono 0542 123456, referente Mario Rossi, note: richiamare lunedì"
        value={testo}
        readOnly={!!ascolto}
        onChange={(e) => scrivi(e.target.value)}
      />
      <div className="r">
        {microfono && (
          <button type="button" className={ascolto ? 'b ascolta' : 'b'} onClick={() => (ascolto ? ascolto.ferma() : parla())}>
            {ascolto ? 'Ti ascolto… tocca per finire' : testo.trim() ? '🎤 Continua a dettare' : '🎤 Detta'}
          </button>
        )}
        {!ascolto && testo.trim() && <button type="button" className={microfono ? 'b sec' : 'b'} onClick={() => leggi(testo)}>Compila i campi</button>}
      </div>
      {!testo.trim() && (
        <div className="m">
          {!microfono && 'Tocca il riquadro e detta con il microfono della tastiera, poi tocca Compila i campi. '}
          Puoi anche incollare il link di un negozio da Google Maps: in Maps tocca Condividi, poi Copia.
        </div>
      )}
      </>)}
      <Msg m={msg} />
    </div>
  );
}
