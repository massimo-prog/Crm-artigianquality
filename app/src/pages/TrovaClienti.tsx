import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { testoErrore } from '../lib/errori';
import { Msg } from '../lib/Msg';
import { CercaCitta } from '../lib/CercaCitta';
import { nomeComune, nomeZona, type Comune } from '../lib/comuni';
import { usaComuni } from '../lib/usaComuni';
import { usaAgenti } from '../lib/usaAgenti';
import { giorno, luogo, maiuscola } from '../lib/formato';
import {
  candidati, CERCABILI, daContattare, datiCandidato, distanza, linkMappa, linkNavigatore, linkSito, nomeDistanza, NOMI_ESITO,
  perDistanza, scaricaProvincia, type Candidato, type Esito, type Posizione,
} from '../lib/candidati';
import { CercaGoogle } from './CercaGoogle';
import { usaMieZone } from '../lib/usaMieZone';
import { usaPosizione } from '../lib/usaPosizione';
import type { Config, Messaggio, Profilo } from '../lib/tipi';

const PAGINA = 50;
const MAX_SCELTE = 200;
const PER_CONTROLLO = 2000;

interface Risultato {
  righe: Candidato[];
  aggiornato: string;
}
interface Aggiunte {
  importazione_id: string;
  inserite: number;
  saltate: { nome: string; motivo: string }[];
}

/** Ricerca di nuovi clienti: su Google Maps, aggiungendo a mano, oppure nell'elenco preso da OpenStreetMap. */
export function TrovaClienti({ profilo, config, onConfig }: { profilo: Profilo; config: Config | null; onConfig: () => void }) {
  const admin = profilo.ruolo === 'amministratore';
  const accesa = config?.ricerca_clienti === true;
  const [elenco, setElenco] = useState(false);
  return (
    <>
      {admin && <Interruttore accesa={accesa} onCambiata={onConfig} />}
      {accesa && (
        <>
          <div className="seg" role="group" aria-label="Dove cercare">
            <button className={elenco ? '' : 'on'} aria-pressed={!elenco} onClick={() => setElenco(false)}>Google Maps</button>
            <button className={elenco ? 'on' : ''} aria-pressed={elenco} onClick={() => setElenco(true)}>Elenco OpenStreetMap</button>
          </div>
          {elenco ? <Ricerca profilo={profilo} admin={admin} /> : <CercaGoogle profilo={profilo} admin={admin} />}
        </>
      )}
    </>
  );
}

function Interruttore({ accesa, onCambiata }: { accesa: boolean; onCambiata: () => void }) {
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [attesa, setAttesa] = useState(false);

  async function cambia() {
    if (!accesa && !window.confirm('Accendere la ricerca per te e per tutti gli agenti?')) return;
    setAttesa(true);
    const { error } = await sb().from('config').update({ ricerca_clienti: !accesa }).eq('id', true);
    setAttesa(false);
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    onCambiata();
  }

  const privacy = (
    <p className="m">
      Molte botteghe sono ditte individuali e i loro dati sono personali. Prima di contattarle vanno definiti con il consulente
      privacy la base giuridica, l’informativa e il controllo del Registro delle opposizioni.
    </p>
  );
  if (accesa) {
    return (
      <details className="c">
        <summary><b>Ricerca accesa per tutti gli agenti</b></summary>
        {privacy}
        <Msg m={msg} />
        <button className="b sec" disabled={attesa} onClick={cambia}>Spegni la ricerca</button>
      </details>
    );
  }
  return (
    <div className="c">
      <b>La ricerca di nuovi clienti è spenta</b>
      <p className="m">
        Trova macellerie, salumerie, botteghe ed enoteche in tutta Italia e le trasforma in opportunità.
        Ogni agente cerca solo nelle proprie zone.
      </p>
      {privacy}
      <Msg m={msg} />
      <button className="b" disabled={attesa} onClick={cambia}>Accendi la ricerca</button>
    </div>
  );
}

function Ricerca({ profilo, admin }: { profilo: Profilo; admin: boolean }) {
  const { comuni, errore } = usaComuni();
  const agenti = usaAgenti(admin);
  const { mie, errore: erroreZone } = usaMieZone(profilo.id, !admin);
  const [zona, setZona] = useState('');
  const [testo, setTesto] = useState('');
  const [citta, setCitta] = useState<Comune | null>(null);
  const [provincia, setProvincia] = useState('');
  const [ris, setRis] = useState<Risultato | null>(null);
  const [esiti, setEsiti] = useState<Record<string, Esito>>({});
  const [categoria, setCategoria] = useState('');
  const [conTelefono, setConTelefono] = useState(false);
  const [mostraNote, setMostraNote] = useState(false);
  const [quante, setQuante] = useState(PAGINA);
  const [scelte, setScelte] = useState<Set<string>>(new Set());
  const [aChi, setAChi] = useState('');
  const [attesa, setAttesa] = useState(false);
  const [msg, setMsg] = useState<Messaggio | null>(null);
  const [aggiunte, setAggiunte] = useState<Aggiunte | null>(null);
  const giro = useRef(0);
  const { qui, cerca: cercaQui, spegni, inCorso, errore: errorePosizione } = usaPosizione();

  const province = useMemo(() => [...new Set(comuni?.elenco.map((c) => c.prov))].sort(), [comuni]);

  // Dove si cerca: l'agente nelle sue zone, l'amministratore in una città o in una provincia.
  const dove = useMemo(() => {
    if (!comuni) return null;
    if (admin) {
      const scelti = citta ? [citta] : provincia ? comuni.elenco.filter((c) => c.prov === provincia) : [];
      return scelti.length ? { scelti, zone: null } : null;
    }
    const zone = zona ? [zona] : mie ?? [];
    return zone.length ? { scelti: [...new Set(zone.flatMap((z) => comuni.perZona.get(z) ?? []))], zone: new Set(zone) } : null;
  }, [comuni, admin, citta, provincia, zona, mie]);

  const controlla = useCallback(async (righe: Candidato[]) => {
    const tutti: Record<string, Esito> = {};
    for (let i = 0; i < righe.length; i += PER_CONTROLLO) {
      const { data, error } = await sb().rpc('controlla_candidati', {
        p_righe: righe.slice(i, i + PER_CONTROLLO).map(({ fonte, nome, cap, partita_iva }) => ({ fonte, nome, cap, partita_iva })),
      });
      if (error) throw error;
      for (const r of data as { fonte: string; esito: Esito }[]) tutti[r.fonte] = r.esito;
    }
    return tutti;
  }, []);

  useEffect(() => {
    const mio = ++giro.current;
    setRis(null);
    setScelte(new Set());
    setQuante(PAGINA);
    if (!dove || !comuni) return;
    (async () => {
      try {
        const prov = [...new Set(dove.scelti.map((c) => c.prov))];
        const elenchi = await Promise.all(prov.map(scaricaProvincia));
        const righe = elenchi.flatMap((e, i) => candidati(prov[i], e.attivita, comuni, dove.scelti, dove.zone));
        const e = await controlla(righe);
        if (mio !== giro.current) return; // nel frattempo è partita un'altra ricerca
        setEsiti(e);
        setRis({ righe, aggiornato: elenchi[0]?.aggiornato ?? '' });
      } catch (e) {
        if (mio === giro.current) setMsg({ e: true, t: testoErrore(e) });
      }
    })();
  }, [dove, comuni, controlla]);

  const filtrate = useMemo(() => {
    const f = (ris?.righe ?? []).filter((c) => (!categoria || c.tipologia === categoria) && (!conTelefono || c.telefono));
    return qui ? perDistanza(f, qui) : f;
  }, [ris, categoria, conTelefono, qui]);
  const nuove = filtrate.filter((c) => daContattare(esiti[c.fonte]));
  const note = filtrate.filter((c) => !daContattare(esiti[c.fonte]));
  const elenco = mostraNote ? note : nuove;
  const visibili = elenco.slice(0, quante);
  // Si aggiungono solo quelle che si vedono: un filtro cambiato dopo non lascia scelte nascoste.
  const daAggiungere = mostraNote ? [] : visibili.filter((c) => scelte.has(c.fonte));
  const tutteScelte = visibili.length > 0 && daAggiungere.length === visibili.length;

  const cambiaFiltro = (f: () => void) => { f(); setQuante(PAGINA); setMsg(null); };
  const segna = (fonte: string) => setScelte((s) => {
    const n = new Set(s);
    if (!n.delete(fonte)) n.add(fonte);
    return n;
  });

  async function aggiungi() {
    setAttesa(true);
    setMsg(null);
    const { data, error } = await sb().rpc('aggiungi_candidati', {
      p_righe: daAggiungere.map(datiCandidato), p_agente: admin && aChi ? aChi : null,
    });
    if (error) setMsg({ e: true, t: testoErrore(error) });
    else {
      setAggiunte(data as Aggiunte);
      setScelte(new Set());
      await riguarda();
    }
    setAttesa(false);
  }

  async function riguarda() {
    try {
      if (ris) setEsiti(await controlla(ris.righe));
    } catch (e) {
      setMsg({ e: true, t: testoErrore(e) });
    }
  }

  async function annulla() {
    if (!aggiunte || !window.confirm('Togliere le opportunità appena aggiunte? Quelle già prese da un agente restano.')) return;
    const { data, error } = await sb().rpc('annulla_importazione', { p_importazione: aggiunte.importazione_id });
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setAggiunte(null);
    setMsg({ t: `Opportunità tolte: ${data}.` });
    await riguarda();
  }

  async function scarta(c: Candidato, si: boolean) {
    const { error } = await sb().rpc('scarta_candidato', { p_fonte: c.fonte, p_scarta: si });
    if (error) return setMsg({ e: true, t: testoErrore(error) });
    setMsg(si ? { t: admin ? `${c.nome} esclusa: non la vedrà più nessun agente.` : `${c.nome} scartata.` } : null);
    setScelte((s) => { const n = new Set(s); n.delete(c.fonte); return n; });
    await riguarda();
  }

  return (
    <>
      <div className="c">
        {admin ? (
          <>
            <CercaCitta
              comuni={comuni} errore={errore} testo={testo} placeholder="Città, es. Bologna"
              onTesto={(t) => { setTesto(t); setCitta(null); }}
              onScegli={(c) => { setTesto(''); setCitta(c); setProvincia(''); setMsg(null); setAggiunte(null); }}
            />
            <select aria-label="Provincia" value={provincia} onChange={(e) => { setProvincia(e.target.value); setCitta(null); setTesto(''); setMsg(null); setAggiunte(null); }}>
              <option value="">Oppure tutta una provincia</option>
              {province.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </>
        ) : (
          <select aria-label="Zona" value={zona} onChange={(e) => { setZona(e.target.value); setMsg(null); setAggiunte(null); }}>
            <option value="">Tutte le mie zone</option>
            {(mie ?? []).map((z) => <option key={z} value={z}>{nomeZona(comuni, z)}</option>)}
          </select>
        )}
        <select aria-label="Categoria" value={categoria} onChange={(e) => cambiaFiltro(() => setCategoria(e.target.value))}>
          <option value="">Tutte le categorie</option>
          {CERCABILI.map((t) => <option key={t} value={t}>{maiuscola(t)}</option>)}
        </select>
        <label className="spunta">
          <input type="checkbox" checked={conTelefono} onChange={(e) => cambiaFiltro(() => setConTelefono(e.target.checked))} />
          Solo con il telefono
        </label>
        <label className="spunta">
          <input type="checkbox" checked={!!qui || inCorso} onChange={(e) => cambiaFiltro(e.target.checked ? cercaQui : spegni)} />
          {inCorso ? 'Cerco la tua posizione…' : 'Prima i più vicini a me'}
        </label>
        {errorePosizione && <div className="tag">{errorePosizione}</div>}
      </div>
      <Msg m={erroreZone ?? msg} />
      {aggiunte && (
        <div className="msg ok" role="status">
          <b>{aggiunte.inserite === 1 ? '1 opportunità aggiunta' : `${aggiunte.inserite} opportunità aggiunte`}</b>
          {aggiunte.inserite > 0 && (admin ? '. Le trovi in Opportunità.' : ', assegnate a te. Le trovi in Opportunità.')}
          {aggiunte.saltate.map((s, i) => <div key={i}>{s.nome}: {s.motivo}</div>)}
          {admin && aggiunte.inserite > 0 && !aChi && <button className="b sec" style={{ marginTop: 8 }} onClick={annulla}>Annulla</button>}
        </div>
      )}
      {!admin && mie?.length === 0 && <p className="m">Non hai ancora zone: chiedile all’amministratore da Richieste.</p>}
      {admin && !dove && <p className="m">Scegli dove cercare.</p>}
      {dove && !ris && !msg?.e && <p className="m">Ricerca in corso…</p>}
      {ris && (
        <>
          <div className="seg" role="group" aria-label="Quali attività">
            <button className={mostraNote ? '' : 'on'} aria-pressed={!mostraNote} onClick={() => cambiaFiltro(() => setMostraNote(false))}>Da contattare ({nuove.length})</button>
            <button className={mostraNote ? 'on' : ''} aria-pressed={mostraNote} onClick={() => cambiaFiltro(() => setMostraNote(true))}>Già nel CRM o scartate ({note.length})</button>
          </div>
          {citta && <p className="m">{nomeComune(citta)}</p>}
          {elenco.length === 0 && <p className="m">Nessuna attività.</p>}
          {!mostraNote && visibili.length > 0 && (
            <label className="spunta">
              <input
                type="checkbox" checked={tutteScelte}
                onChange={() => setScelte(tutteScelte ? new Set() : new Set(visibili.map((c) => c.fonte)))}
              />
              Seleziona tutte quelle qui sotto ({visibili.length})
            </label>
          )}
          {visibili.map((c) => (
            <Scheda
              key={c.fonte} c={c} esito={esiti[c.fonte]} scelta={scelte.has(c.fonte)} admin={admin} qui={qui}
              onSegna={() => segna(c.fonte)} onScarta={(si) => scarta(c, si)}
            />
          ))}
          {elenco.length > visibili.length && (
            <button className="b sec" onClick={() => setQuante(quante + PAGINA)}>Mostra altre ({elenco.length - visibili.length})</button>
          )}
          <p className="m">
            Dati © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>,
            aggiornati al {giorno(ris.aggiornato)}. Li scrivono volontari: possono mancare attività o esserci dati vecchi.
          </p>
        </>
      )}
      {daAggiungere.length > 0 && (
        <div className="c barra-scelte">
          {admin && (
            <select aria-label="A chi vanno" value={aChi} onChange={(e) => setAChi(e.target.value)}>
              <option value="">Libere: le prende un agente della zona</option>
              {agenti.map((a) => <option key={a.id} value={a.id}>{a.id === profilo.id ? `${a.nome} (io)` : a.nome}</option>)}
            </select>
          )}
          {daAggiungere.length > MAX_SCELTE && <div className="tag">Al massimo {MAX_SCELTE} per volta.</div>}
          <button className="b" disabled={attesa || daAggiungere.length > MAX_SCELTE} onClick={aggiungi}>
            {attesa ? 'Salvataggio…' : `Aggiungi alle opportunità (${daAggiungere.length})`}
          </button>
        </div>
      )}
    </>
  );
}

function Scheda({ c, esito, scelta, admin, qui, onSegna, onScarta }: {
  c: Candidato;
  esito: Esito | undefined;
  scelta: boolean;
  admin: boolean;
  qui: Posizione | null;
  onSegna: () => void;
  onScarta: (si: boolean) => void;
}) {
  const sito = linkSito(c.sito);
  const rimetti = esito === 'scartata' || (admin && esito === 'esclusa');
  return (
    <div className="c">
      <div className="row">
        {daContattare(esito) ? (
          <label className="spunta"><input type="checkbox" checked={scelta} onChange={onSegna} /><b>{c.nome}</b></label>
        ) : <b>{c.nome}</b>}
        <span className="chip">{maiuscola(c.tipologia)}</span>
      </div>
      <div className="m">{luogo(c)}{qui && c.pos && <> · <b>a {nomeDistanza(distanza(qui, c.pos))}</b></>}</div>
      {esito && <div className="tag">{NOMI_ESITO[esito]}</div>}
      <div className="link">
        {c.pos && <a href={linkNavigatore(c.pos)} target="_blank" rel="noreferrer"><b>Portami lì</b></a>}
        {c.telefono && <a href={`tel:${c.telefono.replace(/[^\d+]/g, '')}`}>{c.telefono}</a>}
        {sito && <a href={sito} target="_blank" rel="noreferrer">Sito</a>}
        <a href={linkMappa(c.fonte)} target="_blank" rel="noreferrer">Mappa</a>
        <a href={`https://www.google.com/search?q=${encodeURIComponent(`${c.nome} ${c.comune}`)}`} target="_blank" rel="noreferrer">Cerca su Google</a>
        {daContattare(esito) && <button onClick={() => onScarta(true)}>{admin ? 'Escludi per tutti' : 'Scarta'}</button>}
        {rimetti && <button onClick={() => onScarta(false)}>Rimetti tra i risultati</button>}
      </div>
    </div>
  );
}
