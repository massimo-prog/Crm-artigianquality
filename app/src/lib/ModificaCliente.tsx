import { useState } from 'react';
import type { Cliente, Profilo } from './tipi';

interface DatiModifica {
  ragione_sociale: string;
  partita_iva: string;
  sedi: (typeof SEDE_VUOTA & { id: number })[];
}

/** Tutto quello che si cambia di un cliente: dati e sedi, una sede in più, l'agente. */
export function ModificaCliente({ c, admin, agenti, attesa, esegui }: {
  c: Cliente;
  admin: boolean;
  agenti: Profilo[];
  attesa: boolean;
  /** Chiama una funzione del database; vero se è riuscita. */
  esegui: (fn: string, args: Record<string, unknown>, ok: string) => Promise<boolean>;
}) {
  function cambiaAgente(agente: string) {
    const nome = agenti.find((a) => a.id === agente)?.nome;
    if (!window.confirm(`Passare ${c.ragione_sociale} a ${nome}? Passano anche le sue opportunità aperte.`)) return;
    esegui('cambia_agente_cliente', { p_cliente: c.id, p_agente: agente }, `${c.ragione_sociale} è ora di ${nome}.`);
  }

  return (
    <div style={{ marginTop: 10 }}>
      <Dati c={c} attesa={attesa} onSalva={(d) => esegui('modifica_cliente', { p_cliente: c.id, p_dati: d }, `Dati di ${d.ragione_sociale.trim()} aggiornati.`)} />
      <NuovaSede attesa={attesa} onSalva={(d) => esegui('aggiungi_sede', { p_cliente: c.id, p_dati: d }, `Sede aggiunta a ${c.ragione_sociale}.`)} />
      {admin ? (
        <label className="m" style={{ marginTop: 8 }}>
          Agente
          <select style={{ margin: '2px 0 0' }} value={c.agente_id} disabled={attesa} onChange={(e) => cambiaAgente(e.target.value)}>
            {!agenti.some((a) => a.id === c.agente_id) && <option value={c.agente_id}>Agente disattivato</option>}
            {agenti.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </select>
        </label>
      ) : (
        <ChiediCambio attesa={attesa} onInvia={(m) => esegui('richiedi_cambio_agente', { p_cliente: c.id, p_motivo: m }, 'Richiesta inviata all’amministratore.')} />
      )}
    </div>
  );
}

/** Correzione dei dati del cliente e delle sue sedi, tutto con un solo salvataggio. */
function Dati({ c, attesa, onSalva }: { c: Cliente; attesa: boolean; onSalva: (d: DatiModifica) => Promise<boolean> }) {
  const [d, setD] = useState<DatiModifica>(() => ({
    ragione_sociale: c.ragione_sociale,
    partita_iva: c.partita_iva,
    sedi: [...c.sedi_cliente].sort((a, b) => Number(b.principale) - Number(a.principale) || a.id - b.id).map((s) => ({
      id: s.id, nome: s.nome, indirizzo: s.indirizzo ?? '', cap: s.cap, comune: s.comune ?? '', provincia: s.provincia ?? '',
    })),
  }));
  const [errore, setErrore] = useState(false);
  const sede = (i: number, k: keyof typeof SEDE_VUOTA) => ({
    value: d.sedi[i][k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setD({ ...d, sedi: d.sedi.map((s, j) => (j === i ? { ...s, [k]: e.target.value } : s)) }),
  });
  const valido = !!d.ragione_sociale.trim() && !!d.partita_iva.trim() && d.sedi.every((s) => /^\d{5}$/.test(s.cap.trim()));
  return (
    <>
      <label className="m">Ragione sociale<input value={d.ragione_sociale} onChange={(e) => setD({ ...d, ragione_sociale: e.target.value })} /></label>
      <label className="m">Partita IVA<input inputMode="numeric" value={d.partita_iva} onChange={(e) => setD({ ...d, partita_iva: e.target.value })} /></label>
      {d.sedi.map((s, i) => (
        <div key={s.id}>
          <label className="m">{d.sedi.length > 1 ? `Sede ${i + 1}` : 'Sede'}<input {...sede(i, 'nome')} /></label>
          <label className="m">Indirizzo<input {...sede(i, 'indirizzo')} /></label>
          <div className="r">
            <label className="m">CAP<input inputMode="numeric" maxLength={5} {...sede(i, 'cap')} /></label>
            <label className="m">Comune<input {...sede(i, 'comune')} /></label>
            <label className="m">Prov.<input maxLength={2} {...sede(i, 'provincia')} /></label>
          </div>
        </div>
      ))}
      <p className="m">Le bozze d’ordine si aggiornano. Gli ordini già inviati restano com’erano.</p>
      {errore && <p className="msg er">Non salvato: il motivo è scritto in alto nella pagina.</p>}
      <button className="b" disabled={attesa || !valido} onClick={async () => setErrore(!(await onSalva(d)))}>Salva i dati</button>
    </>
  );
}

const SEDE_VUOTA = { nome: '', indirizzo: '', cap: '', comune: '', provincia: '' };

function NuovaSede({ attesa, onSalva }: { attesa: boolean; onSalva: (d: typeof SEDE_VUOTA) => Promise<boolean> }) {
  const [d, setD] = useState(SEDE_VUOTA);
  const [aperto, setAperto] = useState(false);
  const campo = (k: keyof typeof d) => ({ value: d[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value }) });
  return (
    <details style={{ marginTop: 8 }} open={aperto} onToggle={(e) => setAperto(e.currentTarget.open)}>
      <summary className="m">Aggiungi una sede</summary>
      <input placeholder="Nome della sede (facoltativo)" {...campo('nome')} />
      <input placeholder="Indirizzo" {...campo('indirizzo')} />
      <div className="r">
        <input placeholder="CAP" inputMode="numeric" maxLength={5} {...campo('cap')} />
        <input placeholder="Comune" {...campo('comune')} />
        <input placeholder="Prov." maxLength={2} {...campo('provincia')} />
      </div>
      <button className="b" disabled={attesa || !/^\d{5}$/.test(d.cap.trim())} onClick={async () => { if (await onSalva(d)) { setD(SEDE_VUOTA); setAperto(false); } }}>Salva sede</button>
    </details>
  );
}

function ChiediCambio({ attesa, onInvia }: { attesa: boolean; onInvia: (motivo: string) => Promise<boolean> }) {
  const [motivo, setMotivo] = useState('');
  const [aperto, setAperto] = useState(false);
  return (
    <details style={{ marginTop: 8 }} open={aperto} onToggle={(e) => setAperto(e.currentTarget.open)}>
      <summary className="m">Chiedi di passarlo a un altro agente</summary>
      <textarea rows={2} placeholder="Motivo, e a chi vorresti passarlo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <button className="b" disabled={attesa || !motivo.trim()} onClick={async () => { if (await onInvia(motivo)) { setMotivo(''); setAperto(false); } }}>Invia richiesta</button>
    </details>
  );
}
