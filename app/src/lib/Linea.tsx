import { lineaDi } from './linee';

const FOTO = import.meta.glob<string>('../prodotti/*.webp', { eager: true, query: '?url', import: 'default' });

/** La fascetta colorata della linea, accanto al nome del prodotto. */
export function Fascetta({ nome }: { nome: string }) {
  const l = lineaDi(nome);
  return l && <span className="fascetta" style={{ background: l.colore }} aria-hidden="true" />;
}

/** La foto del prodotto dal catalogo. */
export function FotoProdotto({ nome }: { nome: string }) {
  const l = lineaDi(nome);
  return l && <img className="foto" src={FOTO[`../prodotti/${l.foto}.webp`]} alt="" width={78} height={60} loading="lazy" />;
}
