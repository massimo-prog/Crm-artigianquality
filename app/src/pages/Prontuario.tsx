import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { quanti } from '../lib/formato';
import { cercaSchede, leggiFonti } from '../lib/prontuario';
import type { Messaggio, SchedaProntuario, SezioneProntuario } from '../lib/tipi';

const SEZIONI: [SezioneProntuario, string][] = [['obiezioni', 'Obiezioni'], ['confronti', 'Confronti'], ['punti_forti', 'Punti forti']];

/** Le risposte da dare al cliente. Gli agenti leggono, l'amministratore scrive e pubblica. */
export function Prontuario({ admin }: { admin: boolean }) {
  const [schede, setSchede] = useState<SchedaProntuario[] | null>(null);
  const [sezione, setSezione] = useState<SezioneProntuario>('obiezioni');
  const [cerca, setCerca] = useState('');
  const [aperta, setAperta] = useState<number | null>(null);
  const [modifica, setModifica] = useState<number | 'nuova' | null>(null);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);

  const carica = useCallback(async () => {
    const { data, error } = await sb().rpc('prontuario_elenco');
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setSchede(data as SchedaProntuario[]);
  }, []);
  useEffect(() => {
    carica();
  }, [carica]);

  async function esegui(fn: string, args: Record<string, unknown>, fatto: (r: unknown) => string) {
    setAttesa(true);
    const { data, error } = await sb().rpc(fn, args);
    setAttesa(false);
    if (error) {
      setMsg({ e: true, t: testoErrore(error) });
      return false;
    }
    setMsg({ t: fatto(data) });
    setModifica(null);
    await carica();
    return true;
  }
  const salva = (id: number | null, d: Bozza) =>
    esegui('salva_scheda_prontuario', { p_id: id, p: d }, () => (d.pubblicata ? 'Scheda salvata: gli agenti la vedono.' : 'Bozza salvata: gli agenti non la vedono.'));

  const tutte = schede ?? [];
  const cercando = cerca.trim() !== '';
  const visibili = cercando ? cercaSchede(tutte, cerca) : tutte.filter((s) => s.sezione === sezione);
  const pronte = tutte.filter((s) => !s.pubblicata && !s.da_verificare).length;
  const daConfermare = tutte.filter((s) => s.da_verificare).length;

  return (
    <>
      {admin && pronte + daConfermare > 0 && (
        <div className="c">
          <b>{quanti(pronte + daConfermare, 'scheda in bozza', 'schede in bozza')}</b>
          <p className="m">
            Gli agenti vedono solo le schede pubblicate.
            {daConfermare > 0 && ` ${daConfermare === 1 ? 'Una ha' : `${daConfermare} hanno`} qualcosa da confermare: si pubblicano dopo, una alla volta.`}
          </p>
          {pronte > 0 && (
            <button className="b" disabled={attesa} onClick={() => {
              if (window.confirm(`Pubblicare ${quanti(pronte, 'scheda', 'schede')} per tutti gli agenti?`)) {
                esegui('pubblica_prontuario', {}, (n) => `${quanti(Number(n), 'scheda pubblicata', 'schede pubblicate')}.`);
              }
            }}>Pubblica quelle pronte ({pronte})</button>
          )}
        </div>
      )}
      <input type="search" placeholder="Cerca, es. prezzo, nitriti, IGP" aria-label="Cerca nel prontuario" value={cerca} onChange={(e) => setCerca(e.target.value)} />
      {!cercando && (
        <div className="seg" style={{ marginTop: 0 }}>
          {SEZIONI.map(([k, n]) => <button key={k} className={sezione === k ? 'on' : ''} aria-pressed={sezione === k} onClick={() => setSezione(k)}>{n}</button>)}
        </div>
      )}
      <Msg m={msg} />
      {schede === null ? !msg && <p className="m">Caricamento…</p> : visibili.length === 0 && (
        <p className="m">{cercando ? 'Nessuna scheda con queste parole.' : 'Ancora nessuna scheda in questa sezione.'}</p>
      )}
      {visibili.map((s) => (
        <div className="c" key={s.id}>
          <button className="apri" aria-expanded={aperta === s.id} onClick={() => { setAperta(aperta === s.id ? null : s.id); setModifica(null); setMsg(null); }}>
            <span className="row">
              <b className="titolo-scheda">{s.titolo}</b>
              {admin && !s.pubblicata && <span className={s.da_verificare ? 'chip off' : 'chip'}>{s.da_verificare ? 'da confermare' : 'bozza'}</span>}
            </span>
          </button>
          {aperta === s.id && (modifica === s.id ? (
            <Modulo inizio={s} attesa={attesa} onSalva={(d) => salva(s.id, d)} onAnnulla={() => setModifica(null)} />
          ) : (
            <>
              <Testo s={s} />
              {admin && (
                <div className="link">
                  <button onClick={() => setModifica(s.id)}>Modifica</button>
                  <button disabled={attesa} onClick={() => {
                    if (window.confirm(`Togliere la scheda "${s.titolo}"?`)) esegui('togli_scheda_prontuario', { p_id: s.id }, () => 'Scheda tolta.');
                  }}>Togli</button>
                </div>
              )}
            </>
          ))}
        </div>
      ))}
      {schede !== null && (admin ? (
        <div className="c">
          <button className="apri" aria-expanded={modifica === 'nuova'} onClick={() => { setModifica(modifica === 'nuova' ? null : 'nuova'); setMsg(null); }}><b>Aggiungi una scheda</b></button>
          {modifica === 'nuova' && <Modulo inizio={{ ...VUOTA, sezione }} attesa={attesa} onSalva={(d) => salva(null, d)} onAnnulla={() => setModifica(null)} />}
        </div>
      ) : <Manca />)}
    </>
  );
}

function Testo({ s }: { s: SchedaProntuario }) {
  const fonti = leggiFonti(s.fonti);
  return (
    <div style={{ marginTop: 8 }}>
      <div className="azione nota da-dire">{s.risposta}</div>
      {s.approfondimento && <><h3>Da sapere</h3><div className="nota">{s.approfondimento}</div></>}
      {s.evita && <><h3>Da evitare</h3><div className="nota">{s.evita}</div></>}
      {s.da_verificare && <div className="msg er nota"><b>Da confermare</b>{'\n'}{s.da_verificare}</div>}
      {fonti.length > 0 && (
        <p className="m">
          Fonti: {fonti.map((f, i) => (
            <span key={i}>{i > 0 && ' · '}{f.url ? <a href={f.url} target="_blank" rel="noreferrer">{f.nome}</a> : f.nome}</span>
          ))}
        </p>
      )}
    </div>
  );
}

type Bozza = Omit<SchedaProntuario, 'id'>;
const VUOTA: Bozza = { sezione: 'obiezioni', titolo: '', risposta: '', approfondimento: null, evita: null, fonti: null, da_verificare: null, pubblicata: false };

function Modulo({ inizio, attesa, onSalva, onAnnulla }: { inizio: Bozza; attesa: boolean; onSalva: (d: Bozza) => void; onAnnulla: () => void }) {
  const [d, setD] = useState<Bozza>(inizio);
  const daConfermare = !!d.da_verificare?.trim();
  const area = (k: 'risposta' | 'approfondimento' | 'evita' | 'fonti' | 'da_verificare', nome: string, righe: number, lungo = 2000) => (
    <label className="m">{nome}
      <textarea rows={righe} maxLength={lungo} value={d[k] ?? ''} onChange={(e) => setD({ ...d, [k]: e.target.value })} />
    </label>
  );
  return (
    <div style={{ marginTop: 8 }}>
      <label className="m">Sezione
        <select value={d.sezione} onChange={(e) => setD({ ...d, sezione: e.target.value as SezioneProntuario })}>
          {SEZIONI.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
      </label>
      <label className="m">Domanda o titolo<input maxLength={160} value={d.titolo} onChange={(e) => setD({ ...d, titolo: e.target.value })} /></label>
      {area('risposta', 'Cosa dire al cliente', 5)}
      {area('approfondimento', 'Da sapere (facoltativo)', 5, 4000)}
      {area('evita', 'Da evitare (facoltativo)', 3)}
      {area('fonti', 'Fonti, una per riga: nome | indirizzo (facoltativo)', 3)}
      {area('da_verificare', 'Da confermare, lo vedi solo tu: svuotalo quando è a posto', 4)}
      <label className="spunta m" style={{ display: 'flex' }}>
        <input type="checkbox" checked={d.pubblicata && !daConfermare} disabled={daConfermare} onChange={(e) => setD({ ...d, pubblicata: e.target.checked })} />
        {daConfermare ? 'Pubblicabile quando non resta niente da confermare' : 'Visibile agli agenti'}
      </label>
      <div className="r" style={{ marginTop: 8 }}>
        <button className="b sec" onClick={onAnnulla}>Annulla</button>
        <button className="b" disabled={attesa || !d.titolo.trim() || !d.risposta.trim()} onClick={() => onSalva({ ...d, pubblicata: d.pubblicata && !daConfermare })}>Salva</button>
      </div>
    </div>
  );
}

/** L'agente segnala una domanda senza risposta: arriva all'amministratore tra le richieste. */
function Manca() {
  const [testo, setTesto] = useState('');
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);

  async function invia() {
    setAttesa(true);
    const { error } = await sb().rpc('richiedi_altro', { p_oggetto: 'Domanda per il prontuario', p_motivo: testo });
    setAttesa(false);
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setTesto('');
    setMsg({ t: 'Inviata. La risposta arriva nella scheda Richieste.' });
  }

  return (
    <div className="c">
      <label><b>Ti hanno fatto una domanda che qui non c’è?</b>
        <textarea rows={2} maxLength={1000} style={{ marginTop: 8 }} placeholder="Scrivila come te l’ha detta il cliente" value={testo} onChange={(e) => setTesto(e.target.value)} />
      </label>
      <button className="b sec" disabled={attesa || !testo.trim()} onClick={invia}>Invia all’amministratore</button>
      <Msg m={msg} />
    </div>
  );
}
