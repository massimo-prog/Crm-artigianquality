import type { DatiAttivita } from './tipi';
import { ChiediTipologia, GestisciTipologie } from './GestisciTipologie';
import { tipologieCambiate, usaTipologie } from './usaTipologie';
import { maiuscola } from './formato';

export const ATTIVITA_VUOTA: DatiAttivita = {
  nome: '', tipologia: '', cap: '', indirizzo: '', comune: '', provincia: '', partita_iva: '',
  referente: '', telefono: '', email: '', note: '', volume_stimato_kg: '',
};

/** I campi di un'attività: usati per inserirla e per correggerla. "breve" lascia solo quelli che servono per aggiungerla in fretta. */
export function CampiAttivita({ d, cambia, admin, breve = false }: {
  d: DatiAttivita;
  cambia: (d: DatiAttivita) => void;
  admin: boolean;
  breve?: boolean;
}) {
  const tipologie = usaTipologie();
  // Una categoria tolta dall'elenco resta scelta dove era già usata.
  const scelte = !d.tipologia || tipologie.includes(d.tipologia) ? tipologie : [d.tipologia, ...tipologie];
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
          {!d.tipologia && <option value="">Categoria</option>}
          {scelte.map((t) => <option key={t} value={t}>{maiuscola(t)}</option>)}
        </select>
        <input placeholder="CAP" inputMode="numeric" maxLength={5} {...campo('cap')} />
      </div>
      {!admin && !breve && <ChiediTipologia />}
      {admin && !breve && (
        <GestisciTipologie
          tipologie={tipologie}
          onAggiunta={(t) => { cambia({ ...d, tipologia: t }); tipologieCambiate(); }}
          onTolta={(t) => { if (d.tipologia === t) cambia({ ...d, tipologia: '' }); tipologieCambiate(); }}
        />
      )}
      <input placeholder="Indirizzo" {...campo('indirizzo')} />
      <div className="r">
        <input placeholder="Comune" {...campo('comune')} />
        <input placeholder="Prov." maxLength={2} autoCapitalize="characters" style={{ flex: '0 0 80px' }} {...campo('provincia')} />
      </div>
      {breve ? (
        <>
          <input type="tel" placeholder="Telefono" {...campo('telefono')} />
          {d.email && <input type="email" placeholder="Email" {...campo('email')} />}
          {d.partita_iva && <input placeholder="Partita IVA" inputMode="numeric" {...campo('partita_iva')} />}
        </>
      ) : (
        <>
          <input placeholder="Persona di riferimento" {...campo('referente')} />
          <div className="r">
            <input type="tel" placeholder="Telefono" {...campo('telefono')} />
            <input type="email" placeholder="Email" {...campo('email')} />
          </div>
          <div className="r">
            <input placeholder="Partita IVA (se la sai)" inputMode="numeric" {...campo('partita_iva')} />
            <input placeholder="Volume stimato, kg al mese" inputMode="decimal" {...campo('volume_stimato_kg')} />
          </div>
          <textarea rows={2} placeholder="Note generali" {...campo('note')} />
        </>
      )}
    </>
  );
}
