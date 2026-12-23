# Messa in funzione della Fase 1

Questa guida porta il CRM online in circa 30 minuti, senza installare nulla sul computer.
Servono tre servizi gratuiti: **Supabase** (database e login), **GitHub** (il codice, già pronto)
e **Vercel** (pubblica l'app su un indirizzo web).

## 1. Crea il progetto Supabase

1. Vai su [supabase.com](https://supabase.com) e registrati (va bene anche "Continue with GitHub").
2. Premi **New project**.
3. Nome: `crm-artigianquality`. Database password: premi **Generate a password** e salvala in un posto sicuro.
4. **Region: Central EU (Frankfurt)**. È importante: i dati devono restare in Europa.
5. Premi **Create new project** e attendi un paio di minuti.

## 2. Crea le tabelle e i permessi

1. Nel menu a sinistra apri **SQL Editor**, poi **New query**.
2. Apri il file [`supabase/migrations/20261221120000_fase1_base.sql`](../supabase/migrations/20261221120000_fase1_base.sql),
   copia tutto il contenuto e incollalo nell'editor.
3. Premi **Run**. Deve comparire "Success. No rows returned".
4. Fai lo stesso, in una nuova query, con il file
   [`supabase/migrations/20261222150000_amministratore_agente.sql`](../supabase/migrations/20261222150000_amministratore_agente.sql).
5. E ancora con [`supabase/migrations/20261222170000_fase2_opportunita.sql`](../supabase/migrations/20261222170000_fase2_opportunita.sql).
6. E con [`supabase/migrations/20261222190000_fase3_ordini.sql`](../supabase/migrations/20261222190000_fase3_ordini.sql).
7. E con [`supabase/migrations/20261223090000_zone_per_citta.sql`](../supabase/migrations/20261223090000_zone_per_citta.sql).
8. E con [`supabase/migrations/20261223100000_categorie.sql`](../supabase/migrations/20261223100000_categorie.sql).
9. E con [`supabase/migrations/20261223110000_volume_stimato.sql`](../supabase/migrations/20261223110000_volume_stimato.sql).
10. E con [`supabase/migrations/20261223120000_clienti_e_agenti.sql`](../supabase/migrations/20261223120000_clienti_e_agenti.sql).
11. E con [`supabase/migrations/20261223130000_note_prodotti.sql`](../supabase/migrations/20261223130000_note_prodotti.sql).
12. E con [`supabase/migrations/20261223140000_logistica_e_obiettivi.sql`](../supabase/migrations/20261223140000_logistica_e_obiettivi.sql).
13. E con [`supabase/migrations/20261223150000_provvigioni.sql`](../supabase/migrations/20261223150000_provvigioni.sql).
14. E con [`supabase/migrations/20261223160000_ricerca_clienti.sql`](../supabase/migrations/20261223160000_ricerca_clienti.sql).
15. E con [`supabase/migrations/20261223170000_richieste_di_ogni_genere.sql`](../supabase/migrations/20261223170000_richieste_di_ogni_genere.sql).
16. E con [`supabase/migrations/20261223180000_agenda.sql`](../supabase/migrations/20261223180000_agenda.sql).
   Se Supabase avvisa che la query contiene operazioni distruttive, conferma: non cancella dati.

## 3. Chiudi le registrazioni libere

Gli account li crea solo l'amministratore dall'app.

1. Menu **Authentication** > **Sign In / Providers**.
2. Disattiva **Allow new users to sign up** e salva.
3. In **Authentication** > **Multi-Factor** controlla che **TOTP (App Authenticator)** sia attivo (lo è di serie).

## 4. Crea il tuo account di amministratore

1. Menu **Authentication** > **Users** > **Add user** > **Create new user**.
2. Inserisci la tua email e una password, lascia spuntato **Auto Confirm User** e premi **Create user**.
3. Torna in **SQL Editor** > **New query**, incolla questa riga mettendo la tua email e il tuo nome, poi **Run**:

   ```sql
   select public.crea_primo_amministratore('tua@email.it', 'Nome Cognome');
   ```

## 5. Pubblica la funzione che crea gli account degli agenti

1. Menu **Edge Functions** > **Deploy a new function** > **Via Editor**.
2. Nome della funzione: `gestione-utenti` (esattamente così).
3. Cancella il codice di esempio e incolla tutto il contenuto di
   [`supabase/functions/gestione-utenti/index.ts`](../supabase/functions/gestione-utenti/index.ts).
4. Premi **Deploy function**.

## 6. Pubblica l'app

1. In Supabase apri **Project Settings** > **API Keys** (o **Data API**) e copia:
   - **Project URL** (tipo `https://abcd1234.supabase.co`);
   - la chiave **anon / publishable** (è pubblica per natura: i dati sono protetti dai permessi del database).
   - **Non usare mai** la chiave `service_role` / `secret` fuori da Supabase.
2. Vai su [vercel.com](https://vercel.com), registrati con **Continue with GitHub** e premi **Add New** > **Project**.
3. Scegli il repository `crm-artigianquality` e premi **Import**.
4. **Root Directory**: premi **Edit** e scegli la cartella `app`.
5. Apri **Environment Variables** e aggiungi:
   - `VITE_SUPABASE_URL` = il Project URL
   - `VITE_SUPABASE_ANON_KEY` = la chiave anon / publishable
6. Premi **Deploy**. Alla fine Vercel ti dà l'indirizzo dell'app.
7. Torna in Supabase, **Authentication** > **URL Configuration**, e scrivi quell'indirizzo in **Site URL**.

## 7. Primo accesso

1. Apri l'indirizzo dell'app dal telefono ed entra con email e password del punto 4.
2. Ti chiederà di attivare la **verifica in due passaggi**: inquadra il QR con un'app di autenticazione
   (Password di iPhone, Google Authenticator o Microsoft Authenticator) e scrivi il codice a 6 cifre.
3. Per installarla come app: su iPhone tocca **Condividi** > **Aggiungi alla schermata Home**.
4. Nella scheda **Agenti** crea gli agenti: l'app propone una password provvisoria da comunicare a ciascuno.
5. Se un amministratore vende, nella sua scheda in **Agenti** premi **Gestisci** > **Rendi anche agente**.
6. Nella scheda **Zone** assegna le città agli agenti: scrivi il nome e tocca la città nell'elenco. La stessa città può andare a più agenti.

## 8. Attiva l'invio degli ordini per email

Serve un account gratuito su [Brevo](https://www.brevo.com) (300 email al giorno).

1. In Brevo: **Settings** > **Senders, Domains, IPs** > **Senders** > **Add a sender**. Scrivi il nome e un indirizzo
   aziendale che leggi, poi inserisci il codice di 6 cifre che arriva a quell'indirizzo.
2. In Brevo: **Settings** > **SMTP & API** > **API Keys & MCP** > **Generate API key**. Scadenza: nessuna. Copia la chiave.
3. In Supabase: **Edge Functions** > **Secrets**. Nome `BREVO_API_KEY`, valore la chiave. Salva. Non scriverla altrove.
4. In Supabase: **Edge Functions** > **Deploy a new function** > **Via Editor**. Nome `invia-ordine`, codice di
   [`supabase/functions/invia-ordine/index.ts`](../supabase/functions/invia-ordine/index.ts). Dopo il deploy, nelle
   impostazioni della funzione disattiva **Verify JWT** (il controllo dell'accesso lo fa il database).
5. Nell'app, **Impostazioni**: scrivi l'email dell'ufficio ordini e quella del mittente verificato in Brevo.
6. In Brevo: **Settings** > **Security** > **Authorized IPs**. Per le **API keys** il blocco deve restare disattivato:
   Brevo può attivarlo da solo dopo 30 giorni, e gli indirizzi di Supabase cambiano. Se gli invii falliscono con
   "Brevo ha rifiutato l'accesso", guarda prima qui.

Per far arrivare meglio le email conviene in seguito autenticare il dominio aziendale in Brevo.

---

## Per chi sviluppa

- `supabase/migrations/` — schema, trigger, Row Level Security. Con la Supabase CLI: `supabase db push`.
- `supabase/functions/gestione-utenti/` — Edge Function (crea account, reimposta password) con la chiave di servizio solo lato server.
- `supabase/functions/invia-ordine/` — Edge Function che manda l'ordine con Brevo e ne registra l'esito.
- `app/` — PWA React + Vite. `cp .env.example .env.local`, poi `npm install && npm run dev`.
- `tests/db/` — test dei permessi su Postgres: `npm install && npm run test:db`
  (variabili `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`). Lo shim `supabase_shim.sql` riproduce
  `auth.uid()`, `auth.jwt()` e i ruoli `anon` / `authenticated` di Supabase.
- I test girano anche su GitHub a ogni push (`.github/workflows/test.yml`).
