import { useState } from 'react';
import { CampiAzione, istante, type BozzaAzione } from './CampiAzione';
import { dataOra, oggi } from './formato';
import { NOMI_AZIONE, type Azione } from './tipi';

/** Registra una telefonata, visita o email. Il prossimo passo ha la sua sezione nella scheda. */
export function RegistraAzione({ passoIl, attesa, onSalva }: {
  /** Il prossimo passo già fissato (AAAA-MM-GG), se c'è. */
  passoIl: string | null;
  attesa: boolean;
  /** Riceve i parametri comuni a registra_azione e registra_azione_cliente, e il messaggio da mostrare. */
  onSalva: (args: Record<string, unknown>, ok: string) => Promise<boolean>;
}) {
  const [bozza, setBozza] = useState<BozzaAzione>({ tipo: 'telefonata', quando: '', note: '' });

  async function registra() {
    const fatto = `${NOMI_AZIONE[bozza.tipo]} ${bozza.tipo === 'altro' ? 'registrato' : 'registrata'}.`;
    if (await onSalva({ p_tipo: bozza.tipo, p_note: bozza.note, p_quando: istante(bozza.quando) }, fatto)) {
      setBozza({ tipo: bozza.tipo, quando: '', note: '' });
    }
  }

  return (
    <div className="c">
      <b>Registra un’azione</b>
      <CampiAzione a={bozza} cambia={setBozza} />
      {passoIl && passoIl <= oggi() && (
        <div className="m" style={{ marginBottom: 8 }}>Salvando, il prossimo passo già fissato risulta fatto.</div>
      )}
      <button className="b" disabled={attesa || !bozza.note.trim()} onClick={registra}>Salva nello storico</button>
    </div>
  );
}

/** Azioni e passaggi, dal più recente. */
export function Storico({ azioni }: { azioni: Azione[] }) {
  return (
    <div className="c">
      <b>Storico</b>
      {azioni.length === 0 && <div className="m">Ancora nessuna azione registrata.</div>}
      {azioni.map((a) => (a.tipo === 'evento' ? (
        <div className="passo m" key={a.id}>{dataOra(a.quando)} · {a.note}</div>
      ) : (
        <div className="passo azione" key={a.id}>
          <b>{NOMI_AZIONE[a.tipo]}</b> <span className="m">{dataOra(a.quando)}{a.autore_nome ? ` · ${a.autore_nome}` : ''}</span>
          <div className="nota">{a.note}</div>
        </div>
      )))}
    </div>
  );
}
