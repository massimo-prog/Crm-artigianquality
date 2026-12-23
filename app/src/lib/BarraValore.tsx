/** Una riga con il suo valore scritto e la barra in proporzione al più alto dell'elenco. */
export function BarraValore({ nome, valore, testo, massimo, children }: {
  nome: React.ReactNode;
  valore: number;
  /** Il valore come si legge, ad esempio "12,5 kg". */
  testo: string;
  massimo: number;
  /** Dettagli sotto la barra. */
  children?: React.ReactNode;
}) {
  return (
    <>
      <span className="row"><span>{nome}</span><b className="fisso">{testo}</b></span>
      <span className="barra" aria-hidden="true"><span style={{ width: `${massimo > 0 ? Math.max((valore / massimo) * 100, valore > 0 ? 1 : 0) : 0}%` }} /></span>
      {children && <span className="m">{children}</span>}
    </>
  );
}
