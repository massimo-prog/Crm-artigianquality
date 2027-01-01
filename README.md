# CRM rete commerciale Artigianquality

Gestione della rete commerciale: agenti con zone per città, opportunità con storico delle azioni,
clienti, ordini e provvigioni sul fatturato emesso. Supabase (regione UE) + web app installabile (PWA) in React.

![Schermate della fase 1](docs/img/schermate-fase1.png)

## Stato

| Fase | Contenuto | Stato |
| --- | --- | --- |
| 1. Base | Login, ruoli, permessi per riga, agenti, zone CAP | Online |
| 2. Opportunità | Opportunità, storico azioni, importazione, clienti, richieste | Online |
| 3. Ordini | Listino, modulo d'ordine, invio email | Online |
| Logistica e fatturato | Ruolo logistica, spedizione con fattura, obiettivi degli agenti | Online |
| 4. Provvigioni | Provvigioni del mese, con le fatture che le compongono | Pronta |
| 5. Ricerca clienti | Ricerca su Google Maps e modulo rapido per aggiungere opportunità | Pronta |
| Clienti acquisiti | Telefonate, visite ed email con lo storico, e il prossimo passo | Pronta |
| Agenda | Prossimo passo di opportunità e clienti, clienti da risentire, opportunità ferme | Pronta |
| Cruscotto, vendite e campioni | Il mese in una pagina, prodotti per zona, campioni diventati ordini | Pronta |
| Prontuario | Confronti con altre mortadelle e risposte alle obiezioni | Pronta |
| 4. Fatture | Importazione da TeamSystem, esportazione per la liquidazione | Da fare |

## Fase 1 in breve

- **Zone senza esclusiva** (scelta del 21/12/2026, la specifica prevedeva l'esclusiva): lo stesso CAP può
  essere di più agenti, una volta sola ciascuno (chiave primaria `cap, agente_id`). Intervalli fino a 500 CAP.
- **Le zone si assegnano scrivendo la città** (scelta del 23/12/2026); si possono ancora scrivere i CAP. Nel database la zona
  resta il CAP, perché le opportunità hanno sempre il CAP e non sempre il comune: se più comuni hanno lo stesso CAP,
  si assegnano insieme e l'app lo dice prima. Elenco dei comuni in `app/src/dati/comuni.txt`, dal pacchetto npm
  `italian-cap-comuni-province` (MIT, © 2025 spritzcoder), da aggiornare con `scripts/aggiorna-comuni.mjs`.
- **CAP generico per le città con più CAP**: per Bologna si assegna 40100, che copre tutti i 401xx;
  i singoli CAP di via di quelle città vengono rifiutati. L'elenco (41 città) è in `cap_generici`, modificabile
  dall'amministratore. `agenti_del_cap('40137')` trova gli agenti della zona 40100.
- **Ogni agente vede solo i propri dati**: Row Level Security su ogni tabella.
  Il capo agente vede il profilo dei suoi sub-agenti.
- **Solo l'amministratore** modifica profili, zone, aliquote e configurazione, e solo dopo la verifica in due passaggi.
- **Un amministratore può essere anche agente** con lo stesso account (`profili.anche_agente`): ha le sue zone,
  aliquote e sub-agenti. Si attiva da Agenti > Gestisci > "Rendi anche agente"; un agente si promuove da
  Agenti > Gestisci > "Rendi amministratore" e resta anche agente.
- **Storico**: `zone_storico` (chi ha avuto ogni CAP e quando) e `audit_log` (ogni modifica, non cancellabile), scritti dal database.

## Schermata home

- **Dopo l'accesso** (31/12/2026) si apre la home (`pages/Home.tsx`): fascia rossa con il logo, tutte le schede come pulsanti grandi,
  fascia rossa in basso con Impostazioni. Dentro una scheda non c'è menu: solo
  Indietro a sinistra (chiude l'ultima cosa aperta, poi torna alla home: `lib/indietro.ts`) e Home a destra.
  Lo sfondo segue il tema scelto in Impostazioni, come nel resto dell'app.
- **La logistica** ha solo gli ordini e quindi entra direttamente lì; con Home trova anche Impostazioni.
- **Un ordine aperto da un'altra scheda** le sta sopra: chiudendolo si ritrova, per esempio, il cliente da cui si era partiti.

## Fase 2 in breve

- **Niente trattative separate** (scelta del 22/12/2026, la specifica le prevedeva): c'è solo l'opportunità,
  `nuova` (libera) → `assegnata` → `vinta` o `persa`. Una persa si può riaprire.
- **Chi la segue**: l'agente la inserisce e se la assegna; se è importata o lasciata libera, la vedono gli agenti
  che coprono quel CAP e la prende uno solo (`prendi_opportunita`). L'amministratore può sempre riassegnarla.
- **Storico**: ogni telefonata, visita o email ha una nota obbligatoria. Lo storico non si modifica e segue
  l'opportunità se cambia agente.
- **Importazione** da Excel, CSV o testo incollato (solo amministratore), con doppioni ed errori segnalati.
- **Categorie** (macelleria, bottega…): l'amministratore le aggiunge e le toglie dal modulo Nuova opportunità
  (tabella `tipologie`). Una categoria tolta resta sulle opportunità che la usano.
  Un agente a cui ne manca una la chiede dallo stesso modulo, e l'amministratore approva da Richieste.
- **Dettatura** (29/12/2026): in Nuova opportunità una frase detta o scritta compila i campi (`lib/dettatura.ts`, regole fisse);
  si controlla e poi si aggiunge. Ciò che non si riconosce va nelle note. La voce la trascrive il browser (di solito con i server di
  Google o Apple); dove non può, come nell'app aperta dalla schermata Home di iPhone e iPad, si usa il microfono della tastiera.
- **Link di Google Maps** (01/01/2027): incollato in Nuova opportunità o in Trova clienti, compila nome, indirizzo, CAP, comune e
  provincia, che sono scritti nell'indirizzo a cui il link rimanda (`api/link-maps.js`, funzione di Vercel; `lib/link.ts`).
  La pagina di Google Maps non si legge: telefono, sito ed email nel link non ci sono e si scrivono a mano. Un posto alla volta.
- **Sito del negozio** (01/01/2027): incollato nello stesso riquadro, dà anche telefono, email e partita IVA, se il sito li pubblica
  (`api/link-sito.js`, al massimo tre pagine; raggiunge solo siti pubblici e restituisce solo i contatti). Da un link della ricerca
  Google si ricava solo il nome. Social e portali (Facebook, Tripadvisor, Pagine Gialle…) non si leggono.
- **Filtro per categoria** nell'elenco, comprese le categorie tolte ma ancora in uso.
- **Volume stimato** in kg al mese (`volume_stimato_kg`), al posto del valore in euro (scelta del 23/12/2026).
- **Vinta** crea il cliente (partita IVA obbligatoria) o aggiunge una sede a un cliente dello stesso agente.
- **Richieste**: opportunità fuori zona o già seguite, cambio agente di un cliente e, dalla scheda Richieste, nuova zona,
  sconto maggiore per un cliente, nuova categoria o una richiesta libera, a cui l'amministratore risponde con una nota.
- L'app legge le tabelle (Row Level Security) e scrive solo con le funzioni di
  `supabase/migrations/20261222170000_fase2_opportunita.sql`.

## Fase 3 in breve

- **Listino**: 9 prodotti in 3 formati (la specifica ne prevedeva 7), prezzi al kg senza IVA. Si cambia da Ordini > Listino.
- **Si ordina a pezzi**: peso e imponibile sono stimati (pezzi × peso del formato × prezzo × sconto); il peso esatto è in fattura.
  Il prezzo si copia sulla riga, quindi un cambio di listino non tocca gli ordini esistenti.
- **Stati**: `bozza` → `inviato` → `fatturato` (`spedito` resta solo per gli ordini segnati prima della logistica). La bozza nasce da un'opportunità vinta o dalla scheda del cliente > Nuovo ordine.
- **Note per prodotto**: ogni riga ha una nota di preparazione, che arriva nell'email all'ufficio ordini.
- **Invio**: la funzione `invia-ordine` manda l'email con Brevo, agente in copia. L'ordine diventa `inviato` solo se
  Brevo accetta l'email; da lì il database rifiuta ogni modifica finché l'amministratore non lo riapre.
- **Sconti oltre il tetto** (15%, in Impostazioni): l'invio è bloccato finché l'amministratore non approva la richiesta.
- **Sconto maggiore per un cliente** (`clienti.sconto_max`): se l'amministratore lo approva, gli ordini di quel cliente fino a
  quella percentuale non chiedono altro. Resta al cliente se cambia agente; l'amministratore lo toglie dalla scheda del cliente.
- Regole e permessi: `supabase/migrations/20261222190000_fase3_ordini.sql` e `20261223170000_richieste_di_ogni_genere.sql`.

## Clienti e lavoro degli agenti

- **Scheda cliente**: ultimo ordine, ordine medio e tempo medio di riacquisto (dal secondo ordine). L'elenco si ordina e si
  filtra per ognuno (vista `clienti_elenco`), e toccando un cliente si apre la sua scheda. Da lì, con Modifica, chi segue il cliente ne corregge i dati (`modifica_cliente`).
- **Quali ordini contano**: solo quelli inviati, con la data del primo invio. Un ordine riaperto non conta finché non riparte.
  Più ordini nello stesso giorno valgono come un solo acquisto per il tempo di riacquisto. Importi stimati, senza IVA.
- **Telefonate e visite** (`azioni.cliente_id`, `registra_azione_cliente`): come sulle opportunità, con nota obbligatoria e senza
  modifiche dopo il salvataggio. Si registrano dalla scheda del cliente, che si apre da Clienti, Agenda, Agenti > Lavoro o
  dall'opportunità vinta. Lo storico (`storico_cliente`) comprende le azioni delle sue opportunità. Se il cliente cambia agente,
  il nuovo vede quelle registrate sul cliente; quelle dell'opportunità vinta restano a chi l'ha vinta e all'amministratore.
- **Agenti > Lavoro** (solo amministratore): opportunità in corso, clienti e ordini di ogni agente (`lavoro_agenti`).
  Un ordine resta all'agente che l'ha fatto, anche se il cliente passa a un altro.

## Agenda e clienti da risentire

- **Prossimo passo** (`promemoria`): uno solo per opportunità assegnata o cliente, con data e cosa fare. Si fissa dalla
  scheda, nella sezione dopo "Registra un'azione". Si vede nell'app: non partono email né notifiche.
- **Si chiude da solo** con un'azione registrata, o un ordine inviato, dal suo giorno in poi, e quando l'opportunità è vinta,
  persa o torna libera. Se cambia l'agente, passa al nuovo.
- **Clienti da risentire** (`clienti_elenco.da_risentire`): dall'ultimo ordine è passato il tempo medio di riacquisto più un
  margine di un quinto, almeno 7 giorni. Serve il secondo ordine. Un promemoria toglie il cliente dall'elenco;
  un'azione registrata lo toglie per 7 giorni.
- **Opportunità ferme**: assegnate, senza novità da 14 giorni (si può cambiare) e senza un prossimo passo da oggi in poi.
- **Chi vede cosa**: ogni agente i propri; l'amministratore tutti, o un agente alla volta. Il numero accanto ad Agenda conta i promemoria
  di oggi o in ritardo e i clienti da risentire: i propri per l'agente, quelli di tutti per l'amministratore.
- Regole e permessi: `supabase/migrations/20261223180000_agenda.sql` e `20261223190000_azioni_clienti.sql`.

## Logistica, fatturato e obiettivi

- **Ruolo `logistica`**: vede solo gli ordini inviati (non le bozze) e il proprio profilo. Lo impone la Row Level Security.
- **Correzioni**: la logistica cambia righe, sede e note di un ordine inviato senza riaprirlo; ogni correzione va nello storico
  dell'ordine. Non alza gli sconti oltre il tetto. Agente e amministratore continuano a passare dalla riapertura.
- **Spedito vuol dire fatturato** (scelta del 23/12/2026): `registra_fattura` chiede il valore senza IVA, il totale con IVA e la data.
  I due importi si copiano dalla fattura, non si calcolano. La stessa funzione corregge la fattura; `annulla_spedizione` la toglie.
- **Fatturato** (`fatturato_agenti`): somma dei valori senza IVA per data della fattura, all'agente dell'ordine.
- **Obiettivi** (`obiettivi`): uno mensile, uguale per tutti i mesi, e uno annuo, per ogni anno. Li scrive l'amministratore in
  Agenti > Obiettivi; ogni agente vede i propri in Ordini.
- Regole e permessi: `supabase/migrations/20261223140000_logistica_e_obiettivi.sql`.

## Provvigioni

- **Maturano alla fattura** (scelta del 23/12/2026), sul valore senza IVA, nel mese della data della fattura:
  aliquota diretta × fatturato proprio + aliquota sui sub-agenti × fatturato dei sub-agenti. La seconda è un extra
  a carico dell'azienda e non si toglie al sub-agente. Ogni riga è arrotondata al centesimo e il totale è la somma delle righe.
- **Il passato non cambia da solo**: valgono l'aliquota e il capo agente del giorno della fattura (`aliquote`, `capi_storico`),
  e l'agente è quello dell'ordine. Prima della prima aliquota o del primo legame conosciuto vale il primo.
- **Si calcolano, non si salvano**: correggere o annullare una fattura cambia la provvigione. Se il mese era già finito,
  il cambiamento resta in `fatture_variazioni` e si vede in quel mese.
- **Chi vede cosa**: l'amministratore tutti, in Agenti > Provvigioni; ogni agente solo le proprie; il capo agente il totale
  di ogni sub-agente, senza i clienti; la logistica nulla.
- Regole e permessi: `supabase/migrations/20261223150000_provvigioni.sql`.

## Cruscotto, vendite per prodotto e campioni

- **Cruscotto** (solo amministratore): fatturato del mese e dell'anno sull'obiettivo (somma degli agenti attivi), classifica,
  opportunità vinte e perse nel mese (`cruscotto`), clienti nuovi e clienti fermi da 30, 60, 90 o 180 giorni, a oggi.
- **Una cosa in un posto solo** (27/12/2026): il Cruscotto è solo l'andamento dell'azienda nel mese. Vendite contiene prodotti e
  campioni (e, per l'agente, le sue provvigioni). Agenti contiene lavoro, obiettivi, provvigioni e account di ciascun agente.
- **Motivi delle perse**: restano testo libero, ma l'app propone i più comuni (`app/src/lib/motivi.ts`) e conta quelli; gli altri
  finiscono in "Altro motivo".
- **Vendite per prodotto** (`vendite_prodotti`): kg e importi stimati degli ordini inviati, per provincia e comune della sede di
  consegna. Non coincidono con il fatturato, che viene dalle fatture. L'agente vede solo le proprie, in Vendite.
- **Cosa un cliente non ha provato** (`prodotti_cliente`): nella scheda del cliente, su tutta la sua storia.
- **Campioni** (`campioni`, `campioni_prodotti`): si registrano dalla scheda di un'opportunità assegnata o di un cliente, per prodotto
  e non per formato. Si possono togliere; lo storico conserva entrambi i passaggi. Tabelle senza permessi diretti, solo funzioni.
- **Quantità dei campioni** (scelta del 28/12/2026): ogni prodotto di una consegna è un campione da 0,3 kg, copiato in
  `campioni_prodotti.peso_kg` (`20261228100000_quantita_campioni.sql`).
- **Quando un campione è diventato ordine**: per un nuovo cliente col primo ordine inviato, qualunque prodotto contenga; per chi era
  già cliente, con un ordine che contiene un prodotto assaggiato. Si contano le attività, non le consegne.
- Regole e permessi: `supabase/migrations/20261223200000_cruscotto_vendite_campioni.sql`.

## Prontuario di vendita

- **Schede** (`prontuario`): punti forti, confronti e obiezioni, con la frase da dire, cosa sapere, cosa evitare e le fonti.
  Gli agenti le cercano dalla scheda Prontuario; l'amministratore le scrive, le corregge e le toglie dalla stessa pagina.
- **Bozze**: gli agenti vedono solo le schede pubblicate. Una scheda con qualcosa in "Da confermare" non si può pubblicare,
  e lo impone il database: le frasi si ripetono ai clienti e alcune riguardano marchi di altri.
- **Prime schede**: scritte da catalogo 2026, listino ed etichette pubbliche, consultate il 23/12/2026. Le ricette dei concorrenti cambiano.
- **Solo a voce**: i confronti non sono pensati per volantini o social, dove valgono le regole sulla pubblicità comparativa.
- **Domande nuove**: l'agente le invia dalla pagina e arrivano in Richieste.
- **Classica e Sette Chiese**: nessun nitrito o nitrato aggiunto, ma estratti di spinacio e rosmarino come antiossidanti. Lo spinacio ha
  nitrati in natura, quindi la dicitura è "senza nitriti e nitrati aggiunti". Correzione in `20261223220000_prontuario_estratti.sql`.
- **Dal manuale di vendita** (25/12/2026): cinque schede nuove e alcune correzioni, in `20261225110000_prontuario_manuale.sql`. Sono rimaste
  fuori le frasi che contraddicono il catalogo e i giudizi su altri produttori.
- **Altri confronti** (25/12/2026): Zivieri, Opera, Due Torri, Bidinelli e La Sposa, in `20261225160000_prontuario_confronti.sql`; La Santo, PrimaVera Bio e
  Pavanese in `20261226120000_prontuario_santo_e_bio.sql`; Gloriosa in `20261228110000_prontuario_gloriosa.sql` (28/12/2026). Ogni scheda
  dice anche su quali punti il concorrente è alla pari, così l'agente non li usa come differenza.
- Regole e permessi: `supabase/migrations/20261223210000_prontuario.sql`.

## Ricerca di nuovi clienti

- **Google Maps** (`app/src/pages/CercaGoogle.tsx`): si scelgono categoria e città, la ricerca si apre in Google Maps con un link
  (senza chiave API), quindi i risultati sono sempre quelli del momento. Il negozio scelto si aggiunge a mano, uno alla volta.
- **I risultati non entrano da soli nel CRM**: gli
  [usi permessi da Google nello Spazio economico europeo](https://cloud.google.com/terms/maps-platform/eea-places-api-permitted-uses)
  non comprendono la ricerca di nuovi clienti.
- **Nasce spenta** (`config.ricerca_clienti`): la accende l'amministratore da Trova clienti, dopo il parere privacy.
- **Chi aggiunge dove**: come per ogni opportunità inserita a mano (`inserisci_opportunita`). Doppioni segnalati; fuori zona serve l'amministratore.
- **Elenco OpenStreetMap**: tolto il 26/12/2026 perché poco preciso. Le opportunità nate da lì restano, e nel database restano
  le sue funzioni (`controlla_candidati`, `aggiungi_candidati`, `scarta_candidato`), che l'app non usa più.
- Regole e permessi: `supabase/migrations/20261223160000_ricerca_clienti.sql`.

Come metterla online: [docs/SETUP.md](docs/SETUP.md).

## Aspetto

- **Identità Artigianquality** (scelta del 23/12/2026, al posto dello stile del prototipo): bordeaux e logo inviati dall'azienda,
  sfondo bianco (il crema del catalogo è stato tolto), foto del catalogo 2026, Garamond del listino prezzi per i titoli (EB Garamond, licenza OFL). Colori in cima a `app/src/styles.css`.
- **Linee di prodotto**: foto nel listino e fascetta colorata negli ordini, riconosciute dal nome (`app/src/lib/linee.ts`).
  Un prodotto con un nome nuovo resta senza foto finché non si aggiunge lì.

## Test

```bash
npm install && npm run test:db        # permessi e regole del database (Postgres)
npm run test:funzioni                 # invio dell'ordine, con Brevo simulato
cd app && npm install && npm test     # app
```
