# CRM rete commerciale Artigianquality

Gestione della rete commerciale: agenti con zone esclusive per CAP, opportunità, trattative,
ordini e provvigioni sul fatturato emesso. Supabase (regione UE) + web app installabile (PWA) in React.

![Schermate della fase 1](docs/img/schermate-fase1.png)

## Stato

| Fase | Contenuto | Stato |
| --- | --- | --- |
| 1. Base | Login, ruoli, permessi per riga, agenti, zone CAP | In revisione |
| 2. Pipeline | Opportunità, contatti, trattative, clienti, richieste | Da fare |
| 3. Ordini | Listino, modulo d'ordine, invio email | Da fare |
| 4. Fatture e provvigioni | Importazione, vista provvigioni, estratti | Da fare |

## Fase 1 in breve

- **Zone senza esclusiva** (scelta del 21/12/2026, la specifica prevedeva l'esclusiva): lo stesso CAP può
  essere di più agenti, una volta sola ciascuno (chiave primaria `cap, agente_id`). Intervalli fino a 500 CAP.
- **CAP generico per le città con più CAP**: per Bologna si assegna 40100, che copre tutti i 401xx;
  i singoli CAP di via di quelle città vengono rifiutati. L'elenco (37 città) è in `cap_generici`, modificabile
  dall'amministratore. `agenti_del_cap('40137')` trova gli agenti della zona 40100.
- **Ogni agente vede solo i propri dati**: Row Level Security su ogni tabella.
  Il capo agente vede il profilo dei suoi sub-agenti.
- **Solo l'amministratore** modifica profili, zone, aliquote e configurazione, e solo dopo la verifica in due passaggi.
- **Un amministratore può essere anche agente** con lo stesso account (`profili.anche_agente`): ha le sue zone,
  aliquote e sub-agenti. Si attiva da Agenti > Gestisci > "Rendi anche agente"; un agente si promuove da
  Agenti > Gestisci > "Rendi amministratore" e resta anche agente.
- **Storico**: `zone_storico` (chi ha avuto ogni CAP e quando) e `audit_log` (ogni modifica, non cancellabile), scritti dal database.

Come metterla online: [docs/SETUP.md](docs/SETUP.md).

## Test

```bash
npm install && npm run test:db        # permessi e regole del database (Postgres)
cd app && npm install && npm test     # app
```
