/** I motivi più comuni di un'opportunità persa, da toccare invece di scrivere. */
export const MOTIVI = ['Prezzo troppo alto', 'Ha già un fornitore', 'Non è interessato', 'Non risponde', 'Quantità troppo piccole'];
export const ALTRO_MOTIVO = 'Altro motivo';

/** Il testo salvato: il motivo scelto e, se c'è, il dettaglio. */
export const componiMotivo = (scelto: string, dettaglio: string): string =>
  [scelto, dettaglio.trim()].filter(Boolean).join(': ');

/** Quante volte ricorre ogni motivo, dal più frequente. Quelli scritti a mano finiscono in "Altro motivo", in fondo. */
export function contaMotivi(motivi: (string | null)[]): [string, number][] {
  const conta = new Map<string, number>();
  for (const t of motivi) {
    const m = MOTIVI.find((x) => t === x || t?.startsWith(`${x}: `)) ?? ALTRO_MOTIVO;
    conta.set(m, (conta.get(m) ?? 0) + 1);
  }
  return [...conta].sort((a, b) => Number(a[0] === ALTRO_MOTIVO) - Number(b[0] === ALTRO_MOTIVO) || b[1] - a[1]);
}
