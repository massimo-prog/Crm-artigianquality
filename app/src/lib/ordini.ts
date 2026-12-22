/** Legge un numero scritto all'italiana ("12,5"). NaN se non è un numero. */
export function numero(s: string): number {
  const t = s.trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

/**
 * Imponibile di una riga: pezzi × peso × prezzo × (1 − sconto/100), arrotondato
 * al centesimo come fa il database (conti interi, senza errori di virgola).
 */
export function imponibile(pezzi: number, pesoKg: number, prezzoKg: number, sconto: number): number {
  const n = BigInt(pezzi) * BigInt(Math.round(pesoKg * 1000)) * BigInt(Math.round(prezzoKg * 100)) * BigInt(10000 - Math.round(sconto * 100));
  const d = 10_000_000n;
  return Number((n + d / 2n) / d) / 100;
}
