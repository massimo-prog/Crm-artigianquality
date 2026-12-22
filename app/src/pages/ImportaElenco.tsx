import { useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { leggiCsv, leggiFile, leggiRighe, MAX_RIGHE, type Cella, type RigaImport } from '../lib/importa';
import type { Messaggio } from '../lib/tipi';
import { usaTipologie } from '../lib/usaTipologie';

interface Esito {
  importazione_id: string;
  inserite: number;
  scoperte: number;
  scartate: { riga: number; nome: string | null; motivo: string }[];
}

/** Amministratore: carica un elenco (Excel, CSV o incollato). Le opportunità nascono libere. */
export function ImportaElenco({ onFatto }: { onFatto: () => void }) {
  const tipologie = usaTipologie();
  const [da, setDa] = useState('');
  const [righe, setRighe] = useState<RigaImport[]>([]);
  const [incolla, setIncolla] = useState('');
  const [esito, setEsito] = useState<Esito | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);

  function prepara(tabella: Cella[][]) {
    const r = leggiRighe(tabella, tipologie);
    if (r.length === 0) throw new Error('L’elenco è vuoto.');
    if (r.length > MAX_RIGHE) throw new Error(`Al massimo ${MAX_RIGHE} righe per volta: questo elenco ne ha ${r.length}.`);
    setRighe(r);
    setEsito(null);
    setMsg(null);
  }

  async function prova(f: () => Promise<Cella[][]> | Cella[][]) {
    try {
      prepara(await f());
    } catch (e) {
      setRighe([]);
      setMsg({ e: true, t: testoErrore(e) });
    }
  }

  async function importa() {
    if (!da.trim()) return setMsg({ e: true, t: 'Scrivi da dove arriva l’elenco, ad esempio il nome della fiera.' });
    setAttesa(true);
    const { data, error } = await sb().rpc('importa_opportunita', { p_righe: righe.map((r) => r.dati), p_provenienza: da });
    setAttesa(false);
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    const r = data as Esito;
    // Il database conta le righe ricevute: qui si torna al numero di riga del file.
    setEsito({ ...r, scartate: r.scartate.map((s) => ({ ...s, riga: righe[s.riga - 1].riga })) });
    setRighe([]);
    setIncolla('');
    setMsg(null);
    onFatto();
  }

  async function annulla() {
    if (!esito || !window.confirm('Togliere le opportunità appena importate? Quelle già prese da un agente restano.')) return;
    const { data, error } = await sb().rpc('annulla_importazione', { p_importazione: esito.importazione_id });
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setEsito(null);
    setMsg({ t: `Importazione annullata: ${data} opportunità tolte.` });
    onFatto();
  }

  const senzaCap = righe.filter((r) => !/^\d{5}$/.test(r.dati.cap ?? '')).length;

  return (
    <details className="c">
      <summary><b>Importa elenco</b></summary>
      <p className="m">
        Un file Excel (.xlsx) o CSV con i titoli nella prima riga. Servono almeno <b>Nome</b> e <b>CAP</b>. Riconosco anche Tipo, Indirizzo,
        Comune, Provincia, Referente, Telefono, Email, Partita IVA e Note.
      </p>
      <label className="m">
        Da dove arriva
        <input placeholder="Es. Fiera di Bologna, marzo" value={da} onChange={(e) => setDa(e.target.value)} />
      </label>
      <label className="m">
        File
        <input
          type="file"
          accept=".xlsx,.xls,.csv,.txt"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) prova(() => leggiFile(f));
          }}
        />
      </label>
      <details>
        <summary className="m">Oppure incolla le righe</summary>
        <textarea rows={4} placeholder={'Nome; Tipo; CAP\nMacelleria Da Mario; Macelleria; 40121'} value={incolla} onChange={(e) => setIncolla(e.target.value)} />
        <button className="b sec" disabled={!incolla.trim()} onClick={() => prova(() => leggiCsv(incolla))}>Controlla</button>
      </details>
      <Msg m={msg} />
      {righe.length > 0 && (
        <div className="msg ok">
          <b>{righe.length} righe trovate</b>
          {senzaCap > 0 && <div className="tag">{senzaCap} senza un CAP valido: non verranno importate.</div>}
          <div className="sc">
            <table>
              <thead><tr><th>Nome</th><th>Tipo</th><th>CAP</th><th>Comune</th></tr></thead>
              <tbody>
                {righe.slice(0, 5).map((r) => (
                  <tr key={r.riga}><td>{r.dati.nome || '—'}</td><td>{r.dati.tipologia}</td><td>{r.dati.cap || '—'}</td><td>{r.dati.comune || '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          {righe.length > 5 && <p className="m">e altre {righe.length - 5}</p>}
          <button className="b" style={{ marginTop: 8 }} disabled={attesa} onClick={importa}>{attesa ? 'Importazione…' : 'Importa'}</button>
        </div>
      )}
      {esito && (
        <div className="msg ok" role="status">
          <b>{esito.inserite} opportunità importate</b>, visibili agli agenti della loro zona.
          {esito.scoperte > 0 && <div>In zone senza agente: {esito.scoperte}. {esito.scoperte === 1 ? 'La' : 'Le'} trovi in “Zone scoperte”.</div>}
          {esito.scartate.length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary>{esito.scartate.length === 1 ? '1 riga non importata' : `${esito.scartate.length} righe non importate`}</summary>
              {esito.scartate.map((s) => <div key={s.riga}>Riga {s.riga}{s.nome ? `, ${s.nome}` : ''}: {s.motivo}</div>)}
            </details>
          )}
          {esito.inserite > 0 && <button className="b sec" style={{ marginTop: 8 }} onClick={annulla}>Annulla questa importazione</button>}
        </div>
      )}
    </details>
  );
}
