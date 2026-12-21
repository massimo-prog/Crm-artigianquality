-- =====================================================================
-- CRM rete commerciale Artigianquality - Fase 1 "Base"
-- Profili e ruoli, aliquote, zone CAP (senza esclusiva), storico zone,
-- audit_log, configurazione, permessi per riga (Row Level Security).
--
-- Regole imposte dal database (non dall'interfaccia):
--   * un CAP può essere coperto da più agenti (nessuna esclusiva di zona),
--     ma lo stesso agente non ha due volte lo stesso CAP;
--   * un agente vede soltanto i propri dati;
--   * solo l'amministratore (con verifica in due passaggi) modifica
--     profili, zone, aliquote e configurazione;
--   * ogni modifica lascia una riga in audit_log, che non si può
--     modificare né cancellare.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tipi
-- ---------------------------------------------------------------------
create type public.ruolo_utente as enum ('amministratore', 'agente');

-- ---------------------------------------------------------------------
-- Tabelle
-- ---------------------------------------------------------------------

-- Configurazione a una riga, scrivibile solo dall'amministratore.
create table public.config (
  id                    boolean primary key default true check (id),
  email_ufficio_ordini  text check (email_ufficio_ordini is null or email_ufficio_ordini ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  tetto_sconto          numeric(5,2) not null default 15 check (tetto_sconto between 0 and 100),
  mfa_amministratore    boolean not null default true,
  aggiornato_il         timestamptz not null default now()
);
comment on table public.config is 'Impostazioni generali (una sola riga).';
comment on column public.config.mfa_amministratore is 'Se vero, l''amministratore deve aver completato la verifica in due passaggi per avere i suoi poteri.';
insert into public.config (id) values (true);

create table public.profili (
  id              uuid primary key references auth.users (id) on delete cascade,
  nome            text not null check (length(trim(nome)) > 0),
  email           text not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  ruolo           public.ruolo_utente not null default 'agente',
  attivo          boolean not null default true,
  capo_agente_id  uuid references public.profili (id) on delete restrict,
  creato_il       timestamptz not null default now(),
  constraint profili_capo_non_se_stesso check (capo_agente_id is distinct from id)
);
comment on table public.profili is 'Utenti dell''app: amministratori e agenti (anche sub-agenti tramite capo_agente_id).';
create index profili_capo_idx on public.profili (capo_agente_id);

create table public.aliquote (
  id                   bigint generated always as identity primary key,
  agente_id            uuid not null references public.profili (id) on delete cascade,
  provvigione_diretta  numeric(5,2) not null default 10 check (provvigione_diretta between 0 and 100),
  provvigione_sub      numeric(5,2) not null default 2  check (provvigione_sub between 0 and 100),
  valida_dal           date not null default ((now() at time zone 'Europe/Rome')::date),
  creato_il            timestamptz not null default now(),
  constraint aliquote_una_per_data unique (agente_id, valida_dal)
);
comment on table public.aliquote is 'Storico delle aliquote: una nuova riga vale dalla sua data e non cambia i calcoli passati.';

-- Zone: un CAP può essere coperto da più agenti, una sola volta ciascuno.
create table public.zone_cap (
  cap            char(5) not null check (cap ~ '^[0-9]{5}$'),
  agente_id      uuid not null references public.profili (id) on delete restrict,
  assegnato_da   uuid references public.profili (id) on delete set null default auth.uid(),
  assegnato_il   timestamptz not null default now(),
  primary key (cap, agente_id)
);
comment on table public.zone_cap is 'Zone degli agenti, senza esclusiva: un CAP può avere più agenti. Un CAP assente è zona scoperta.';
create index zone_cap_agente_idx on public.zone_cap (agente_id);

create table public.zone_storico (
  id            bigint generated always as identity primary key,
  cap           char(5) not null,
  agente_id     uuid not null references public.profili (id) on delete restrict,
  dal           timestamptz not null default now(),
  al            timestamptz,
  assegnato_da  uuid references public.profili (id) on delete set null
);
comment on table public.zone_storico is 'Chi ha avuto ogni CAP e quando. Scritta solo dal trigger di zone_cap.';
create index zone_storico_cap_idx on public.zone_storico (cap, dal desc);
create index zone_storico_agente_idx on public.zone_storico (agente_id);

-- Tabella di appoggio per mostrare comune e provincia di un CAP.
create table public.cap_localita (
  cap        char(5) not null check (cap ~ '^[0-9]{5}$'),
  comune     text not null,
  provincia  char(2) not null,
  primary key (cap, comune)
);
comment on table public.cap_localita is 'Elenco CAP, comune, provincia (solo per i nomi dei luoghi; l''unità di zona resta il CAP).';

-- Città con più CAP: la zona si assegna con il CAP generico della città
-- (es. 40100 Bologna), che copre tutti i CAP con le stesse prime tre cifre
-- (40121, 40122, …). I singoli CAP di queste città non si assegnano.
create table public.cap_generici (
  cap        char(5) primary key check (cap ~ '^[0-9]{3}00$'),
  comune     text not null,
  provincia  char(2) not null
);
comment on table public.cap_generici is 'CAP generici delle città con più CAP. Modificabile dall''amministratore.';
insert into public.cap_generici (cap, comune, provincia) values
  ('00100', 'Roma', 'RM'),
  ('06100', 'Perugia', 'PG'),
  ('09100', 'Cagliari', 'CA'),
  ('10100', 'Torino', 'TO'),
  ('16100', 'Genova', 'GE'),
  ('20100', 'Milano', 'MI'),
  ('24100', 'Bergamo', 'BG'),
  ('25100', 'Brescia', 'BS'),
  ('29100', 'Piacenza', 'PC'),
  ('30100', 'Venezia', 'VE'),
  ('34100', 'Trieste', 'TS'),
  ('35100', 'Padova', 'PD'),
  ('37100', 'Verona', 'VR'),
  ('38100', 'Trento', 'TN'),
  ('40100', 'Bologna', 'BO'),
  ('41100', 'Modena', 'MO'),
  ('42100', 'Reggio Emilia', 'RE'),
  ('43100', 'Parma', 'PR'),
  ('44100', 'Ferrara', 'FE'),
  ('47100', 'Forlì', 'FC'),
  ('47900', 'Rimini', 'RN'),
  ('48100', 'Ravenna', 'RA'),
  ('50100', 'Firenze', 'FI'),
  ('56100', 'Pisa', 'PI'),
  ('57100', 'Livorno', 'LI'),
  ('60100', 'Ancona', 'AN'),
  ('61100', 'Pesaro', 'PU'),
  ('65100', 'Pescara', 'PE'),
  ('70100', 'Bari', 'BA'),
  ('71100', 'Foggia', 'FG'),
  ('74100', 'Taranto', 'TA'),
  ('80100', 'Napoli', 'NA'),
  ('84100', 'Salerno', 'SA'),
  ('89100', 'Reggio Calabria', 'RC'),
  ('90100', 'Palermo', 'PA'),
  ('95100', 'Catania', 'CT'),
  ('98100', 'Messina', 'ME');

create table public.audit_log (
  id         bigint generated always as identity primary key,
  utente_id  uuid,
  azione     text not null check (azione in ('INSERT', 'UPDATE', 'DELETE')),
  tabella    text not null,
  record_id  text,
  prima      jsonb,
  dopo       jsonb,
  istante    timestamptz not null default now()
);
comment on table public.audit_log is 'Traccia di ogni modifica: chi, cosa, quando. Solo inserimenti.';
create index audit_log_tabella_idx on public.audit_log (tabella, record_id);
create index audit_log_istante_idx on public.audit_log (istante desc);
create index audit_log_utente_idx on public.audit_log (utente_id);

-- ---------------------------------------------------------------------
-- Funzioni di supporto per i permessi
-- (security definer: leggono profili e config senza passare dalla RLS)
-- ---------------------------------------------------------------------

-- L'utente collegato, solo se il suo profilo esiste ed è attivo.
create or replace function public.uid_attivo()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.id from public.profili p where p.id = auth.uid() and p.attivo
$$;

-- Vero se l'utente collegato è un amministratore attivo e, se richiesto
-- dalla configurazione, ha completato la verifica in due passaggi (aal2).
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.profili p
    cross join public.config c
    where p.id = auth.uid()
      and p.attivo
      and p.ruolo = 'amministratore'
      and (not c.mfa_amministratore or coalesce(auth.jwt() ->> 'aal', '') = 'aal2')
  )
$$;

-- I sub-agenti attivi dell'utente collegato (se è un capo agente).
create or replace function public.miei_sub_agenti()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select s.id
  from public.profili s
  where s.capo_agente_id = public.uid_attivo()
$$;

-- Il CAP che identifica la zona: per le città con più CAP è il CAP generico
-- (40121 -> 40100), per gli altri comuni è il CAP stesso.
create or replace function public.cap_zona(p_cap text)
returns char(5)
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select g.cap from public.cap_generici g where g.cap = left(p_cap, 3) || '00'),
    p_cap
  )::char(5)
$$;

-- ---------------------------------------------------------------------
-- Trigger: regole sui profili
-- ---------------------------------------------------------------------
create or replace function public.tg_profili_valida()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_capo public.profili;
begin
  new.email := lower(trim(new.email));
  new.nome := trim(new.nome);

  if new.capo_agente_id is not null then
    if new.ruolo <> 'agente' then
      raise exception 'Solo un agente può essere sub-agente.' using errcode = '23514';
    end if;
    select * into v_capo from public.profili where id = new.capo_agente_id;
    if not found then
      raise exception 'Il capo agente indicato non esiste.' using errcode = '23503';
    end if;
    if v_capo.ruolo <> 'agente' then
      raise exception 'Il capo agente deve essere un agente.' using errcode = '23514';
    end if;
    if v_capo.capo_agente_id is not null then
      raise exception '% è a sua volta sub-agente: è previsto un solo livello.', v_capo.nome using errcode = '23514';
    end if;
    if exists (select 1 from public.profili s where s.capo_agente_id = new.id) then
      raise exception '% ha già dei sub-agenti e non può diventare sub-agente.', new.nome using errcode = '23514';
    end if;
  end if;

  if new.ruolo = 'amministratore' then
    if exists (select 1 from public.profili s where s.capo_agente_id = new.id) then
      raise exception '% ha dei sub-agenti: non può diventare amministratore.', new.nome using errcode = '23514';
    end if;
    if exists (select 1 from public.zone_cap z where z.agente_id = new.id) then
      raise exception '% ha dei CAP assegnati: non può diventare amministratore.', new.nome using errcode = '23514';
    end if;
  end if;

  -- L'amministratore non può togliersi da solo ruolo o accesso (evita di restare chiusi fuori).
  if tg_op = 'UPDATE' and old.id = auth.uid() then
    if new.ruolo <> old.ruolo or (old.attivo and not new.attivo) then
      raise exception 'Non puoi cambiare il tuo ruolo né disattivare il tuo account.' using errcode = '42501';
    end if;
  end if;

  return new;
end
$$;

create trigger profili_valida
  before insert or update on public.profili
  for each row execute function public.tg_profili_valida();

-- Ogni nuovo agente parte con le aliquote iniziali (10% e 2%).
create or replace function public.tg_profili_aliquota_iniziale()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.ruolo = 'agente' then
    insert into public.aliquote (agente_id) values (new.id)
    on conflict (agente_id, valida_dal) do nothing;
  end if;
  return null;
end
$$;

create trigger profili_aliquota_iniziale
  after insert on public.profili
  for each row execute function public.tg_profili_aliquota_iniziale();

-- Le aliquote già in vigore non cambiano: si aggiunge una nuova riga con data
-- da oggi in poi. Dall'editor SQL (nessun utente collegato) si possono
-- caricare anche date passate, ad esempio per importare lo storico iniziale.
create or replace function public.tg_aliquote_no_passato()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  if tg_op in ('UPDATE', 'DELETE') and old.valida_dal < v_oggi then
    raise exception 'Un''aliquota già in vigore non si modifica: aggiungine una nuova valida da oggi in poi.' using errcode = '42501';
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.valida_dal < v_oggi then
    raise exception 'La data di validità non può essere nel passato: i calcoli già fatti non cambiano.' using errcode = '22023';
  end if;
  return coalesce(new, old);
end
$$;

create trigger aliquote_no_passato
  before insert or update or delete on public.aliquote
  for each row execute function public.tg_aliquote_no_passato();

-- ---------------------------------------------------------------------
-- Trigger: zone CAP
-- ---------------------------------------------------------------------

-- Controlli prima di scrivere: una zona non si modifica (si toglie e si
-- riassegna, così lo storico resta pulito) e si assegna solo ad agenti attivi.
create or replace function public.tg_zone_cap_valida()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_ag public.profili;
begin
  if tg_op = 'UPDATE' and (new.cap <> old.cap or new.agente_id <> old.agente_id) then
    raise exception 'Una zona non si modifica: togli il CAP all''agente e assegnalo di nuovo.' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' and exists (
    select 1 from public.zone_cap z where z.cap = new.cap and z.agente_id = new.agente_id
  ) then
    raise exception 'Il CAP % è già assegnato a questo agente.', new.cap using errcode = '23505';
  end if;

  if tg_op = 'INSERT' and public.cap_zona(new.cap) <> new.cap then
    raise exception 'Il CAP % è di %: assegna il CAP generico % (tutta la città).',
      new.cap, (select g.comune from public.cap_generici g where g.cap = public.cap_zona(new.cap)), public.cap_zona(new.cap)
      using errcode = '22023';
  end if;

  select * into v_ag from public.profili where id = new.agente_id;
  if not found or v_ag.ruolo <> 'agente' then
    raise exception 'I CAP si assegnano solo agli agenti.' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' and not v_ag.attivo then
    raise exception '% non è attivo: non può ricevere CAP.', v_ag.nome using errcode = '23514';
  end if;
  return new;
end
$$;

create trigger zone_cap_valida
  before insert or update on public.zone_cap
  for each row execute function public.tg_zone_cap_valida();

-- Storico: a ogni assegnazione si apre un periodo, a ogni rimozione si chiude.
create or replace function public.tg_zone_cap_storico()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.zone_storico
       set al = now()
     where cap = old.cap and agente_id = old.agente_id and al is null;
  elsif tg_op = 'INSERT' then
    insert into public.zone_storico (cap, agente_id, dal, assegnato_da)
    values (new.cap, new.agente_id, now(), auth.uid());
  end if;
  return null;
end
$$;

create trigger zone_cap_storico
  after insert or delete on public.zone_cap
  for each row execute function public.tg_zone_cap_storico();

-- ---------------------------------------------------------------------
-- Trigger: audit_log (scritto dal database, mai dall'app)
-- ---------------------------------------------------------------------
create or replace function public.tg_audit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_prima jsonb;
  v_dopo jsonb;
  v_rec jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_prima := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_dopo := to_jsonb(new); end if;
  if tg_op = 'UPDATE' and v_prima = v_dopo then
    return null;
  end if;
  v_rec := coalesce(v_dopo, v_prima);
  insert into public.audit_log (utente_id, azione, tabella, record_id, prima, dopo)
  values (
    auth.uid(), tg_op, tg_table_name,
    coalesce(v_rec ->> 'id', v_rec ->> 'cap'),
    v_prima, v_dopo
  );
  return null;
end
$$;

create trigger audit_profili     after insert or update or delete on public.profili  for each row execute function public.tg_audit();
create trigger audit_aliquote    after insert or update or delete on public.aliquote for each row execute function public.tg_audit();
create trigger audit_zone_cap    after insert or update or delete on public.zone_cap for each row execute function public.tg_audit();
create trigger audit_config      after insert or update or delete on public.config   for each row execute function public.tg_audit();

-- audit_log: solo inserimenti. Nemmeno l'amministratore modifica o cancella.
create or replace function public.tg_audit_log_immutabile()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Lo storico delle modifiche (audit_log) non si modifica e non si cancella.' using errcode = '42501';
end
$$;

create trigger audit_log_immutabile
  before update or delete on public.audit_log
  for each row execute function public.tg_audit_log_immutabile();
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.tg_audit_log_immutabile();

create or replace function public.tg_config_aggiornato()
returns trigger
language plpgsql
as $$
begin
  new.aggiornato_il := now();
  return new;
end
$$;

create trigger config_aggiornato
  before update on public.config
  for each row execute function public.tg_config_aggiornato();

-- ---------------------------------------------------------------------
-- Operazioni sulle zone (chiamate dall'app)
-- ---------------------------------------------------------------------

-- Trasforma "20121-20125, 20131" nell'elenco dei CAP. Massimo 500 per operazione.
create or replace function public.espandi_cap(p_testo text)
returns text[]
language plpgsql immutable set search_path = ''
as $$
declare
  v_tok text;
  v_m text[];
  v_da int;
  v_a int;
  v_out text[] := '{}';
  v_bad text[] := '{}';
begin
  p_testo := regexp_replace(coalesce(p_testo, ''), '\s*-\s*', '-', 'g');
  foreach v_tok in array regexp_split_to_array(trim(p_testo), '[,;\s]+') loop
    continue when v_tok = '';
    v_m := regexp_match(v_tok, '^([0-9]{5})(?:-([0-9]{5}))?$');
    if v_m is null then
      v_bad := v_bad || v_tok;
      continue;
    end if;
    v_da := v_m[1]::int;
    v_a := coalesce(v_m[2], v_m[1])::int;
    if v_a < v_da then
      v_bad := v_bad || v_tok;
      continue;
    end if;
    if v_a - v_da >= 500 then
      raise exception 'Al massimo 500 CAP per operazione.' using errcode = '22023';
    end if;
    for i in v_da..v_a loop
      v_out := v_out || lpad(i::text, 5, '0');
    end loop;
  end loop;

  if cardinality(v_bad) > 0 then
    raise exception 'Formato non valido: %. Usa CAP di 5 cifre o intervalli, ad esempio 20121-20125, 20131.',
      array_to_string(v_bad[1:3], ', ') using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct c order by c), '{}') into v_out from unnest(v_out) c;
  if cardinality(v_out) = 0 then
    raise exception 'Indica almeno un CAP.' using errcode = '22023';
  end if;
  if cardinality(v_out) > 500 then
    raise exception 'Al massimo 500 CAP per operazione (ne hai indicati %).', cardinality(v_out) using errcode = '22023';
  end if;
  return v_out;
end
$$;

create or replace function public._richiedi_admin()
returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Operazione riservata all''amministratore (con verifica in due passaggi completata).' using errcode = '42501';
  end if;
end
$$;

-- Assegna CAP (singoli o intervalli) a un agente. Un CAP può avere anche
-- altri agenti: non c'è esclusiva. I CAP che l'agente ha già vengono saltati.
-- Restituisce quanti CAP sono stati aggiunti ora.
create or replace function public.assegna_cap(p_agente uuid, p_cap text)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  v_n int;
  v_citta text;
begin
  perform public._richiedi_admin();
  select string_agg(distinct g.cap || ' ' || g.comune, ', ') into v_citta
  from unnest(public.espandi_cap(p_cap)) c
  join public.cap_generici g on g.cap = public.cap_zona(c) and g.cap <> c;
  if v_citta is not null then
    raise exception 'Per le città con più CAP si assegna solo il CAP generico: usa %. Nessuna modifica applicata.', v_citta
      using errcode = '22023';
  end if;
  insert into public.zone_cap (cap, agente_id)
  select c, p_agente from unnest(public.espandi_cap(p_cap)) c
  where not exists (select 1 from public.zone_cap z where z.cap = c and z.agente_id = p_agente);
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- Toglie CAP a un agente; senza agente li toglie a tutti (tornano zona scoperta).
create or replace function public.libera_cap(p_cap text, p_agente uuid default null)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  v_n int;
begin
  perform public._richiedi_admin();
  delete from public.zone_cap
  where cap = any (public.espandi_cap(p_cap))
    and (p_agente is null or agente_id = p_agente);
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- Gli agenti che coprono un CAP qualsiasi (anche un CAP di via di una città:
-- 40121 cerca la zona 40100). Rispetta i permessi: l'agente vede solo sé stesso.
create or replace function public.agenti_del_cap(p_cap text)
returns setof uuid
language sql stable security invoker set search_path = ''
as $$
  select z.agente_id from public.zone_cap z where z.cap = public.cap_zona(p_cap)
$$;

-- Crea il primo amministratore. Si usa una sola volta dall'editor SQL di
-- Supabase, dopo aver creato l'utente in Authentication > Users.
create or replace function public.crea_primo_amministratore(p_email text, p_nome text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if exists (select 1 from public.profili where ruolo = 'amministratore') then
    raise exception 'Esiste già un amministratore.';
  end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then
    raise exception 'Nessun utente con email %: crealo prima in Authentication > Users.', p_email;
  end if;
  insert into public.profili (id, nome, email, ruolo) values (v_id, p_nome, p_email, 'amministratore');
  return v_id;
end
$$;

-- ---------------------------------------------------------------------
-- Vista: aliquota in vigore oggi per ogni agente
-- ---------------------------------------------------------------------
create view public.aliquote_correnti
with (security_invoker = true)
as
select distinct on (a.agente_id)
  a.agente_id, a.provvigione_diretta, a.provvigione_sub, a.valida_dal
from public.aliquote a
where a.valida_dal <= (now() at time zone 'Europe/Rome')::date
order by a.agente_id, a.valida_dal desc;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.config        enable row level security;
alter table public.profili       enable row level security;
alter table public.aliquote      enable row level security;
alter table public.zone_cap      enable row level security;
alter table public.zone_storico  enable row level security;
alter table public.cap_localita  enable row level security;
alter table public.cap_generici  enable row level security;
alter table public.audit_log     enable row level security;

-- config: la leggono gli utenti attivi, la modifica solo l'amministratore.
create policy config_lettura on public.config for select to authenticated
  using (public.uid_attivo() is not null);
create policy config_modifica on public.config for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- profili: ognuno vede il proprio; il capo agente vede i suoi sub-agenti; l'amministratore tutti.
create policy profili_lettura on public.profili for select to authenticated
  using (
    id = auth.uid()
    or public.is_admin()
    or id in (select public.miei_sub_agenti())
  );
create policy profili_inserimento on public.profili for insert to authenticated
  with check (public.is_admin());
create policy profili_modifica on public.profili for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy profili_cancellazione on public.profili for delete to authenticated
  using (public.is_admin());

-- aliquote: l'agente vede solo le proprie; scrive solo l'amministratore.
create policy aliquote_lettura on public.aliquote for select to authenticated
  using (agente_id = public.uid_attivo() or public.is_admin());
create policy aliquote_inserimento on public.aliquote for insert to authenticated
  with check (public.is_admin());
create policy aliquote_modifica on public.aliquote for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy aliquote_cancellazione on public.aliquote for delete to authenticated
  using (public.is_admin());

-- zone_cap: l'agente vede solo i propri CAP; scrive solo l'amministratore.
create policy zone_lettura on public.zone_cap for select to authenticated
  using (agente_id = public.uid_attivo() or public.is_admin());
create policy zone_inserimento on public.zone_cap for insert to authenticated
  with check (public.is_admin());
create policy zone_modifica on public.zone_cap for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy zone_cancellazione on public.zone_cap for delete to authenticated
  using (public.is_admin());

-- zone_storico: sola lettura (la scrive il trigger).
create policy zone_storico_lettura on public.zone_storico for select to authenticated
  using (agente_id = public.uid_attivo() or public.is_admin());

-- cap_localita: dati pubblici di consultazione.
create policy cap_localita_lettura on public.cap_localita for select to authenticated
  using (public.uid_attivo() is not null);
create policy cap_localita_scrittura on public.cap_localita for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy cap_generici_lettura on public.cap_generici for select to authenticated
  using (public.uid_attivo() is not null);
create policy cap_generici_scrittura on public.cap_generici for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- audit_log: lo consulta solo l'amministratore; nessuno scrive dall'app.
create policy audit_lettura on public.audit_log for select to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------
-- Privilegi: nulla agli utenti non collegati, il minimo agli altri.
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select, update                  on public.config       to authenticated;
grant select, insert, update, delete  on public.profili      to authenticated;
grant select, insert, update, delete  on public.aliquote     to authenticated;
grant select, insert, update, delete  on public.zone_cap     to authenticated;
grant select                          on public.zone_storico to authenticated;
grant select, insert, update, delete  on public.cap_localita to authenticated;
grant select                          on public.audit_log    to authenticated;
grant select, insert, update, delete  on public.cap_generici to authenticated;
grant select                          on public.aliquote_correnti to authenticated;

grant execute on function public.uid_attivo()                to authenticated;
grant execute on function public.is_admin()                  to authenticated;
grant execute on function public.miei_sub_agenti()           to authenticated;
grant execute on function public._richiedi_admin()           to authenticated;
grant execute on function public.espandi_cap(text)           to authenticated;
grant execute on function public.cap_zona(text)              to authenticated;
grant execute on function public.agenti_del_cap(text)        to authenticated;
grant execute on function public.assegna_cap(uuid, text)     to authenticated;
grant execute on function public.libera_cap(text, uuid)      to authenticated;
-- crea_primo_amministratore resta solo per l'editor SQL (ruolo postgres).
