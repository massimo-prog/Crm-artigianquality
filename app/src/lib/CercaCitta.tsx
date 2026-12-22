import { cercaComuni, nomeComune, type Comune, type Comuni } from './comuni';

/** Campo in cui si scrive una città, con i comuni trovati da toccare. */
export function CercaCitta({ comuni, errore, testo, onTesto, onScegli, placeholder }: {
  comuni: Comuni | null;
  errore: boolean;
  testo: string;
  onTesto: (t: string) => void;
  onScegli: (c: Comune) => void;
  placeholder: string;
}) {
  const conCifre = /^\s*\d/.test(testo);
  const trovati = comuni && !conCifre ? cercaComuni(comuni, testo) : [];
  return (
    <>
      <input
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        autoCorrect="off"
        value={testo}
        onChange={(e) => onTesto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && trovati.length) onScegli(trovati[0]);
        }}
      />
      {trovati.length > 0 && (
        <div className="seg" style={{ marginTop: 0 }}>
          {trovati.map((c) => <button type="button" key={nomeComune(c)} onClick={() => onScegli(c)}>{nomeComune(c)}</button>)}
        </div>
      )}
      {!conCifre && testo.trim().length > 1 && trovati.length === 0 && (
        <div className="m" style={{ marginBottom: 8 }}>
          {errore ? 'Elenco delle città non disponibile: scrivi il CAP.' : comuni ? 'Nessun comune con questo nome. Se è una frazione, scrivi il comune oppure il CAP.' : 'Caricamento delle città…'}
        </div>
      )}
    </>
  );
}
