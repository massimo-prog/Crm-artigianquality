import { TIPOLOGIE, type DatiAttivita } from './tipi';
import { maiuscola } from './formato';

export const ATTIVITA_VUOTA: DatiAttivita = {
  nome: '', tipologia: 'macelleria', cap: '', indirizzo: '', comune: '', provincia: '', partita_iva: '',
  referente: '', telefono: '', email: '', note: '', valore_stimato: '',
};

/** I campi di un'attività: usati per inserirla e per correggerla. */
export function CampiAttivita({ d, cambia }: { d: DatiAttivita; cambia: (d: DatiAttivita) => void }) {
  const campo = (k: keyof DatiAttivita) => ({
    value: d[k],
    'aria-label': k.replace('_', ' '),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => cambia({ ...d, [k]: e.target.value }),
  });
  return (
    <>
      <input placeholder="Nome attività" {...campo('nome')} />
      <div className="r">
        <select {...campo('tipologia')}>
          {TIPOLOGIE.map((t) => <option key={t} value={t}>{maiuscola(t)}</option>)}
        </select>
        <input placeholder="CAP" inputMode="numeric" maxLength={5} {...campo('cap')} />
      </div>
      <input placeholder="Indirizzo" {...campo('indirizzo')} />
      <div className="r">
        <input placeholder="Comune" {...campo('comune')} />
        <input placeholder="Prov." maxLength={2} autoCapitalize="characters" style={{ flex: '0 0 80px' }} {...campo('provincia')} />
      </div>
      <input placeholder="Persona di riferimento" {...campo('referente')} />
      <div className="r">
        <input type="tel" placeholder="Telefono" {...campo('telefono')} />
        <input type="email" placeholder="Email" {...campo('email')} />
      </div>
      <div className="r">
        <input placeholder="Partita IVA (se la sai)" inputMode="numeric" {...campo('partita_iva')} />
        <input placeholder="Valore stimato €" inputMode="decimal" {...campo('valore_stimato')} />
      </div>
      <textarea rows={2} placeholder="Note generali" {...campo('note')} />
    </>
  );
}
