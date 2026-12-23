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

/**
 * Legge un importo in euro come lo si scrive in Italia: "1.234,56", "1234,56",
 * "1.234" (milleduecentotrentaquattro), "1234.56". NaN se non è un importo.
 */
export function importo(s: string): number {
  const t = s.replace(/[€\s]/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) return Number(t.replaceAll('.', '').replace(',', '.'));
  return /^\d+([.,]\d{1,2})?$/.test(t) ? Number(t.replace(',', '.')) : NaN;
}

/** Il contrario: "1.234,56", o vuoto se manca. */
export const importoScritto = (n: number | null | undefined): string =>
  n == null ? '' : Number(n).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });
