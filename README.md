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
| 4. Fatture e provvigioni | Importazione, vista provvigioni, estratti | Da fare |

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
- **Volume stimato** in kg al mese (`volume_stimato_kg`), al posto del valore in euro (scelta del 23/12/2026).
- **Vinta** crea il cliente (partita IVA obbligatoria) o aggiunge una sede a un cliente dello stesso agente.
- **Richieste**: opportunità fuori zona o già seguite, nuovi CAP, cambio agente di un cliente.
- L'app legge le tabelle (Row Level Security) e scrive solo con le funzioni di
  `supabase/migrations/20261222170000_fase2_opportunita.sql`.

## Fase 3 in breve

- **Listino**: 9 prodotti in 3 formati (la specifica ne prevedeva 7), prezzi al kg senza IVA. Si cambia da Ordini > Listino.
- **Si ordina a pezzi**: peso e imponibile sono stimati (pezzi × peso del formato × prezzo × sconto); il peso esatto è in fattura.
  Il prezzo si copia sulla riga, quindi un cambio di listino non tocca gli ordini esistenti.
- **Stati**: `bozza` → `inviato` → `spedito` → `fatturato`. La bozza nasce da un'opportunità vinta o da Clienti > Nuovo ordine.
- **Note per prodotto**: ogni riga ha una nota di preparazione, che arriva nell'email all'ufficio ordini.
- **Invio**: la funzione `invia-ordine` manda l'email con Brevo, agente in copia. L'ordine diventa `inviato` solo se
  Brevo accetta l'email; da lì il database rifiuta ogni modifica finché l'amministratore non lo riapre.
- **Sconti oltre il tetto** (15%, in Impostazioni): l'invio è bloccato finché l'amministratore non approva la richiesta.
- Regole e permessi: `supabase/migrations/20261222190000_fase3_ordini.sql`.

## Clienti e lavoro degli agenti

- **Scheda cliente**: ultimo ordine, ordine medio e tempo medio di riacquisto (dal secondo ordine). L'elenco si ordina e si
  filtra per ognuno (vista `clienti_elenco`). Chi segue il cliente ne corregge i dati (`modifica_cliente`).
- **Quali ordini contano**: solo quelli inviati, con la data del primo invio. Un ordine riaperto non conta finché non riparte.
  Più ordini nello stesso giorno valgono come un solo acquisto per il tempo di riacquisto. Importi stimati, senza IVA.
- **Agenti > Lavoro** (solo amministratore): opportunità in corso, clienti e ordini di ogni agente (`lavoro_agenti`).
  Un ordine resta all'agente che l'ha fatto, anche se il cliente passa a un altro.

Come metterla online: [docs/SETUP.md](docs/SETUP.md).

## Test

```bash
npm install && npm run test:db        # permessi e regole del database (Postgres)
npm run test:funzioni                 # invio dell'ordine, con Brevo simulato
cd app && npm install && npm test     # app
```
