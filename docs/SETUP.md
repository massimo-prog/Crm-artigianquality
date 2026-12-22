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
6. Nella scheda **Zone** assegna i CAP, singoli o a intervalli (es. `20121-20125, 20131`). Lo stesso CAP può andare a più agenti. Per le città con più CAP usa il CAP generico (es. `40100` per tutta Bologna).

---

## Per chi sviluppa

- `supabase/migrations/` — schema, trigger, Row Level Security. Con la Supabase CLI: `supabase db push`.
- `supabase/functions/gestione-utenti/` — Edge Function (crea account, reimposta password) con la chiave di servizio solo lato server.
- `app/` — PWA React + Vite. `cp .env.example .env.local`, poi `npm install && npm run dev`.
- `tests/db/` — test dei permessi su Postgres: `npm install && npm run test:db`
  (variabili `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`). Lo shim `supabase_shim.sql` riproduce
  `auth.uid()`, `auth.jwt()` e i ruoli `anon` / `authenticated` di Supabase.
- I test girano anche su GitHub a ogni push (`.github/workflows/test.yml`).
