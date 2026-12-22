-- =====================================================================
-- CRM rete commerciale Artigianquality - Fase 2 "Opportunità"
-- Opportunità, storico delle azioni, clienti con le loro sedi, richieste
-- all'amministratore, importazione di elenchi.
--
-- Regole imposte dal database:
--   * un'opportunità nasce "nuova" (libera), diventa "assegnata" quando ha
--     un agente e si chiude "vinta" (nasce il cliente) o "persa";
--   * un'opportunità libera la vedono gli agenti che coprono la sua zona e
--     la prende uno solo di loro, anche se premono nello stesso istante;
--   * ogni azione (telefonata, email, visita) ha una nota e resta nello
--     storico: non si modifica e non si cancella dall'app;
--   * un agente vede solo le proprie opportunità e i propri clienti.
--
-- L'app non scrive mai direttamente nelle tabelle: usa solo le funzioni
-- qui sotto, che controllano i permessi.
--
-- Si applica sopra le migrazioni precedenti senza toccare i dati esistenti
-- e si può eseguire anche più di una volta senza danni.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- Tipi
-- ---------------------------------------------------------------------
do $$
begin
  if to_regtype('public.stato_opportunita') is null then
    create type public.stato_opportunita as enum ('nuova', 'assegnata', 'vinta', 'persa');
  end if;
  if to_regtype('public.tipo_azione') is null then
    -- "evento" è riservato ai passaggi scritti dal database (assegnata, vinta, …).
    create type public.tipo_azione as enum ('telefonata', 'email', 'visita', 'altro', 'evento');
  end if;
  if to_regtype('public.tipo_richiesta') is null then
    create type public.tipo_richiesta as enum ('opportunita', 'cap', 'cambio_agente');
  end if;
  if to_regtype('public.stato_richiesta') is null then
    create type public.stato_richiesta as enum ('in_attesa', 'approvata', 'rifiutata');
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- Tabelle
-- ---------------------------------------------------------------------
create table if not exists public.clienti (
  id               bigint generated always as identity primary key,
  partita_iva      char(11) not null unique check (partita_iva ~ '^[0-9]{11}$'),
  ragione_sociale  text not null check (length(trim(ragione_sociale)) > 0),
  agente_id        uuid not null references public.profili (id) on delete restrict,
  acquisito_il     timestamptz not null default now()
);
comment on table public.clienti is 'Clienti acquisiti con un''opportunità vinta. Restano all''agente che li ha acquisiti.';
create index if not exists clienti_agente_idx on public.clienti (agente_id);

create table if not exists public.sedi_cliente (
  id          bigint generated always as identity primary key,
  cliente_id  bigint not null references public.clienti (id) on delete cascade,
  nome        text not null check (length(trim(nome)) > 0),
  indirizzo   text,
  comune      text,
  provincia   text check (provincia ~ '^[A-Z]{2}$'),
  cap         char(5) not null check (cap ~ '^[0-9]{5}$'),
  principale  boolean not null default false,
  creato_il   timestamptz not null default now()
);
comment on table public.sedi_cliente is 'Sedi dei clienti: l''agente è sempre quello del cliente, qualunque sia il CAP.';
create index if not exists sedi_cliente_idx on public.sedi_cliente (cliente_id);
create unique index if not exists sedi_una_principale on public.sedi_cliente (cliente_id) where principale;

create table if not exists public.opportunita (
  id                bigint generated always as identity primary key,
  nome              text not null check (length(nome) between 1 and 200),
  tipologia         text not null default 'altro'
                    check (tipologia in ('macelleria', 'salumeria', 'bottega', 'enoteca', 'altro')),
  cap               char(5) not null check (cap ~ '^[0-9]{5}$'),
  indirizzo         text,
  comune            text,
  provincia         text check (provincia ~ '^[A-Z]{2}$'),
  partita_iva       char(11) check (partita_iva ~ '^[0-9]{11}$'),
  referente         text,
  telefono          text,
  email             text,
  note              text,
  valore_stimato    numeric(12,2) check (valore_stimato >= 0),
  stato             public.stato_opportunita not null default 'nuova',
  agente_id         uuid references public.profili (id) on delete restrict,
  cliente_id        bigint references public.clienti (id) on delete set null,
  motivo_persa      text,
  -- Da dove arriva, ad esempio "Fiera Cibus". Vuoto se inserita a mano.
  provenienza       text,
  importazione_id   uuid,
  creata_da         uuid references public.profili (id) on delete set null,
  creata_il         timestamptz not null default now(),
  assegnata_il      timestamptz,
  chiusa_il         timestamptz,
  constraint opportunita_nuova_senza_agente check (stato <> 'nuova' or agente_id is null),
  constraint opportunita_con_agente check (stato not in ('assegnata', 'vinta') or agente_id is not null),
  constraint opportunita_vinta_con_cliente check (stato <> 'vinta' or partita_iva is not null)
);
comment on table public.opportunita is 'Opportunità: nuova (libera), assegnata, vinta, persa.';
create index if not exists opportunita_agente_idx on public.opportunita (agente_id, stato);
create index if not exists opportunita_stato_idx on public.opportunita (stato, creata_il desc);
create index if not exists opportunita_piva_idx on public.opportunita (partita_iva);
create index if not exists opportunita_cliente_idx on public.opportunita (cliente_id);
create index if not exists opportunita_importazione_idx on public.opportunita (importazione_id);

create table if not exists public.azioni (
  id              bigint generated always as identity primary key,
  opportunita_id  bigint not null references public.opportunita (id) on delete cascade,
  tipo            public.tipo_azione not null,
  quando          timestamptz not null default now(),
  note            text not null check (length(trim(note)) > 0),
  autore_id       uuid references public.profili (id) on delete set null,
  -- Copiato qui perché un agente non può leggere i profili degli altri.
  autore_nome     text,
  creata_il       timestamptz not null default now()
);
comment on table public.azioni is 'Storico di ogni opportunità: telefonate, email, visite con le note, e i passaggi di stato.';
create index if not exists azioni_opportunita_idx on public.azioni (opportunita_id, quando desc);

create table if not exists public.richieste (
  id               bigint generated always as identity primary key,
  tipo             public.tipo_richiesta not null,
  richiedente_id   uuid not null references public.profili (id) on delete cascade,
  -- Opportunità: i dati dell'attività. CAP: {"cap": "40033"}.
  dati             jsonb not null default '{}'::jsonb,
  cliente_id       bigint references public.clienti (id) on delete cascade,
  motivo           text not null check (length(trim(motivo)) > 0),
  stato            public.stato_richiesta not null default 'in_attesa',
  nota_decisione   text,
  decisa_da        uuid references public.profili (id) on delete set null,
  decisa_il        timestamptz,
  opportunita_id   bigint references public.opportunita (id) on delete set null,
  creata_il        timestamptz not null default now()
);
comment on table public.richieste is 'Ciò che l''agente non può fare da solo: decide l''amministratore.';
create index if not exists richieste_stato_idx on public.richieste (stato, creata_il);
create index if not exists richieste_richiedente_idx on public.richieste (richiedente_id);

-- ---------------------------------------------------------------------
-- Funzioni interne (non chiamabili dall'app)
-- ---------------------------------------------------------------------

-- Vero per chi vende ed è attivo: agente, o amministratore che è anche agente.
create or replace function public._vende(p_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profili p
    where p.id = p_id and p.attivo and (p.ruolo = 'agente' or p.anche_agente)
  )
$$;

create or replace function public._copre(p_agente uuid, p_cap text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.zone_cap z where z.agente_id = p_agente and z.cap = public.cap_zona(p_cap)
  )
$$;

create or replace function public._nome(p_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select p.nome from public.profili p where p.id = p_id
$$;

create or replace function public._richiedi_utente()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_id uuid := public.uid_attivo();
begin
  if v_id is null or not (public.is_admin() or public._vende(v_id)) then
    raise exception 'Operazione non permessa per il tuo ruolo.' using errcode = '42501';
  end if;
  return v_id;
end
$$;

create or replace function public._richiedi_agente(p_agente uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public._vende(p_agente) then
    raise exception 'Scegli un agente attivo.' using errcode = '23514';
  end if;
end
$$;

-- Una scrittura alla volta quando si cercano i doppioni: due persone che
-- inseriscono la stessa attività insieme non creano due opportunità.
create or replace function public._blocca_doppioni()
returns void
language sql volatile set search_path = ''
as $$
  select pg_advisory_xact_lock(7426, 1)
$$;

create or replace function public._evento(p_opp bigint, p_testo text)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.azioni (opportunita_id, tipo, note, autore_id, autore_nome)
  values (p_opp, 'evento', p_testo, auth.uid(), public._nome(auth.uid()))
$$;

-- "Macelleria Da Mario" e "macelleria da  mario." sono lo stesso nome.
create or replace function public._nome_semplice(p text)
returns text
language sql immutable set search_path = ''
as $$
  select regexp_replace(lower(coalesce(p, '')), '[^[:alnum:]]', '', 'g')
$$;

-- Stesso luogo: stesso CAP, oppure uno dei due è il CAP generico della città.
create or replace function public._stesso_cap(a text, b text)
returns boolean
language sql stable set search_path = ''
as $$
  select a = b
      or (public.cap_zona(a) = public.cap_zona(b) and (a = public.cap_zona(a) or b = public.cap_zona(b)))
$$;

-- Partita IVA italiana: 11 cifre con cifra di controllo.
create or replace function public._piva(p text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v text := regexp_replace(upper(coalesce(p, '')), '[\s.]', '', 'g');
  v_somma int := 0;
  v_c int;
begin
  v := regexp_replace(v, '^IT', '');
  if v = '' then
    return null;
  end if;
  if v !~ '^[0-9]{11}$' then
    raise exception 'La partita IVA deve avere 11 cifre.' using errcode = '22023';
  end if;
  for i in 1..11 loop
    v_c := substr(v, i, 1)::int;
    if i % 2 = 0 then
      v_c := v_c * 2;
      if v_c > 9 then v_c := v_c - 9; end if;
    end if;
    v_somma := v_somma + v_c;
  end loop;
  if v_somma % 10 <> 0 or v = '00000000000' then
    raise exception 'La partita IVA % non è corretta: controlla le cifre.', v using errcode = '22023';
  end if;
  return v;
end
$$;

-- Controlla e ripulisce i dati di un'attività scritti nell'app o importati.
create or replace function public._leggi_dati(p jsonb)
returns public.opportunita
language plpgsql stable set search_path = ''
as $$
declare
  r public.opportunita;
  v text;
begin
  r.nome := regexp_replace(trim(coalesce(p ->> 'nome', '')), '\s+', ' ', 'g');
  if r.nome = '' then
    raise exception 'Manca il nome dell''attività.' using errcode = '22023';
  end if;
  if length(r.nome) > 200 then
    raise exception 'Il nome dell''attività è troppo lungo.' using errcode = '22023';
  end if;

  v := trim(coalesce(p ->> 'cap', ''));
  if v !~ '^[0-9]{5}$' then
    raise exception 'Il CAP deve avere 5 cifre.' using errcode = '22023';
  end if;
  r.cap := v;

  r.tipologia := lower(trim(coalesce(p ->> 'tipologia', '')));
  if r.tipologia not in ('macelleria', 'salumeria', 'bottega', 'enoteca') then
    r.tipologia := 'altro';
  end if;

  v := upper(trim(coalesce(p ->> 'provincia', '')));
  if v <> '' and v !~ '^[A-Z]{2}$' then
    raise exception 'La provincia va scritta con 2 lettere, ad esempio BO.' using errcode = '22023';
  end if;
  r.provincia := nullif(v, '');

  v := replace(trim(coalesce(p ->> 'valore_stimato', '')), ',', '.');
  if v <> '' and v !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' then
    raise exception 'Il valore stimato deve essere un numero, ad esempio 1500.' using errcode = '22023';
  end if;
  r.valore_stimato := nullif(v, '')::numeric;

  r.partita_iva := public._piva(p ->> 'partita_iva');
  r.indirizzo := nullif(left(trim(p ->> 'indirizzo'), 300), '');
  r.comune := nullif(left(trim(p ->> 'comune'), 100), '');
  r.referente := nullif(left(trim(p ->> 'referente'), 200), '');
  r.telefono := nullif(left(trim(p ->> 'telefono'), 60), '');
  r.email := nullif(left(lower(trim(p ->> 'email')), 200), '');
  r.note := nullif(left(trim(p ->> 'note'), 4000), '');
  return r;
end
$$;

-- Cerca l'attività tra le opportunità aperte (prima quelle dell'utente
-- collegato) e poi tra i clienti: stessa partita IVA, oppure stesso nome
-- nello stesso CAP.
create or replace function public._cerca_doppione(
  r public.opportunita, p_escludi bigint,
  out o_opp bigint, out o_cliente bigint, out o_agente uuid, out o_cap text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_nome text := public._nome_semplice(r.nome);
begin
  select o.id, o.agente_id, o.cap into o_opp, o_agente, o_cap
  from public.opportunita o
  where o.stato in ('nuova', 'assegnata')
    and o.id is distinct from p_escludi
    and (
      o.partita_iva = r.partita_iva
      or (
        (o.partita_iva is null or r.partita_iva is null)
        and v_nome <> '' and public._nome_semplice(o.nome) = v_nome
        and public._stesso_cap(o.cap, r.cap)
      )
    )
  order by (o.agente_id = auth.uid()) desc nulls last, o.id
  limit 1;

  if o_opp is null then
    select c.id, c.agente_id into o_cliente, o_agente
    from public.clienti c
    where c.partita_iva = r.partita_iva
       or (
         r.partita_iva is null and v_nome <> ''
         and exists (
           select 1 from public.sedi_cliente s
           where s.cliente_id = c.id
             and public._stesso_cap(s.cap, r.cap)
             and v_nome in (public._nome_semplice(s.nome), public._nome_semplice(c.ragione_sociale))
         )
       )
    order by (c.agente_id = auth.uid()) desc, c.id
    limit 1;
  end if;
end
$$;

-- Scrive l'opportunità: con un agente è assegnata, senza è libera.
create or replace function public._crea_opportunita(
  r public.opportunita, p_agente uuid, p_cliente bigint, p_provenienza text, p_importazione uuid
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  insert into public.opportunita (
    nome, tipologia, cap, indirizzo, comune, provincia, partita_iva, referente, telefono, email, note,
    valore_stimato, stato, agente_id, assegnata_il, cliente_id, provenienza, importazione_id, creata_da
  ) values (
    r.nome, r.tipologia, r.cap, r.indirizzo, r.comune, r.provincia, r.partita_iva, r.referente, r.telefono, r.email, r.note,
    r.valore_stimato,
    (case when p_agente is null then 'nuova' else 'assegnata' end)::public.stato_opportunita,
    p_agente, case when p_agente is not null then now() end,
    p_cliente, nullif(trim(p_provenienza), ''), p_importazione, auth.uid()
  )
  returning id into v_id;

  perform public._evento(v_id, case
    when p_importazione is not null then 'Importata' || coalesce(' da ' || nullif(trim(p_provenienza), ''), '')
    when p_agente is null then 'Inserita, libera per la zona'
    else 'Inserita e assegnata a ' || public._nome(p_agente)
  end);
  return v_id;
end
$$;

-- Aggiunge un'azione dai dati dell'app: {"tipo", "note", "quando"}.
create or replace function public._scrivi_azione(p_opp bigint, p jsonb, p_autore uuid)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
  v_note text := left(trim(coalesce(p ->> 'note', '')), 4000);
  v_quando timestamptz := coalesce(nullif(p ->> 'quando', '')::timestamptz, now());
begin
  if coalesce(p ->> 'tipo', '') not in ('telefonata', 'email', 'visita', 'altro') then
    raise exception 'Scegli il tipo di azione: telefonata, email, visita o altro.' using errcode = '22023';
  end if;
  if v_note = '' then
    raise exception 'Scrivi una nota: cosa vi siete detti o cosa hai fatto.' using errcode = '22023';
  end if;
  if v_quando > now() + interval '5 minutes' then
    raise exception 'La data dell''azione non può essere nel futuro.' using errcode = '22023';
  end if;
  insert into public.azioni (opportunita_id, tipo, quando, note, autore_id, autore_nome)
  values (p_opp, (p ->> 'tipo')::public.tipo_azione, v_quando, v_note, p_autore, public._nome(p_autore))
  returning id into v_id;
  return v_id;
end
$$;

-- L'opportunità, bloccata per la modifica, se l'utente può lavorarci:
-- l'amministratore sempre, l'agente solo se è sua.
create or replace function public._opportunita_mia(p_id bigint)
returns public.opportunita
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  o public.opportunita;
begin
  select * into o from public.opportunita where id = p_id for update;
  if not found or not (public.is_admin() or coalesce(o.agente_id = v_utente, false)) then
    raise exception 'Questa opportunità non esiste più o non è assegnata a te.' using errcode = '42501';
  end if;
  return o;
end
$$;

revoke execute on function
  public._vende(uuid), public._copre(uuid, text), public._nome(uuid), public._richiedi_utente(),
  public._richiedi_agente(uuid), public._blocca_doppioni(), public._evento(bigint, text),
  public._nome_semplice(text), public._stesso_cap(text, text), public._piva(text), public._leggi_dati(jsonb),
  public._cerca_doppione(public.opportunita, bigint),
  public._crea_opportunita(public.opportunita, uuid, bigint, text, uuid),
  public._scrivi_azione(bigint, jsonb, uuid), public._opportunita_mia(bigint)
from public, anon, authenticated;

-- I CAP dell'utente collegato (per i permessi sulle opportunità libere).
create or replace function public.mie_zone()
returns setof char(5)
language sql stable security definer set search_path = ''
as $$
  select z.cap from public.zone_cap z where z.agente_id = public.uid_attivo()
$$;

-- ---------------------------------------------------------------------
-- Opportunità: operazioni chiamate dall'app
-- ---------------------------------------------------------------------

-- Inserisce un'opportunità. Restituisce {"esito": …}:
--   creata     → inserita, "id" è il suo numero;
--   doppione   → (amministratore) sembra già presente: per inserirla lo stesso
--                richiamare con p_conferma = true;
--   serve_richiesta → (agente) non può farlo da solo: richiamare con p_motivo;
--   richiesta  → richiesta inviata all'amministratore.
create or replace function public.inserisci_opportunita(
  p_dati jsonb,
  p_agente uuid default null,
  p_libera boolean default false,
  p_azione jsonb default null,
  p_conferma boolean default false,
  p_motivo text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  v_admin boolean := public.is_admin();
  r public.opportunita := public._leggi_dati(p_dati);
  d record;
  v_agente uuid;
  v_cliente bigint;
  v_id bigint;
  v_perche text;
begin
  perform public._blocca_doppioni();
  select * into d from public._cerca_doppione(r, null);

  if v_admin then
    if (d.o_opp is not null or d.o_cliente is not null) and not coalesce(p_conferma, false) then
      return jsonb_build_object('esito', 'doppione', 'messaggio',
        case when d.o_cliente is not null
          then r.nome || ' sembra già un cliente di ' || public._nome(d.o_agente) || '.'
          else r.nome || ' sembra già tra le opportunità aperte (' ||
               coalesce('di ' || public._nome(d.o_agente), 'libera') || ').'
        end);
    end if;
    if d.o_cliente is not null and r.partita_iva is not null then
      v_cliente := d.o_cliente;
    end if;
    -- Scelta dell'amministratore, altrimenti l'agente del cliente, altrimenti libera.
    v_agente := coalesce(p_agente, case when v_cliente is not null then d.o_agente end);
    if v_agente is not null then
      perform public._richiedi_agente(v_agente);
    end if;
  else
    if d.o_opp is not null and d.o_agente = v_utente then
      raise exception '% è già tra le tue opportunità.', r.nome using errcode = '23505';
    end if;
    if d.o_opp is not null and d.o_agente is null and public._copre(v_utente, d.o_cap) then
      raise exception '% è già tra le opportunità libere della tua zona: cercala lì e prendila.', r.nome using errcode = '23505';
    end if;

    if d.o_cliente is not null and d.o_agente = v_utente then
      v_cliente := d.o_cliente; -- un proprio cliente, anche fuori zona
    elsif d.o_opp is not null or d.o_cliente is not null then
      v_perche := 'risulta già seguita da un altro agente o già inserita in un''altra zona';
    elsif not public._copre(v_utente, r.cap) then
      v_perche := 'il CAP ' || r.cap || ' non è tra i tuoi';
    end if;

    if v_perche is not null then
      if nullif(trim(p_motivo), '') is null then
        return jsonb_build_object('esito', 'serve_richiesta', 'messaggio',
          'Per ' || r.nome || ' serve l''approvazione dell''amministratore: ' || v_perche || '.');
      end if;
      if exists (
        select 1 from public.richieste q
        where q.richiedente_id = v_utente and q.tipo = 'opportunita' and q.stato = 'in_attesa'
          and public._nome_semplice(q.dati ->> 'nome') = public._nome_semplice(r.nome)
          and q.dati ->> 'cap' = r.cap
      ) then
        raise exception 'Hai già una richiesta in attesa per %.', r.nome using errcode = '23505';
      end if;
      insert into public.richieste (tipo, richiedente_id, dati, motivo)
      values (
        'opportunita', v_utente,
        jsonb_strip_nulls(jsonb_build_object(
          'nome', r.nome, 'tipologia', r.tipologia, 'cap', r.cap, 'indirizzo', r.indirizzo, 'comune', r.comune,
          'provincia', r.provincia, 'partita_iva', r.partita_iva, 'referente', r.referente, 'telefono', r.telefono,
          'email', r.email, 'note', r.note, 'valore_stimato', r.valore_stimato::text, 'azione', p_azione,
          'perche', v_perche
        )),
        trim(p_motivo)
      )
      returning id into v_id;
      return jsonb_build_object('esito', 'richiesta', 'id', v_id);
    end if;

    v_agente := case when coalesce(p_libera, false) and v_cliente is null then null else v_utente end;
  end if;

  v_id := public._crea_opportunita(r, v_agente, v_cliente, null, null);
  if p_azione is not null then
    perform public._scrivi_azione(v_id, p_azione, v_utente);
  end if;
  return jsonb_build_object('esito', 'creata', 'id', v_id);
end
$$;

-- Corregge i dati di un'opportunità ancora aperta.
create or replace function public.modifica_opportunita(p_id bigint, p_dati jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.opportunita;
  r public.opportunita := public._leggi_dati(p_dati);
  d record;
begin
  perform public._blocca_doppioni();
  o := public._opportunita_mia(p_id);
  if o.stato in ('vinta', 'persa') then
    raise exception 'Questa opportunità è chiusa: non si modifica.' using errcode = '42501';
  end if;
  if not public.is_admin() then
    if r.cap <> o.cap and not public._copre(auth.uid(), r.cap) then
      raise exception 'Il CAP % non è tra i tuoi: chiedi all''amministratore di cambiarlo.', r.cap using errcode = '42501';
    end if;
    if r.partita_iva is distinct from o.partita_iva or r.nome <> o.nome or r.cap <> o.cap then
      select * into d from public._cerca_doppione(r, p_id);
      if d.o_opp is not null or (d.o_cliente is not null and d.o_agente <> auth.uid()) then
        raise exception 'Con questi dati % risulta già presente: chiedi all''amministratore.', r.nome using errcode = '23505';
      end if;
    end if;
  end if;
  update public.opportunita set
    nome = r.nome, tipologia = r.tipologia, cap = r.cap, indirizzo = r.indirizzo, comune = r.comune,
    provincia = r.provincia, partita_iva = r.partita_iva, referente = r.referente, telefono = r.telefono,
    email = r.email, note = r.note, valore_stimato = r.valore_stimato
  where id = p_id;
end
$$;

-- "La prendo io": la prende il primo che preme. L'aggiornamento riesce solo
-- finché l'opportunità è libera, quindi non può averla due persone.
create or replace function public.prendi_opportunita(p_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  o public.opportunita;
begin
  perform public._richiedi_agente(v_utente);
  select * into o from public.opportunita where id = p_id for update;
  if not found or not (public.is_admin() or public._copre(v_utente, o.cap)) then
    raise exception 'Questa opportunità non è nella tua zona.' using errcode = '42501';
  end if;
  if o.stato <> 'nuova' then
    raise exception 'Troppo tardi: % è già stata presa.', o.nome using errcode = '23505';
  end if;
  if o.partita_iva is not null and exists (
    select 1 from public.clienti c where c.partita_iva = o.partita_iva and c.agente_id <> v_utente
  ) then
    raise exception '% è già cliente di un altro agente: chiedi all''amministratore.', o.nome using errcode = '23505';
  end if;
  update public.opportunita set stato = 'assegnata', agente_id = v_utente, assegnata_il = now() where id = p_id;
  perform public._evento(p_id, 'Presa da ' || public._nome(v_utente));
end
$$;

-- Amministratore: assegna a un agente, o la rende di nuovo libera (senza agente).
create or replace function public.assegna_opportunita(p_id bigint, p_agente uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.opportunita;
begin
  perform public._richiedi_admin();
  select * into o from public.opportunita where id = p_id for update;
  if not found then
    raise exception 'Questa opportunità non esiste più.' using errcode = '22023';
  end if;
  if o.stato not in ('nuova', 'assegnata') then
    raise exception 'Questa opportunità è chiusa.' using errcode = '22023';
  end if;
  if o.agente_id is not distinct from p_agente then
    return;
  end if;
  if p_agente is not null then
    perform public._richiedi_agente(p_agente);
  end if;
  update public.opportunita set
    agente_id = p_agente,
    stato = (case when p_agente is null then 'nuova' else 'assegnata' end)::public.stato_opportunita,
    assegnata_il = case when p_agente is not null then now() end
  where id = p_id;
  perform public._evento(p_id, case when p_agente is null then 'Tornata libera per la zona'
                                    else 'Assegnata a ' || public._nome(p_agente) end);
end
$$;

create or replace function public.registra_azione(
  p_id bigint, p_tipo text, p_note text, p_quando timestamptz default now()
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  o public.opportunita := public._opportunita_mia(p_id);
begin
  if o.stato = 'persa' then
    raise exception 'Questa opportunità è persa: riaprila per registrare nuove azioni.' using errcode = '22023';
  end if;
  return public._scrivi_azione(p_id,
    jsonb_build_object('tipo', p_tipo, 'note', p_note, 'quando', coalesce(p_quando, now())), auth.uid());
end
$$;

create or replace function public.segna_persa(p_id bigint, p_motivo text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.opportunita := public._opportunita_mia(p_id);
  v_motivo text := left(trim(coalesce(p_motivo, '')), 1000);
begin
  if o.stato not in ('nuova', 'assegnata') then
    raise exception 'Questa opportunità è già chiusa.' using errcode = '22023';
  end if;
  if v_motivo = '' then
    raise exception 'Scrivi perché è persa.' using errcode = '22023';
  end if;
  update public.opportunita set stato = 'persa', motivo_persa = v_motivo, chiusa_il = now() where id = p_id;
  perform public._evento(p_id, 'Persa: ' || v_motivo);
end
$$;

create or replace function public.riapri_opportunita(p_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.opportunita;
  d record;
begin
  perform public._blocca_doppioni();
  o := public._opportunita_mia(p_id);
  if o.stato <> 'persa' then
    raise exception 'Si riapre solo un''opportunità persa.' using errcode = '22023';
  end if;
  select * into d from public._cerca_doppione(o, p_id);
  if d.o_opp is not null or (d.o_cliente is not null and d.o_agente is distinct from o.agente_id) then
    raise exception '% nel frattempo è seguita con un''altra opportunità.', o.nome using errcode = '23505';
  end if;
  update public.opportunita set
    stato = (case when o.agente_id is null then 'nuova' else 'assegnata' end)::public.stato_opportunita,
    motivo_persa = null, chiusa_il = null
  where id = p_id;
  perform public._evento(p_id, 'Riaperta');
end
$$;

-- Vinta: nasce il cliente, legato all'agente dell'opportunità. Se la partita
-- IVA è già di un cliente dello stesso agente, si aggiunge la sede.
-- p_cliente: partita_iva e ragione_sociale (obbligatorie), indirizzo, comune, provincia, cap.
create or replace function public.segna_vinta(p_id bigint, p_cliente jsonb)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  o public.opportunita := public._opportunita_mia(p_id);
  c public.clienti;
  v_piva text := public._piva(p_cliente ->> 'partita_iva');
  v_ragione text := left(trim(coalesce(p_cliente ->> 'ragione_sociale', '')), 200);
  r public.opportunita;
  v_nuovo boolean := false;
begin
  if o.stato <> 'assegnata' then
    raise exception 'Si segna vinta solo un''opportunità assegnata e ancora aperta.' using errcode = '22023';
  end if;
  if v_piva is null then
    raise exception 'Per creare il cliente serve la partita IVA.' using errcode = '22023';
  end if;
  if v_ragione = '' then
    raise exception 'Per creare il cliente serve la ragione sociale.' using errcode = '22023';
  end if;
  r := public._leggi_dati(jsonb_build_object(
    'nome', o.nome, 'cap', coalesce(nullif(trim(p_cliente ->> 'cap'), ''), o.cap),
    'indirizzo', p_cliente ->> 'indirizzo', 'comune', p_cliente ->> 'comune', 'provincia', p_cliente ->> 'provincia'));

  insert into public.clienti (partita_iva, ragione_sociale, agente_id)
  values (v_piva, v_ragione, o.agente_id)
  on conflict (partita_iva) do nothing
  returning * into c;
  if found then
    v_nuovo := true;
  else
    select * into c from public.clienti where partita_iva = v_piva for update;
    if c.agente_id <> o.agente_id then
      if public.is_admin() then
        raise exception 'Questa partita IVA è già del cliente % di %: prima cambia l''agente del cliente o dell''opportunità.',
          c.ragione_sociale, public._nome(c.agente_id) using errcode = '23505';
      end if;
      raise exception 'Questa partita IVA è già cliente di un altro agente: chiedi all''amministratore.' using errcode = '23505';
    end if;
  end if;

  if not exists (
    select 1 from public.sedi_cliente s
    where s.cliente_id = c.id and s.cap = r.cap
      and public._nome_semplice(s.indirizzo) = public._nome_semplice(r.indirizzo)
  ) then
    insert into public.sedi_cliente (cliente_id, nome, indirizzo, comune, provincia, cap, principale)
    values (c.id, r.nome, r.indirizzo, r.comune, r.provincia, r.cap, v_nuovo);
  end if;

  update public.opportunita set
    stato = 'vinta', chiusa_il = now(), cliente_id = c.id, partita_iva = v_piva,
    cap = r.cap, indirizzo = r.indirizzo, comune = r.comune, provincia = r.provincia
  where id = p_id;
  perform public._evento(p_id, case when v_nuovo then 'Vinta: nuovo cliente ' else 'Vinta: cliente ' end || c.ragione_sociale);
  return c.id;
end
$$;

create or replace function public.elimina_opportunita(p_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public._richiedi_admin();
  delete from public.opportunita where id = p_id and stato <> 'vinta';
  if not found then
    raise exception 'Un''opportunità vinta non si elimina.' using errcode = '22023';
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- Importazione di un elenco (ad esempio dopo una fiera)
-- Le opportunità nascono libere: le vede chi copre il loro CAP.
-- ---------------------------------------------------------------------
create or replace function public.importa_opportunita(p_righe jsonb, p_provenienza text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_import uuid := gen_random_uuid();
  v_riga jsonb;
  v_n int := 0;
  v_ok int := 0;
  v_scoperte int := 0;
  v_scartate jsonb := '[]'::jsonb;
  r public.opportunita;
  d record;
begin
  perform public._richiedi_admin();
  if nullif(trim(p_provenienza), '') is null then
    raise exception 'Scrivi da dove arriva l''elenco, ad esempio il nome della fiera.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_righe) is distinct from 'array' or jsonb_array_length(p_righe) = 0 then
    raise exception 'L''elenco è vuoto.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_righe) > 2000 then
    raise exception 'Al massimo 2000 righe per volta.' using errcode = '22023';
  end if;
  perform public._blocca_doppioni();

  for v_riga in select value from jsonb_array_elements(p_righe) loop
    v_n := v_n + 1;
    begin
      r := public._leggi_dati(v_riga);
    exception when others then
      v_scartate := v_scartate || jsonb_build_object('riga', v_n, 'nome', v_riga ->> 'nome', 'motivo', sqlerrm);
      continue;
    end;
    select * into d from public._cerca_doppione(r, null);
    if d.o_opp is not null or d.o_cliente is not null then
      v_scartate := v_scartate || jsonb_build_object('riga', v_n, 'nome', r.nome, 'motivo',
        case when d.o_cliente is not null then 'è già cliente di ' || public._nome(d.o_agente)
             else 'è già tra le opportunità aperte' end);
      continue;
    end if;
    perform public._crea_opportunita(r, null, null, left(trim(p_provenienza), 200), v_import);
    v_ok := v_ok + 1;
    if not exists (select 1 from public.zone_cap z where z.cap = public.cap_zona(r.cap)) then
      v_scoperte := v_scoperte + 1;
    end if;
  end loop;

  return jsonb_build_object('importazione_id', v_import, 'inserite', v_ok, 'scoperte', v_scoperte, 'scartate', v_scartate);
end
$$;

-- Toglie le opportunità di un'importazione sbagliata, se nessuno le ha ancora prese.
create or replace function public.annulla_importazione(p_importazione uuid)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_n int;
begin
  perform public._richiedi_admin();
  delete from public.opportunita where importazione_id = p_importazione and stato = 'nuova';
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- ---------------------------------------------------------------------
-- Clienti
-- ---------------------------------------------------------------------
create or replace function public.aggiungi_sede(p_cliente bigint, p_dati jsonb)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  c public.clienti;
  r public.opportunita;
  v_id bigint;
begin
  select * into c from public.clienti where id = p_cliente;
  if not found or not (public.is_admin() or c.agente_id = v_utente) then
    raise exception 'Questo cliente non è tuo.' using errcode = '42501';
  end if;
  r := public._leggi_dati(p_dati || jsonb_build_object('nome', coalesce(nullif(trim(p_dati ->> 'nome'), ''), c.ragione_sociale)));
  insert into public.sedi_cliente (cliente_id, nome, indirizzo, comune, provincia, cap)
  values (c.id, r.nome, r.indirizzo, r.comune, r.provincia, r.cap)
  returning id into v_id;
  return v_id;
end
$$;

-- Il cliente e le sue opportunità aperte passano al nuovo agente.
create or replace function public.cambia_agente_cliente(p_cliente bigint, p_agente uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_opp bigint;
begin
  perform public._richiedi_admin();
  perform public._richiedi_agente(p_agente);
  update public.clienti set agente_id = p_agente where id = p_cliente;
  if not found then
    raise exception 'Questo cliente non esiste più.' using errcode = '22023';
  end if;
  for v_opp in
    select o.id from public.opportunita o
    join public.clienti c on c.id = p_cliente
    where o.stato in ('nuova', 'assegnata')
      and (o.cliente_id = c.id or o.partita_iva = c.partita_iva)
  loop
    perform public.assegna_opportunita(v_opp, p_agente);
  end loop;
end
$$;

-- ---------------------------------------------------------------------
-- Richieste all'amministratore
-- ---------------------------------------------------------------------
create or replace function public.richiedi_cap(p_cap text, p_motivo text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  v_cap text;
  v_id bigint;
begin
  if trim(coalesce(p_cap, '')) !~ '^[0-9]{5}$' then
    raise exception 'Il CAP deve avere 5 cifre.' using errcode = '22023';
  end if;
  if nullif(trim(p_motivo), '') is null then
    raise exception 'Scrivi il motivo della richiesta.' using errcode = '22023';
  end if;
  v_cap := public.cap_zona(trim(p_cap));
  if public._copre(v_utente, v_cap) then
    raise exception 'Il CAP % è già tra i tuoi.', v_cap using errcode = '23505';
  end if;
  if exists (select 1 from public.richieste q where q.richiedente_id = v_utente and q.tipo = 'cap'
             and q.stato = 'in_attesa' and q.dati ->> 'cap' = v_cap) then
    raise exception 'Hai già una richiesta in attesa per il CAP %.', v_cap using errcode = '23505';
  end if;
  insert into public.richieste (tipo, richiedente_id, dati, motivo)
  values ('cap', v_utente, jsonb_build_object('cap', v_cap), trim(p_motivo))
  returning id into v_id;
  return v_id;
end
$$;

create or replace function public.richiedi_cambio_agente(p_cliente bigint, p_motivo text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  v_id bigint;
begin
  if not exists (select 1 from public.clienti c where c.id = p_cliente and c.agente_id = v_utente) then
    raise exception 'Questo cliente non è tuo.' using errcode = '42501';
  end if;
  if nullif(trim(p_motivo), '') is null then
    raise exception 'Scrivi il motivo della richiesta.' using errcode = '22023';
  end if;
  if exists (select 1 from public.richieste q where q.cliente_id = p_cliente and q.stato = 'in_attesa') then
    raise exception 'C''è già una richiesta in attesa per questo cliente.' using errcode = '23505';
  end if;
  insert into public.richieste (tipo, richiedente_id, cliente_id, motivo)
  values ('cambio_agente', v_utente, p_cliente, trim(p_motivo))
  returning id into v_id;
  return v_id;
end
$$;

-- Approva o rifiuta. L'approvazione esegue la modifica nella stessa
-- operazione: se qualcosa non va, la richiesta resta in attesa.
-- p_agente: l'agente scelto; se manca, chi ha fatto la richiesta.
create or replace function public.decidi_richiesta(
  p_id bigint, p_approva boolean, p_agente uuid default null, p_nota text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  q public.richieste;
  r public.opportunita;
  d record;
  v_agente uuid;
  v_opp bigint;
begin
  perform public._richiedi_admin();
  select * into q from public.richieste where id = p_id for update;
  if not found or q.stato <> 'in_attesa' then
    raise exception 'Questa richiesta è già stata decisa.' using errcode = '23505';
  end if;

  if p_approva then
    v_agente := coalesce(p_agente, q.richiedente_id);
    perform public._richiedi_agente(v_agente);
    if q.tipo = 'opportunita' then
      perform public._blocca_doppioni();
      r := public._leggi_dati(q.dati);
      select * into d from public._cerca_doppione(r, null);
      if d.o_opp is not null then
        -- C'è già un'opportunità aperta: passa all'agente scelto con il suo storico, senza crearne un'altra.
        v_opp := d.o_opp;
        perform public.assegna_opportunita(v_opp, v_agente);
        perform public._evento(v_opp, 'Richiesta di ' || public._nome(q.richiedente_id) || ' approvata: ' || q.motivo);
      else
        v_opp := public._crea_opportunita(r, v_agente,
          case when d.o_agente = v_agente then d.o_cliente end, null, null);
      end if;
      if jsonb_typeof(q.dati -> 'azione') = 'object' then
        perform public._scrivi_azione(v_opp, q.dati -> 'azione', q.richiedente_id);
      end if;
    elsif q.tipo = 'cap' then
      if not public._copre(v_agente, q.dati ->> 'cap') then
        insert into public.zone_cap (cap, agente_id) values (public.cap_zona(q.dati ->> 'cap'), v_agente);
      end if;
    else
      if p_agente is null or p_agente = q.richiedente_id then
        raise exception 'Scegli il nuovo agente del cliente.' using errcode = '22023';
      end if;
      perform public.cambia_agente_cliente(q.cliente_id, p_agente);
    end if;
  end if;

  update public.richieste set
    stato = (case when p_approva then 'approvata' else 'rifiutata' end)::public.stato_richiesta,
    nota_decisione = nullif(trim(p_nota), ''), decisa_da = auth.uid(), decisa_il = now(), opportunita_id = v_opp
  where id = p_id;
end
$$;

-- ---------------------------------------------------------------------
-- Trigger
-- ---------------------------------------------------------------------

-- Chi smette di vendere non deve lasciare opportunità aperte o clienti.
create or replace function public.tg_profili_smette_di_vendere()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.ruolo <> 'agente' and not new.anche_agente then
    if exists (select 1 from public.opportunita o where o.agente_id = new.id and o.stato = 'assegnata') then
      raise exception '% ha delle opportunità aperte: prima assegnale a un altro agente.', new.nome using errcode = '23514';
    end if;
    if exists (select 1 from public.clienti c where c.agente_id = new.id) then
      raise exception '% ha dei clienti: prima passali a un altro agente.', new.nome using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;
create or replace trigger profili_smette_di_vendere
  before update of ruolo, anche_agente on public.profili
  for each row execute function public.tg_profili_smette_di_vendere();
revoke execute on function public.tg_profili_smette_di_vendere() from public, anon, authenticated;

create or replace trigger audit_opportunita  after insert or update or delete on public.opportunita  for each row execute function public.tg_audit();
create or replace trigger audit_azioni       after insert or update or delete on public.azioni       for each row execute function public.tg_audit();
create or replace trigger audit_clienti      after insert or update or delete on public.clienti      for each row execute function public.tg_audit();
create or replace trigger audit_sedi_cliente after insert or update or delete on public.sedi_cliente for each row execute function public.tg_audit();
create or replace trigger audit_richieste    after insert or update or delete on public.richieste    for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Row Level Security: sola lettura, si scrive con le funzioni qui sopra.
-- ---------------------------------------------------------------------
alter table public.opportunita  enable row level security;
alter table public.azioni       enable row level security;
alter table public.clienti      enable row level security;
alter table public.sedi_cliente enable row level security;
alter table public.richieste    enable row level security;

-- L'agente vede le proprie e quelle libere della sua zona; il capo agente
-- anche quelle aperte dei suoi sub-agenti; l'amministratore tutte.
drop policy if exists opportunita_lettura on public.opportunita;
create policy opportunita_lettura on public.opportunita for select to authenticated
  using (
    (select public.is_admin())
    or agente_id = (select public.uid_attivo())
    or (stato = 'nuova' and public.cap_zona(cap) in (select public.mie_zone()))
    or (stato = 'assegnata' and agente_id in (select public.miei_sub_agenti()))
  );

-- Lo storico lo vede chi vede l'opportunità.
drop policy if exists azioni_lettura on public.azioni;
create policy azioni_lettura on public.azioni for select to authenticated
  using (exists (select 1 from public.opportunita o where o.id = opportunita_id));

drop policy if exists clienti_lettura on public.clienti;
create policy clienti_lettura on public.clienti for select to authenticated
  using ((select public.is_admin()) or agente_id = (select public.uid_attivo()));

drop policy if exists sedi_lettura on public.sedi_cliente;
create policy sedi_lettura on public.sedi_cliente for select to authenticated
  using (exists (select 1 from public.clienti c where c.id = cliente_id));

drop policy if exists richieste_lettura on public.richieste;
create policy richieste_lettura on public.richieste for select to authenticated
  using ((select public.is_admin()) or richiedente_id = (select public.uid_attivo()));

-- Elenco per l'app: con zona, agente e ultima azione. Vale la RLS di chi legge.
create or replace view public.opportunita_elenco
with (security_invoker = true)
as
select
  o.*,
  exists (select 1 from public.zone_cap z where z.cap = public.cap_zona(o.cap)) as zona_coperta,
  p.nome as agente_nome,
  coalesce(a.n, 0)::int as n_azioni,
  a.ultima as ultima_azione
from public.opportunita o
left join public.profili p on p.id = o.agente_id
left join lateral (
  select count(*) as n, max(x.quando) as ultima
  from public.azioni x where x.opportunita_id = o.id and x.tipo <> 'evento'
) a on true;

-- ---------------------------------------------------------------------
-- Privilegi
-- ---------------------------------------------------------------------
revoke all on public.opportunita, public.azioni, public.clienti, public.sedi_cliente, public.richieste,
              public.opportunita_elenco from anon, authenticated;
grant select on public.opportunita, public.azioni, public.clienti, public.sedi_cliente, public.richieste,
                public.opportunita_elenco to authenticated;

do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'public.mie_zone()',
    'public.inserisci_opportunita(jsonb, uuid, boolean, jsonb, boolean, text)',
    'public.modifica_opportunita(bigint, jsonb)',
    'public.prendi_opportunita(bigint)',
    'public.assegna_opportunita(bigint, uuid)',
    'public.registra_azione(bigint, text, text, timestamptz)',
    'public.segna_persa(bigint, text)',
    'public.riapri_opportunita(bigint)',
    'public.segna_vinta(bigint, jsonb)',
    'public.elimina_opportunita(bigint)',
    'public.importa_opportunita(jsonb, text)',
    'public.annulla_importazione(uuid)',
    'public.aggiungi_sede(bigint, jsonb)',
    'public.cambia_agente_cliente(bigint, uuid)',
    'public.richiedi_cap(text, text)',
    'public.richiedi_cambio_agente(bigint, text)',
    'public.decidi_richiesta(bigint, boolean, uuid, text)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;

-- Fa vedere subito le nuove tabelle all'app.
notify pgrst, 'reload schema';
