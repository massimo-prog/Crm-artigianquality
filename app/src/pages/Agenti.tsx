import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { gestioneUtenti, passwordProvvisoria } from '../lib/funzioni';
import { data, oggi, perc } from '../lib/formato';
import { nomeRuolo, vende, type Aliquota, type Messaggio, type Profilo, type Ruolo } from '../lib/tipi';
import { FatturatoAgenti } from './Fatturato';
import { LavoroAgenti } from './LavoroAgenti';
import { Provvigioni } from './Provvigioni';

/** Scheda amministratore: lavoro, fatturato e provvigioni di ogni agente, gestione degli account. */
export function Agenti({ profilo, onProfilo, onOrdine }: { profilo: Profilo; onProfilo: () => void; onOrdine: (id: number) => void }) {
  const [vista, setVista] = useState<'lavoro' | 'fatturato' | 'provvigioni' | 'account'>('lavoro');
  return (
    <>
      <div className="seg" role="group" aria-label="Agenti">
        <button className={vista === 'lavoro' ? 'on' : ''} aria-pressed={vista === 'lavoro'} onClick={() => setVista('lavoro')}>Lavoro</button>
        <button className={vista === 'fatturato' ? 'on' : ''} aria-pressed={vista === 'fatturato'} onClick={() => setVista('fatturato')}>Obiettivi</button>
        <button className={vista === 'provvigioni' ? 'on' : ''} aria-pressed={vista === 'provvigioni'} onClick={() => setVista('provvigioni')}>Provvigioni</button>
        <button className={vista === 'account' ? 'on' : ''} aria-pressed={vista === 'account'} onClick={() => setVista('account')}>Account e aliquote</button>
      </div>
      {vista === 'lavoro' && <LavoroAgenti profilo={profilo} onOrdine={onOrdine} />}
      {vista === 'fatturato' && <FatturatoAgenti />}
      {vista === 'provvigioni' && <Provvigioni admin onOrdine={onOrdine} />}
      {vista === 'account' && <Account mioId={profilo.id} onProfilo={onProfilo} />}
    </>
  );
}

/** Account degli agenti, sub-agenti e aliquote. */
function Account({ mioId, onProfilo }: { mioId: string; onProfilo: () => void }) {
  const [profili, setProfili] = useState<Profilo[]>([]);
  const [aliquote, setAliquote] = useState<Aliquota[]>([]);
  const [nCap, setNCap] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [aperto, setAperto] = useState<string | null>(null);

  const carica = useCallback(async () => {
    const [p, a, z] = await Promise.all([
      sb().from('profili').select('*').order('nome'),
      sb().from('aliquote').select('*').order('valida_dal', { ascending: false }),
      sb().from('zone_cap').select('agente_id'),
    ]);
    const err = p.error ?? a.error ?? z.error;
    if (err) return setMsg({ e: true, t: testoErrore(err) });
    setProfili(p.data as Profilo[]);
    setAliquote(a.data as Aliquota[]);
    const conta: Record<string, number> = {};
    (z.data as { agente_id: string }[]).forEach((r) => (conta[r.agente_id] = (conta[r.agente_id] ?? 0) + 1));
    setNCap(conta);
  }, []);

  useEffect(() => {
    carica();
  }, [carica]);

  const agenti = profili.filter(vende);
  const nAdmin = profili.filter((p) => p.ruolo === 'amministratore').length;
  const nome = (id: string | null) => profili.find((p) => p.id === id)?.nome ?? '';

  async function aggiorna(id: string, campi: Partial<Profilo>, ok: string) {
    const { error } = await sb().from('profili').update(campi).eq('id', id);
    setMsg(error ? { e: true, t: testoErrore(error) } : { t: ok });
    carica();
    if (!error) onProfilo(); // se è il proprio profilo, aggiorna anche la scheda Impostazioni
  }

  function rendiAmministratore(p: Profilo) {
    if (!window.confirm(
      `Rendere ${p.nome} amministratore? Vedrà i dati di tutti e potrà modificare agenti, zone, provvigioni e impostazioni. Resta anche agente, con le sue zone e le sue provvigioni.`,
    )) return;
    aggiorna(p.id, { ruolo: 'amministratore', anche_agente: true }, `${p.nome} è ora amministratore e agente. Al prossimo accesso dovrà attivare la verifica in due passaggi.`);
  }

  function togliAmministratore(p: Profilo) {
    if (!window.confirm(`Togliere a ${p.nome} il ruolo di amministratore? Resta agente e vedrà solo i propri dati.`)) return;
    aggiorna(p.id, { ruolo: 'agente' }, `${p.nome} è ora solo agente.`);
  }

  return (
    <>
      <Msg m={msg} />
      <NuovoAgente agenti={agenti} onCreato={(t) => { setMsg({ t }); carica(); }} onErrore={(t) => setMsg({ e: true, t })} />
      <p className="m">{agenti.length} agenti · {nAdmin === 1 ? '1 amministratore' : `${nAdmin} amministratori`}</p>
      {profili.map((p) => {
        const storia = aliquote.filter((a) => a.agente_id === p.id);
        const inVigore = storia.find((a) => a.valida_dal <= oggi());
        const haSub = profili.some((s) => s.capo_agente_id === p.id);
        return (
          <div className="c" key={p.id}>
            <div className="row">
              <b>{p.nome}</b>
              <span className={'chip' + (p.attivo ? '' : ' off')}>
                {p.ruolo !== 'agente' ? nomeRuolo(p) : p.capo_agente_id ? 'Sub-agente' : haSub ? 'Capo agente' : 'Agente'}
                {p.attivo ? '' : ' · disattivato'}
              </span>
            </div>
            <div className="m">{p.email}</div>
            {vende(p) && (
              <>
                <div className="m">
                  {nCap[p.id] === 1 ? '1 zona' : `${nCap[p.id] ?? 0} zone`}
                  {inVigore && ` · provvigione ${perc(inVigore.provvigione_diretta)}, su sub-agenti ${perc(inVigore.provvigione_sub)}`}
                  {p.capo_agente_id && ` · sub-agente di ${nome(p.capo_agente_id)}`}
                </div>
                {haSub ? (
                  <div className="m" style={{ marginTop: 8 }}>
                    Sub-agenti: {profili.filter((s) => s.capo_agente_id === p.id).map((s) => s.nome).join(', ')}
                  </div>
                ) : (
                  <select
                    style={{ margin: '8px 0 0' }}
                    value={p.capo_agente_id ?? ''}
                    onChange={(e) => aggiorna(p.id, { capo_agente_id: e.target.value || null }, 'Capo agente aggiornato: vale per le fatture da oggi in poi.')}
                  >
                    <option value="">Agente diretto</option>
                    {agenti
                      .filter((x) => x.id !== p.id && !x.capo_agente_id)
                      .map((x) => <option key={x.id} value={x.id}>Sub-agente di {x.nome}</option>)}
                  </select>
                )}
              </>
            )}
            <details open={aperto === p.id} onToggle={(e) => (e.currentTarget.open ? setAperto(p.id) : aperto === p.id && setAperto(null))} style={{ marginTop: 8 }}>
              <summary className="m">Gestisci</summary>
              {vende(p) && (
                <NuovaAliquota agente={p} storia={storia} onFatto={(m) => { setMsg(m); carica(); }} />
              )}
              {p.ruolo === 'amministratore' && (
                <button
                  className="b sec"
                  style={{ marginTop: 8 }}
                  onClick={() =>
                    aggiorna(
                      p.id,
                      { anche_agente: !p.anche_agente },
                      p.anche_agente
                        ? `${p.nome} è ora solo amministratore.`
                        : `${p.nome} è ora anche agente: assegna le città dalla scheda Zone.`,
                    )
                  }
                >
                  {p.anche_agente ? 'Togli il ruolo di agente' : 'Rendi anche agente'}
                </button>
              )}
              {p.ruolo === 'agente' && p.attivo && (
                <button className="b sec" style={{ marginTop: 8 }} onClick={() => rendiAmministratore(p)}>Rendi amministratore</button>
              )}
              {p.ruolo === 'amministratore' && p.id !== mioId && (
                <button className="b sec" style={{ marginTop: 8 }} onClick={() => togliAmministratore(p)}>Togli il ruolo di amministratore</button>
              )}
              <ReimpostaPassword profilo={p} onFatto={setMsg} />
              <button
                className="b sec"
                style={{ marginTop: 8 }}
                onClick={() =>
                  aggiorna(p.id, { attivo: !p.attivo }, p.attivo ? `${p.nome} disattivato: non vede più alcun dato.` : `${p.nome} riattivato.`)
                }
              >
                {p.attivo ? 'Disattiva account' : 'Riattiva account'}
              </button>
            </details>
          </div>
        );
      })}
    </>
  );
}

function NuovoAgente({ agenti, onCreato, onErrore }: { agenti: Profilo[]; onCreato: (t: string) => void; onErrore: (t: string) => void }) {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(passwordProvvisoria);
  const [ruolo, setRuolo] = useState<Ruolo>('agente');
  const [capo, setCapo] = useState('');
  const [attesa, setAttesa] = useState(false);

  async function crea() {
    if (!nome.trim() || !/^\S+@\S+\.\S+$/.test(email.trim()) || password.length < 8) {
      return onErrore('Inserisci nome, un’email valida e una password di almeno 8 caratteri.');
    }
    setAttesa(true);
    try {
      const { id } = await gestioneUtenti<{ id: string }>({ azione: 'crea', nome: nome.trim(), email: email.trim(), password, ruolo, capo_agente_id: ruolo === 'agente' && capo ? capo : null });
      if (ruolo === 'logistica') {
        // La funzione server pubblicata prima di questo ruolo crea un agente: qui si corregge, senza doverla ripubblicare.
        const { error } = await sb().from('profili').update({ ruolo }).eq('id', id);
        if (error) throw new Error(`L’account di ${nome.trim()} è stato creato, ma come agente: disattivalo. Dettaglio: ${testoErrore(error)}`);
      }
      onCreato(`Account creato per ${nome.trim()}. Comunica email e password provvisoria: ${password}`);
      setNome('');
      setEmail('');
      setCapo('');
      setPassword(passwordProvvisoria());
    } catch (e) {
      onErrore(testoErrore(e));
    }
    setAttesa(false);
  }

  return (
    <details className="c">
      <summary><b>Nuovo account</b></summary>
      <input placeholder="Nome e cognome" value={nome} onChange={(e) => setNome(e.target.value)} />
      <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <label className="m">Password provvisoria (si potrà cambiare da Impostazioni)</label>
      <div className="r">
        <input value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="button" className="b sec auto" style={{ marginBottom: 8 }} onClick={() => setPassword(passwordProvvisoria())}>Nuova</button>
      </div>
      <div className="r">
        <select value={ruolo} onChange={(e) => setRuolo(e.target.value as Ruolo)}>
          <option value="agente">Agente</option>
          <option value="logistica">Logistica</option>
          <option value="amministratore">Amministratore</option>
        </select>
        {ruolo === 'agente' && (
          <select value={capo} onChange={(e) => setCapo(e.target.value)}>
            <option value="">Agente diretto</option>
            {agenti.filter((a) => !a.capo_agente_id && a.attivo).map((a) => (
              <option key={a.id} value={a.id}>Sub-agente di {a.nome}</option>
            ))}
          </select>
        )}
      </div>
      {ruolo === 'logistica' && <p className="m" style={{ marginTop: 0 }}>Vede solo gli ordini inviati: può correggerli e segnarli spediti con il valore della fattura.</p>}
      <button className="b" disabled={attesa} onClick={crea}>{attesa ? 'Creazione…' : 'Crea account'}</button>
    </details>
  );
}

function NuovaAliquota({ agente, storia, onFatto }: { agente: Profilo; storia: Aliquota[]; onFatto: (m: Messaggio) => void }) {
  const ultima = storia[0];
  const [dir, setDir] = useState(String(ultima?.provvigione_diretta ?? 10));
  const [sub, setSub] = useState(String(ultima?.provvigione_sub ?? 2));
  const [dal, setDal] = useState(oggi());

  async function salva() {
    const d = parseFloat(dir.replace(',', '.'));
    const s = parseFloat(sub.replace(',', '.'));
    if (!(d >= 0 && d <= 100) || !(s >= 0 && s <= 100) || !dal) {
      return onFatto({ e: true, t: 'Aliquote tra 0 e 100 e una data di validità.' });
    }
    const { error } = await sb()
      .from('aliquote')
      .upsert({ agente_id: agente.id, provvigione_diretta: d, provvigione_sub: s, valida_dal: dal }, { onConflict: 'agente_id,valida_dal' });
    onFatto(error ? { e: true, t: testoErrore(error) } : { t: `Aliquote di ${agente.nome} valide dal ${data(dal)}.` });
  }

  return (
    <>
      <div className="r" style={{ marginTop: 6 }}>
        <div><label className="m">Provvigione %</label><input inputMode="decimal" value={dir} onChange={(e) => setDir(e.target.value)} /></div>
        <div><label className="m">Su sub-agenti %</label><input inputMode="decimal" value={sub} onChange={(e) => setSub(e.target.value)} /></div>
        <div><label className="m">Valida dal</label><input type="date" value={dal} onChange={(e) => setDal(e.target.value)} /></div>
      </div>
      <button className="b" onClick={salva}>Salva aliquote</button>
      <p className="m" style={{ margin: '6px 0 0' }}>Una nuova aliquota vale per le fatture dalla sua data: le provvigioni passate non cambiano.</p>
      {storia.length > 0 && (
        <div className="sc" style={{ marginTop: 6 }}>
          <table>
            <thead><tr><th>Valida dal</th><th>Diretta</th><th>Sub-agenti</th></tr></thead>
            <tbody>
              {storia.map((a) => (
                <tr key={a.id}><td>{data(a.valida_dal)}</td><td>{perc(a.provvigione_diretta)}</td><td>{perc(a.provvigione_sub)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function ReimpostaPassword({ profilo, onFatto }: { profilo: Profilo; onFatto: (m: Messaggio) => void }) {
  const [attesa, setAttesa] = useState(false);
  async function reimposta() {
    const pw = passwordProvvisoria();
    setAttesa(true);
    try {
      await gestioneUtenti({ azione: 'reimposta_password', utente_id: profilo.id, password: pw });
      onFatto({ t: `Nuova password provvisoria per ${profilo.nome}: ${pw}` });
    } catch (e) {
      onFatto({ e: true, t: testoErrore(e) });
    }
    setAttesa(false);
  }
  return (
    <button className="b sec" style={{ marginTop: 8 }} disabled={attesa} onClick={reimposta}>
      Reimposta password
    </button>
  );
}
