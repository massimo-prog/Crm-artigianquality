import { useEffect, useRef, useState } from 'react';
import { ascolta, puoAscoltare } from './ascolta';
import { comuniCaricati } from './usaComuni';
import { usaTipologie } from './usaTipologie';
import { leggiPosto, trovaLink, unisciLink, type Posto } from './link';
import { testoErrore } from './errori';
import { Msg } from './Msg';
import type { DatiAttivita, Messaggio } from './tipi';

const OBBLIGATORI: [keyof DatiAttivita, string][] = [['nome', 'nome'], ['tipologia', 'categoria'], ['cap', 'CAP']];

/** I campi che un link può riempire: il modulo breve mostra email e partita IVA solo se ci sono. */
const BREVI: (keyof DatiAttivita)[] = ['nome', 'tipologia', 'cap', 'indirizzo', 'comune', 'provincia', 'telefono', 'email', 'partita_iva'];

/**
 * Una frase dettata o scritta, o il link di Google Maps o del sito di un negozio, che compila i campi dell'opportunità.
 * Non salva niente: si controlla e poi si aggiunge. Con "soloLink" c'è solo la casella del link.
 */
export function Dettatura({ compila, soloLink = false }: { compila: (dati: Partial<DatiAttivita>) => DatiAttivita; soloLink?: boolean }) {
  const tipologie = usaTipologie();
  const [testo, setTesto] = useState('');
  const [ascolto, setAscolto] = useState<ReturnType<typeof ascolta> | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const attivo = useRef<ReturnType<typeof ascolta> | null>(null);
  const giro = useRef(0);
  const attesa = useRef<ReturnType<typeof setTimeout>>(undefined);
  const microfono = !soloLink && puoAscoltare();

  useEffect(() => {
    comuniCaricati().catch(() => {}); // pronti quando si finisce di parlare
    return () => {
      attivo.current?.annulla();
      clearTimeout(attesa.current);
    };
  }, []);

  async function leggi(frase: string) {
    const mio = ++giro.current;
    const link = trovaLink(frase);
    let erroreLink = '';
    let posto: Posto = { dati: {}, avviso: '' };
    try {
      if (link) {
        setMsg({ t: 'Leggo il link…' });
        try {
          posto = await leggiPosto(link, await comuniCaricati().catch(() => null));
        } catch (e) {
          erroreLink = testoErrore(e);
        }
      }
      // Caricato solo quando serve.
      const [{ leggiDettato }, comuni] = await Promise.all([import('./dettatura'), comuniCaricati().catch(() => null)]);
      if (mio !== giro.current) return; // nel frattempo il testo è cambiato
      const resto = leggiDettato(link ? frase.replace(link, ' ') : frase, comuni, tipologie);
      const { dati, avvisi } = link ? unisciLink(posto.dati, resto, tipologie) : resto;
      if (erroreLink && !Object.keys(dati).length) return setMsg({ e: true, t: erroreLink });
      const d = compila(soloLink ? Object.fromEntries(BREVI.filter((k) => dati[k]).map((k) => [k, dati[k]])) : dati);
      const mancano = OBBLIGATORI.filter(([k]) => !d[k]).map(([, n]) => n);
      setMsg({
        e: mancano.length > 0 || !!erroreLink,
        t: [erroreLink, mancano.length ? `Ho compilato i campi. Manca ancora: ${mancano.join(', ')}.` : 'Ho compilato i campi: controllali e aggiungi.', posto.avviso, ...avvisi].filter(Boolean).join(' '),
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
    clearTimeout(attesa.current);
    // Se invece lo si scrive a mano, si aspetta che sia finito.
    if (link && link !== trovaLink(testo)) attesa.current = setTimeout(() => leggi(t), t.length - testo.length > 8 ? 0 : 1200);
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
          placeholder="Incolla il link di Google Maps o il sito del negozio"
          aria-label="Link del negozio"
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
          Puoi anche incollare un link: quello del negozio su Google Maps (tocca Condividi, poi Copia) o il suo sito.
        </div>
      )}
      </>)}
      <Msg m={msg} />
    </div>
  );
}
