import { data, euro2, giorni, giorniTra, giorno, oggi } from './formato';
import type { DatiOrdini } from './tipi';

/** Ultimo ordine, ordine medio e tempo di riacquisto di un cliente. */
export function DatiCliente({ c }: { c: DatiOrdini }) {
  if (c.n_ordini === 0) return <div className="m" style={{ marginTop: 8 }}>Nessun ordine inviato</div>;
  return (
    <div className="dati">
      <span><small>Ultimo ordine</small><b>{data(c.ultimo_ordine)}</b><small>{c.n_ordini === 1 ? '1 ordine' : `${c.n_ordini} ordini`}</small></span>
      <span><small>Ordine medio</small><b>{euro2(c.ordine_medio ?? 0)}</b><small>stimato, senza IVA</small></span>
      <span>
        <small>Riordina ogni</small>
        <b>{c.giorni_riacquisto === null ? '—' : giorni(c.giorni_riacquisto)}</b>
        <small>{c.giorni_riacquisto === null ? 'dal secondo ordine' : 'in media'}</small>
      </span>
    </div>
  );
}

/** Di quanto è in ritardo rispetto al suo solito. */
export function Ritardo({ c }: { c: { atteso_il: string | null } }) {
  if (!c.atteso_il) return null;
  return <span className="tag" style={{ display: 'block', marginTop: 6 }}>Di solito avrebbe riordinato entro il {giorno(c.atteso_il)}: è in ritardo di {giorni(giorniTra(c.atteso_il, oggi()))}</span>;
}
