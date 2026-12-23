import { useEffect, useState } from 'react';
import { sb } from './supabase';
import { Fascetta } from './Linea';
import { giorno, kg, quanti } from './formato';
import type { ProdottoCliente } from './tipi';

/** Cosa compra il cliente e cosa del listino non ha ancora provato. */
export function ProdottiCliente({ id }: { id: number }) {
  const [righe, setRighe] = useState<ProdottoCliente[] | null>(null);
  useEffect(() => {
    // Se non si carica, il resto della scheda si usa comunque.
    sb().rpc('prodotti_cliente', { p_cliente: id }).then(({ data }) => setRighe(data as ProdottoCliente[] | null));
  }, [id]);
  if (!righe?.length) return null;

  const comprati = righe.filter((p) => p.ordini > 0);
  const mancano = righe.filter((p) => p.ordini === 0);
  return (
    <div className="c">
      <b>Prodotti</b>
      {comprati.length === 0 ? <div className="m">Non ha ancora ordinato nulla.</div> : comprati.map((p) => (
        <div className="passo" key={p.nome}>
          <div className="row"><span><Fascetta nome={p.nome} />{p.nome}</span><b className="fisso">{kg(p.kg)}</b></div>
          <div className="m">{quanti(p.ordini, 'ordine', 'ordini')}, ultimo il {giorno(p.ultimo)}</div>
        </div>
      ))}
      {comprati.length > 0 && (mancano.length === 0 ? <p className="m">Ha già comprato tutti i prodotti del listino.</p> : (
        <details style={{ marginTop: 8 }} open>
          <summary className="m">Non ha ancora comprato ({mancano.length})</summary>
          {mancano.map((p) => (
            <div className="row" style={{ padding: '4px 0' }} key={p.nome}>
              <span><Fascetta nome={p.nome} />{p.nome}</span>
              <span className="m">{p.assaggiato_il ? `assaggiato il ${giorno(p.assaggiato_il)}` : 'mai provato'}</span>
            </div>
          ))}
        </details>
      ))}
    </div>
  );
}
