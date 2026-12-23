import { mesePiu, nomeMese, oggi } from './formato';

export const meseCorrente = () => `${oggi().slice(0, 7)}-01`;

/** Questo mese e i dodici precedenti. */
export function SceltaMese({ mese, onCambia }: { mese: string; onCambia: (m: string) => void }) {
  return (
    <label className="m">
      Mese
      <select style={{ marginTop: 2 }} value={mese} onChange={(e) => onCambia(e.target.value)}>
        {Array.from({ length: 13 }, (_, i) => mesePiu(meseCorrente(), -i)).map((m) => <option key={m} value={m}>{nomeMese(m)}</option>)}
      </select>
    </label>
  );
}
