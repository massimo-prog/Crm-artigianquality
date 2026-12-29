import { useEffect, useRef, useState } from 'react';
import { ascolta, puoAscoltare } from './ascolta';
import { comuniCaricati } from './usaComuni';
import { usaTipologie } from './usaTipologie';
import { Msg } from './Msg';
import type { DatiAttivita, Messaggio } from './tipi';

const OBBLIGATORI: [keyof DatiAttivita, string][] = [['nome', 'nome'], ['tipologia', 'categoria'], ['cap', 'CAP']];

/** Una frase dettata (o scritta) che compila i campi dell'opportunità. Non salva niente: si controlla e poi si aggiunge. */
export function Dettatura({ compila }: { compila: (dati: Partial<DatiAttivita>) => DatiAttivita }) {
  const tipologie = usaTipologie();
  const [testo, setTesto] = useState('');
  const [ascolto, setAscolto] = useState<ReturnType<typeof ascolta> | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const attivo = useRef<ReturnType<typeof ascolta> | null>(null);
  const microfono = puoAscoltare();

  useEffect(() => {
    comuniCaricati().catch(() => {}); // pronti quando si finisce di parlare
    return () => attivo.current?.annulla();
  }, []);

  async function leggi(frase: string) {
    try {
      // Caricato solo quando serve.
      const [{ leggiDettato }, comuni] = await Promise.all([import('./dettatura'), comuniCaricati().catch(() => null)]);
      const { dati, avvisi } = leggiDettato(frase, comuni, tipologie);
      const d = compila(dati);
      const mancano = OBBLIGATORI.filter(([k]) => !d[k]).map(([, n]) => n);
      setMsg({
        e: mancano.length > 0,
        t: [mancano.length ? `Ho compilato i campi. Manca ancora: ${mancano.join(', ')}.` : 'Ho compilato i campi: controllali e aggiungi.', ...avvisi].join(' '),
      });
    } catch {
      setMsg({ e: true, t: 'Non riesco a leggere la frase su questo dispositivo: compila i campi a mano.' });
    }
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
      <textarea
        rows={3}
        aria-label="Detta l’opportunità"
        placeholder="Es. Macelleria Da Gino, via Roma 12 a Imola, telefono 0542 123456, referente Mario Rossi, note: richiamare lunedì"
        value={testo}
        readOnly={!!ascolto}
        onChange={(e) => setTesto(e.target.value)}
      />
      <div className="r">
        {microfono && (
          <button type="button" className={ascolto ? 'b ascolta' : 'b'} onClick={() => (ascolto ? ascolto.ferma() : parla())}>
            {ascolto ? 'Ti ascolto… tocca per finire' : testo.trim() ? '🎤 Continua a dettare' : '🎤 Detta'}
          </button>
        )}
        {!ascolto && testo.trim() && <button type="button" className={microfono ? 'b sec' : 'b'} onClick={() => leggi(testo)}>Compila i campi</button>}
      </div>
      {!microfono && !testo.trim() && <div className="m">Tocca il riquadro e detta con il microfono della tastiera, poi tocca Compila i campi.</div>}
      <Msg m={msg} />
    </div>
  );
}
