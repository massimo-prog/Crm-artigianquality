import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import type { Config, Profilo } from './lib/tipi';
import { oggi } from './lib/formato';
import logo from './logo.svg';
import { Icona } from './lib/Icona';
import { avvisaRitorno, chiudiUltima } from './lib/indietro';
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
  const [tab, setTab] = useState<string | null>(null); // null: appena entrati, '': home
  const [ordine, setOrdine] = useState<number | null>(null);
  const [inAttesa, setInAttesa] = useState(0);
  const [daFare, setDaFare] = useState(0);

  // Un ordine aperto da un'altra scheda le sta sopra: chiudendolo la si ritrova com'era, allo stesso punto.
  const punto = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (ordine !== null || punto.current === null) return;
    window.scrollTo(0, punto.current);
    punto.current = null;
    avvisaRitorno();
  }, [ordine]);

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
        // Al prossimo accesso si riparte da capo.
        setTab(null);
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
      const apri = (k: string) => { punto.current = null; setOrdine(null); setTab(k); window.scrollTo(0, 0); };
      // La logistica ha solo gli ordini: entra direttamente lì.
      const scelta = T.find((v) => v.k === (tab ?? (profilo.ruolo === 'logistica' ? 'ordini' : '')));
      if (!scelta) return <Guscio home><Home voci={T} onApri={apri} /></Guscio>;
      const corrente = scelta.k;
      const apriOrdine = (id: number) => { punto.current = window.scrollY; setOrdine(id); };
      const sopra = ordine !== null && corrente !== 'ordini';
      return (
        <Guscio titolo={sopra ? 'Ordini' : scelta.nome} onIndietro={() => { if (!chiudiUltima()) apri(''); }} onHome={() => apri('')}>
          {sopra && <Ordini profilo={profilo} config={stato.config} aperto={ordine} onApri={setOrdine} />}
          <div hidden={sopra}>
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
          </div>
        </Guscio>
      );
    }
  }
}

function Guscio({ accesso, home, titolo, onIndietro, onHome, children }: {
  accesso?: boolean;
  home?: boolean;
  /** Nome della scheda aperta: la testata ha Indietro a sinistra e Home a destra. */
  titolo?: string;
  onIndietro?: () => void;
  onHome?: () => void;
  children: React.ReactNode;
}) {
  const marchio = <img src={logo} alt="Artigianquality, laboratorio di mortadelle" />;
  if (titolo) {
    return (
      <>
        <header className="testata pagina">
          <div className="w">
            <button onClick={onIndietro}><Icona nome="indietro" />Indietro</button>
            {marchio}
            <button onClick={onHome}>Home<Icona nome="home" /></button>
          </div>
        </header>
        <main className="w">
          <h1 className="titolo">{titolo}</h1>
          {children}
        </main>
      </>
    );
  }
  const testata = (
    <header className={accesso ? 'testata accesso' : 'testata'}>
      <div className="w">
        {marchio}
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
