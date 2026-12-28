import { useCallback, useEffect, useState } from 'react';
import { sb } from './supabase';
import { Fascetta } from './Linea';
import { PASSO_VUOTO, SceltaPasso, type BozzaPasso } from './ProssimoPasso';
import { giorni, giorniTra, giorno, giornoVicino, kg, oggi, quanti } from './formato';
import { nomeBreve } from './linee';
import type { Campione } from './tipi';

/** Com'è andata: ordine arrivato, opportunità persa o ancora niente. */
export function EsitoCampione({ c }: { c: Campione }) {
  if (c.ordine_il) {
    const n = giorniTra(c.consegnato_il, c.ordine_il);
    return <span className="chip st-vinta">Ordine {n === 0 ? 'lo stesso giorno' : `dopo ${giorni(n)}`}</span>;
  }
  return c.persa ? <span className="chip st-persa">Persa</span> : <span className="chip">Nessun ordine ancora</span>;
}

export const ProdottiCampione = ({ nomi }: { nomi: string[] }) => (
  <span className="chips">{nomi.map((n) => <span className="chip" key={n}><Fascetta nome={n} />{nomeBreve(n)}</span>)}</span>
);

/** "2 campioni, 0,6 kg" */
export const quantita = (n: number, peso: number) => `${quanti(n, 'campione', 'campioni')}, ${kg(peso)}`;

/** Nella scheda di un'opportunità o di un cliente: i campioni dati e il modulo per registrarne altri. */
export function CampioniScheda({ opportunita, cliente, attesa, sola, esegui }: {
  opportunita?: number;
  cliente?: number;
  attesa: boolean;
  /** Si possono solo leggere. */
  sola?: boolean;
  esegui: (fn: string, args: Record<string, unknown>, ok: string) => Promise<boolean>;
}) {
  const [campioni, setCampioni] = useState<Campione[] | null>(null);
  const [aperto, setAperto] = useState(false);

  const carica = useCallback(async () => {
    // Se non si carica, il resto della scheda si usa comunque.
    const { data } = await sb().rpc('campioni_elenco', { p_opportunita: opportunita ?? null, p_cliente: cliente ?? null });
    setCampioni((data as Campione[] | null) ?? null);
  }, [opportunita, cliente]);
  useEffect(() => {
    carica();
  }, [carica]);

  if (!campioni || (sola && campioni.length === 0)) return null;

  async function togli(c: Campione) {
    if (!window.confirm(`Togliere i campioni del ${giorno(c.consegnato_il)}? Non conteranno più; nello storico resta scritto.`)) return;
    if (await esegui('togli_campioni', { p_id: c.id }, 'Campioni tolti.')) carica();
  }

  return (
    <div className="c">
      <div className="row">
        <b>Campioni</b>
        {campioni.length > 1 && <span className="m">In tutto {quantita(campioni.reduce((t, c) => t + c.prodotti.length, 0), campioni.reduce((t, c) => t + Number(c.kg), 0))}</span>}
      </div>
      {campioni.length === 0 && <div className="m">Nessun campione registrato.</div>}
      {campioni.map((c) => (
        <div className="passo" key={c.id}>
          <div className="row"><span>{giorno(c.consegnato_il)}</span><EsitoCampione c={c} /></div>
          <div className="m">{quantita(c.prodotti.length, c.kg)}</div>
          <ProdottiCampione nomi={c.prodotti} />
          {c.note && <div className="nota m">{c.note}</div>}
          {/* Quelli dati prima di diventare cliente restano dell'opportunità. */}
          {!sola && (opportunita || c.cliente_id) && <div className="link"><button disabled={attesa} onClick={() => togli(c)}>Togli</button></div>}
        </div>
      ))}
      {!sola && (
        <details style={{ marginTop: 8 }} open={aperto} onToggle={(e) => setAperto(e.currentTarget.open)}>
          <summary className="m">Registra i campioni dati</summary>
          {aperto && (
            <ModuloCampioni
              attesa={attesa}
              onSalva={async (args, ok) => {
                if (await esegui('registra_campioni', { p_opportunita: opportunita ?? null, p_cliente: cliente ?? null, ...args }, ok)) {
                  setAperto(false);
                  carica();
                }
              }}
            />
          )}
        </details>
      )}
    </div>
  );
}

function ModuloCampioni({ attesa, onSalva }: { attesa: boolean; onSalva: (args: Record<string, unknown>, ok: string) => void }) {
  const [listino, setListino] = useState<string[] | null>(null);
  const [scelti, setScelti] = useState<string[]>([]);
  const [quando, setQuando] = useState(oggi);
  const [note, setNote] = useState('');
  const [passo, setPasso] = useState<BozzaPasso>(PASSO_VUOTO);

  useEffect(() => {
    sb().from('prodotti').select('nome').eq('attivo', true).order('id').then(({ data }) => setListino([...new Set(((data ?? []) as { nome: string }[]).map((p) => p.nome))]));
  }, []);

  return (
    <>
      <span className="m">Quali prodotti ha assaggiato? Puoi sceglierne più di uno</span>
      {listino === null ? <p className="m">Caricamento…</p> : (
        <div className="seg">
          {listino.map((n) => {
            const si = scelti.includes(n);
            return (
              <button key={n} type="button" className={si ? 'on' : ''} aria-pressed={si} onClick={() => setScelti(si ? scelti.filter((x) => x !== n) : [...scelti, n])}>
                <Fascetta nome={n} />{nomeBreve(n)}
              </button>
            );
          })}
        </div>
      )}
      <label className="m">Quando<input type="date" max={oggi()} value={quando} onChange={(e) => setQuando(e.target.value)} /></label>
      <input aria-label="Nota" placeholder="Nota (facoltativa), ad esempio: ha apprezzato la Mora Mora" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      <div style={{ marginBottom: 8 }}>
        <span className="m">Quando lo risenti? Finisce in Agenda</span>
        <SceltaPasso p={passo} cambia={setPasso} facoltativo />
      </div>
      <button
        className="b"
        disabled={attesa || scelti.length === 0 || !quando}
        onClick={() => onSalva({
          p_prodotti: scelti, p_consegnato: quando, p_note: note,
          ...(passo.quando && { p_passo_il: passo.quando, p_passo: passo.testo }),
        }, passo.quando ? `Campioni registrati. Prossimo passo: ${giornoVicino(passo.quando)}.` : 'Campioni registrati.')}
      >
        Salva i campioni
      </button>
    </>
  );
}
