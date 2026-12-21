# CRM rete commerciale Artigianquality

Gestione della rete commerciale: agenti con zone esclusive per CAP, opportunità, trattative,
ordini e provvigioni sul fatturato emesso. Supabase (regione UE) + web app installabile (PWA) in React.

![Schermate della fase 1](docs/img/schermate-fase1.png)

## Stato

| Fase | Contenuto | Stato |
| --- | --- | --- |
| 1. Base | Login, ruoli, permessi per riga, agenti, zone CAP in esclusiva | In revisione |
| 2. Pipeline | Opportunità, contatti, trattative, clienti, richieste | Da fare |
| 3. Ordini | Listino, modulo d'ordine, invio email | Da fare |
| 4. Fatture e provvigioni | Importazione, vista provvigioni, estratti | Da fare |

## Fase 1 in breve

- **Un CAP, un solo agente**: `zone_cap.cap` è chiave primaria. Assegnare un CAP occupato fallisce
  indicando l'agente attuale e non cambia nulla, anche per intervalli fino a 500 CAP.
- **Ogni agente vede solo i propri dati**: Row Level Security su ogni tabella.
  Il capo agente vede il profilo dei suoi sub-agenti.
- **Solo l'amministratore** modifica profili, zone, aliquote e configurazione, e solo dopo la verifica in due passaggi.
- **Storico**: `zone_storico` (chi ha avuto ogni CAP e quando) e `audit_log` (ogni modifica, non cancellabile), scritti dal database.

Come metterla online: [docs/SETUP.md](docs/SETUP.md).

## Test

```bash
npm install && npm run test:db        # permessi e regole del database (Postgres)
cd app && npm install && npm test     # app
```
