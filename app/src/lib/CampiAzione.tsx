import type { TipoAzione } from './tipi';
import { NOMI_AZIONE } from './tipi';
import { adessoLocale } from './formato';

export interface BozzaAzione {
  tipo: TipoAzione;
  /** Vuoto finché non si cambia la data: vale il momento in cui si salva. */
  quando: string;
  note: string;
}

const TIPI: TipoAzione[] = ['telefonata', 'visita', 'email', 'altro'];

/** Tipo, data e nota di una telefonata, visita o email. */
export function CampiAzione({ a, cambia }: { a: BozzaAzione; cambia: (a: BozzaAzione) => void }) {
  return (
    <>
      <div className="seg">
        {TIPI.map((t) => (
          <button key={t} type="button" className={a.tipo === t ? 'on' : ''} aria-pressed={a.tipo === t} onClick={() => cambia({ ...a, tipo: t })}>
            {NOMI_AZIONE[t]}
          </button>
        ))}
      </div>
      <textarea rows={3} placeholder="Nota: cosa vi siete detti, cosa fare dopo" value={a.note} onChange={(e) => cambia({ ...a, note: e.target.value })} />
      <label className="m">
        Quando
        <input type="datetime-local" value={a.quando || adessoLocale()} onChange={(e) => cambia({ ...a, quando: e.target.value })} />
      </label>
    </>
  );
}

/** L'ora scritta sul dispositivo diventa un istante preciso; se manca vale adesso. */
export const istante = (locale: string): string => (locale ? new Date(locale) : new Date()).toISOString();
