import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import type { Config, Profilo } from './lib/tipi';
import { oggi } from './lib/formato';
import logo from './logo.svg';
import { Icona } from './lib/Icona';
import { Home, type Voce } from './pages/Home';
import { Login } from './pages/Login';
import { Mfa } from './pages/Mfa';
import { Agenti } from './pages/Agenti';
import { Zone } from './pages/Zone';
import { LeMieZone } from './pages/LeMieZone';
import { Account } from './pages/Account';
import { Agenda } from './pages/Agenda';
import { Cruscotto } from './pages/Cruscotto';
import { Opportunita } from './pages/Opportunita';
import { TrovaClienti } from './pages/TrovaClienti';
import { Clienti } from './pages/Clienti';
import { Ordini } from './pages/Ordini';
import { Prontuario } from './pages/Prontuario';
import { Vendite } from './pages/Vendite';
import { Richieste } from './pages/Richieste';

type Stato =
  | { k: 'caricamento' }
  | { k: 'fuori' }
  | { k: 'senza-profilo' }
  | { k: 'disattivato' }
  | { k: 'mfa'; profilo: Profilo }
  | { k: 'dentro'; profilo: Profilo; config: Config | null; haSub: boolean };

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [stato, setStato] = useState<Stato>({ k: 'caricamento' });
  const [tab, setTab] = useState<string>('');
  const [ordine, setOrdine] = useState<number | null>(null);
  const [inAttesa, setInAttesa] = useState(0);
  const [daFare, setDaFare] = useState(0);

  const carica = useCallback(async (s: Session | null) => {
    if (!supabase) return;
    if (!s) return setStato({ k: 'fuori' });
    const { data: profilo } = await supabase.from('profili').select('*').eq('id', s.user.id).maybeSingle<Profilo>();
    if (!profilo) return setStato({ k: 'senza-profilo' });
    if (!profilo.attivo) return setStato({ k: 'disattivato' });
    const { data: config } = await supabase.from('config').select('*').maybeSingle<Config>();
    if (profilo.ruolo === 'amministratore' && (config?.mfa_amministratore ?? true)) {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.currentLevel !== 'aal2') return setStato({ k: 'mfa', profilo });
    }
    const { count } = await supabase.from('profili').select('id', { count: 'exact', head: true }).eq('capo_agente_id', profilo.id);
    setStato({ k: 'dentro', profilo, config: config ?? null, haSub: (count ?? 0) > 0 });
  }, []);

  // Quante richieste aspettano l'amministratore: il numero accanto alla scheda.
  const contaRichieste = useCallback(async () => {
    if (!supabase) return;
    const { count } = await supabase.from('richieste').select('id', { count: 'exact', head: true }).eq('stato', 'in_attesa');
    setInAttesa(count ?? 0);
  }, []);
  const adminDentro = stato.k === 'dentro' && stato.profilo.ruolo === 'amministratore';
  useEffect(() => {
    if (adminDentro) contaRichieste();
  }, [adminDentro, tab, contaRichieste]);

  // Quante cose ci sono da fare oggi: promemoria arrivati e clienti da risentire.
  // Come in Agenda, l'agente conta i propri e l'amministratore quelli di tutti.
  const agente = stato.k === 'dentro' && stato.profilo.ruolo === 'agente' ? stato.profilo.id : null;
  const contaAgenda = useCallback(async () => {
    if (!supabase || (!agente && !adminDentro)) return;
    const conta = { count: 'exact', head: true } as const;
    let qp = supabase.from('promemoria_elenco').select('id', conta).lte('quando', oggi());
    let qc = supabase.from('clienti_elenco').select('id', conta).eq('da_risentire', true);
    if (agente) {
      qp = qp.eq('agente_id', agente);
      qc = qc.eq('agente_id', agente);
    }
    const [p, c] = await Promise.all([qp, qc]);
    setDaFare((p.count ?? 0) + (c.count ?? 0));
  }, [agente, adminDentro]);
  useEffect(() => {
    contaAgenda();
    // L'app installata resta aperta per giorni: al mattino il numero va rifatto.
    const f = () => document.visibilityState === 'visible' && contaAgenda();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [tab, contaAgenda]);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      carica(data.session);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((evento, s) => {
      setSession(s);
      if (evento === 'SIGNED_OUT') {
        // Al prossimo accesso si riparte dalla home.
        setTab('');
        setOrdine(null);
      }
      if (evento === 'SIGNED_IN' || evento === 'SIGNED_OUT' || evento === 'MFA_CHALLENGE_VERIFIED') {
        // Fuori dal callback, come consigliato da Supabase.
        setTimeout(() => carica(s), 0);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [carica]);

  if (!supabase) {
    return (
      <Guscio>
        <div className="c">
          <b>App da configurare</b>
          <p className="m">
            Mancano l'indirizzo e la chiave pubblica del progetto Supabase (VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY).
            Le istruzioni sono in docs/SETUP.md.
          </p>
        </div>
      </Guscio>
    );
  }

  const esci = () => supabase!.auth.signOut();

  switch (stato.k) {
    case 'caricamento':
      return <Guscio><p className="m">Caricamento…</p></Guscio>;
    case 'fuori':
      return <Guscio accesso><Login /></Guscio>;
    case 'senza-profilo':
    case 'disattivato':
      return (
        <Guscio>
          <div className="c">
            <b>{stato.k === 'disattivato' ? 'Account disattivato' : 'Account non ancora abilitato'}</b>
            <p className="m">
              {stato.k === 'disattivato'
                ? 'Il tuo accesso è stato sospeso. Contatta l’amministratore.'
                : 'Il tuo utente esiste ma non ha ancora un profilo nel CRM. Contatta l’amministratore.'}
            </p>
            <button className="b sec" onClick={esci}>Esci</button>
          </div>
        </Guscio>
      );
    case 'mfa':
      return <Guscio><Mfa onFatto={() => carica(session)} onEsci={esci} /></Guscio>;
    case 'dentro': {
      const { profilo } = stato;
      const admin = profilo.ruolo === 'amministratore';
      const trova: Voce[] = admin || stato.config?.ricerca_clienti ? [{ k: 'trova', nome: 'Trova clienti' }] : [];
      const agenda: Voce = { k: 'agenda', nome: 'Agenda', numero: daFare };
      const opportunita: Voce = { k: 'opportunita', nome: 'Opportunità' };
      const ordini: Voce = { k: 'ordini', nome: 'Ordini' };
      const impostazioni: Voce = { k: 'account', nome: 'Impostazioni' };
      const comuni: Voce[] = [ordini, { k: 'clienti', nome: 'Clienti' }, { k: 'prontuario', nome: 'Prontuario' }, { k: 'vendite', nome: 'Vendite' }];
      const T: Voce[] = admin
        ? [agenda, { k: 'cruscotto', nome: 'Cruscotto' }, opportunita, ...trova, ...comuni, { k: 'richieste', nome: 'Richieste', numero: inAttesa }, { k: 'agenti', nome: 'Agenti' }, { k: 'zone', nome: 'Zone' }, impostazioni]
        : profilo.ruolo === 'logistica' ? [ordini, impostazioni]
        : [agenda, opportunita, ...trova, ...comuni, { k: 'richieste', nome: 'Richieste' }, { k: 'miezone', nome: 'Le mie zone' }, impostazioni];
      const apri = (k: string) => { setOrdine(null); setTab(k); window.scrollTo(0, 0); };
      // La logistica ha solo gli ordini: per lei la home sarebbe un tocco in più.
      const conHome = profilo.ruolo !== 'logistica';
      const scelta = T.find((v) => v.k === tab)?.k;
      if (conHome && !scelta) return <Guscio home><Home voci={T} onApri={apri} /></Guscio>;
      // Tutte le voci sempre in vista: su due righe quando sono tante, senza scorrere di lato.
      const meta = Math.ceil(T.length / 2);
      const righe = T.length > 5 ? [T.slice(0, meta), T.slice(meta)] : [T];
      const corrente = scelta ?? T[0].k;
      const apriOrdine = (id: number) => { setOrdine(id); setTab('ordini'); };
      return (
        <Guscio onHome={conHome ? () => apri('') : undefined}>
          <nav>
            {righe.map((riga, i) => (
              <div key={riga[0].k}>
                {conHome && i === 0 && <button className="casa" aria-label="Home" onClick={() => apri('')}><Icona nome="home" /></button>}
                {riga.map(({ k, nome, numero }) => (
                  <button key={k} className={corrente === k ? 'on' : ''} onClick={() => apri(k)}>{numero ? `${nome} (${numero})` : nome}</button>
                ))}
              </div>
            ))}
          </nav>
          {corrente === 'agenda' && <Agenda profilo={profilo} onOrdine={apriOrdine} onCambiata={contaAgenda} />}
          {corrente === 'cruscotto' && <Cruscotto profilo={profilo} onOrdine={apriOrdine} />}
          {corrente === 'opportunita' && <Opportunita profilo={profilo} haSub={stato.haSub} onOrdine={apriOrdine} />}
          {corrente === 'trova' && <TrovaClienti profilo={profilo} config={stato.config} onConfig={() => carica(session)} />}
          {corrente === 'ordini' && <Ordini profilo={profilo} config={stato.config} aperto={ordine} onApri={setOrdine} />}
          {corrente === 'clienti' && <Clienti profilo={profilo} onOrdine={apriOrdine} />}
          {corrente === 'prontuario' && <Prontuario admin={admin} />}
          {corrente === 'vendite' && <Vendite profilo={profilo} onOrdine={apriOrdine} />}
          {corrente === 'richieste' && <Richieste profilo={profilo} onDecisa={contaRichieste} onOrdine={apriOrdine} />}
          {corrente === 'agenti' && <Agenti profilo={profilo} onProfilo={() => carica(session)} onOrdine={apriOrdine} />}
          {corrente === 'zone' && <Zone />}
          {corrente === 'miezone' && <LeMieZone profilo={profilo} />}
          {corrente === 'account' && <Account profilo={profilo} onEsci={esci} onConfig={() => carica(session)} />}
        </Guscio>
      );
    }
  }
}

function Guscio({ accesso, home, onHome, children }: { accesso?: boolean; home?: boolean; onHome?: () => void; children: React.ReactNode }) {
  const marchio = <img src={logo} alt="Artigianquality, laboratorio di mortadelle" />;
  const testata = (
    <header className={accesso ? 'testata accesso' : 'testata'}>
      <div className="w">
        {onHome ? <button className="marchio" title="Torna alla home" onClick={onHome}>{marchio}</button> : marchio}
        {!accesso && <h1>Rete commerciale</h1>}
      </div>
    </header>
  );
  if (home) return <div className="home">{testata}{children}</div>;
  return (
    <>
      {testata}
      <main className={accesso ? 'w accesso' : 'w'}>
        {accesso && <h1>Rete commerciale</h1>}
        {children}
      </main>
    </>
  );
}
