import { useState } from 'react';
import { giorniFa, giorno, giornoVicino, oggi } from './formato';
import type { Passo } from './tipi';

export interface BozzaPasso {
  /** AAAA-MM-GG; vuoto se non si fissa nulla. */
  quando: string;
  testo: string;
}
export const PASSO_VUOTO: BozzaPasso = { quando: '', testo: '' };

const SCELTE: [string, number][] = [['Domani', 1], ['Fra una settimana', 7], ['Fra due settimane', 14], ['Fra un mese', 30]];

/** Giorno e cosa fare, con le date più comuni a portata di dito. */
export function SceltaPasso({ p, cambia, facoltativo }: { p: BozzaPasso; cambia: (p: BozzaPasso) => void; facoltativo?: boolean }) {
  return (
    <>
      <div className="seg">
        {SCELTE.map(([nome, n]) => {
          const g = giorniFa(-n);
          return (
            <button key={n} type="button" className={p.quando === g ? 'on' : ''} aria-pressed={p.quando === g}
              onClick={() => cambia({ ...p, quando: facoltativo && p.quando === g ? '' : g })}>
              {nome}
            </button>
          );
        })}
      </div>
      <label className="m">
        {facoltativo ? 'Oppure scegli il giorno (facoltativo)' : 'Oppure scegli il giorno'}
        <input type="date" min={oggi()} max={giorniFa(-730)} value={p.quando} onChange={(e) => cambia({ ...p, quando: e.target.value })} />
      </label>
      {p.quando && (
        <input aria-label="Cosa fare" placeholder="Cosa fare, ad esempio: richiamare per i campioni" maxLength={500} value={p.testo} onChange={(e) => cambia({ ...p, testo: e.target.value })} />
      )}
    </>
  );
}

/** Il prossimo passo già fissato, se c'è, e il modulo per fissarlo o spostarlo. */
export function ProssimoPasso({ p, titolo = 'Fissa il prossimo passo', aperto, attesa, sola, onSalva, onTogli }: {
  p: Passo;
  titolo?: string;
  /** Se non c'è ancora un passo, mostra subito il modulo senza doverlo aprire. */
  aperto?: boolean;
  attesa?: boolean;
  /** Si può solo leggere. */
  sola?: boolean;
  onSalva: (p: BozzaPasso) => Promise<boolean>;
  onTogli: () => void;
}) {
  return (
    <>
      {p.passo_il && (
        <div className="passo azione" style={{ marginTop: 8 }}>
          <b className={p.passo_il < oggi() ? 'scaduto' : ''}>{p.passo_il < oggi() ? `Era per il ${giorno(p.passo_il)}` : <Maiuscolo t={giornoVicino(p.passo_il)} />}</b>
          <div className="nota">{p.passo}</div>
        </div>
      )}
      {!sola && (aperto && !p.passo_il
        ? <CampiPasso testo="" attesa={attesa} onSalva={onSalva} />
        : <ModuloPasso titolo={p.passo_il ? 'Sposta o cambia' : titolo} testo={p.passo ?? ''} attesa={attesa} onSalva={onSalva} onTogli={p.passo_il ? onTogli : undefined} />)}
    </>
  );
}

const Maiuscolo = ({ t }: { t: string }) => <>{t.charAt(0).toUpperCase() + t.slice(1)}</>;

/** Giorno, cosa fare e il pulsante per salvare. */
function CampiPasso({ testo, attesa, onSalva }: { testo: string; attesa?: boolean; onSalva: (p: BozzaPasso) => Promise<boolean> }) {
  const [d, setD] = useState<BozzaPasso>({ quando: '', testo });
  return (
    <>
      <SceltaPasso p={d} cambia={setD} />
      <button className="b" disabled={attesa || !d.quando} onClick={() => onSalva(d)}>Salva in Agenda</button>
    </>
  );
}

export function ModuloPasso({ titolo, testo, attesa, onSalva, onTogli }: {
  titolo: string;
  /** Cosa fare, già scritto. */
  testo: string;
  attesa?: boolean;
  onSalva: (p: BozzaPasso) => Promise<boolean>;
  onTogli?: () => void;
}) {
  const [aperto, setAperto] = useState(false);
  return (
    <details style={{ marginTop: 8 }} open={aperto} onToggle={(e) => { if (e.currentTarget.open !== aperto) setAperto(e.currentTarget.open); }}>
      <summary className="m">{titolo}</summary>
      {aperto && <CampiPasso testo={testo} attesa={attesa} onSalva={async (d) => { const ok = await onSalva(d); if (ok) setAperto(false); return ok; }} />}
      {onTogli && <button className="b sec" style={{ marginTop: 8 }} disabled={attesa} onClick={onTogli}>Togli dall’Agenda</button>}
    </details>
  );
}
