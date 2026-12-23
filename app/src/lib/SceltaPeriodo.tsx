import { giorniFa } from './formato';

const PERIODI = { 30: 'Ultimi 30 giorni', 90: 'Ultimi 90 giorni', 365: 'Ultimi 12 mesi', 0: 'Da sempre' } as const;
export type Periodo = keyof typeof PERIODI;
/** Il primo giorno del periodo (AAAA-MM-GG), nullo per "da sempre". */
export const inizio = (p: Periodo) => (p === 0 ? null : giorniFa(p));

export function SceltaPeriodo({ nome = 'Periodo', periodo, onCambia }: { nome?: string; periodo: Periodo; onCambia: (p: Periodo) => void }) {
  return (
    <label className="m">
      {nome}
      <select style={{ marginTop: 2 }} value={periodo} onChange={(e) => onCambia(Number(e.target.value) as Periodo)}>
        {([30, 90, 365, 0] as Periodo[]).map((p) => <option key={p} value={p}>{PERIODI[p]}</option>)}
      </select>
    </label>
  );
}
