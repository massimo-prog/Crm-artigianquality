-- =====================================================================
-- CRM rete commerciale Artigianquality - Fase 3 "Ordini"
-- Listino, ordini con le loro righe, invio per email all'ufficio ordini,
-- richieste di sconto e di modifica di un ordine inviato.
--
-- Regole imposte dal database:
--   * il listino è unico e lo cambia solo l'amministratore; il prezzo si
--     copia sulla riga, quindi un cambio non tocca gli ordini esistenti;
--   * l'ordine passa a "inviato" solo quando l'email è partita davvero:
--     lo segna la funzione server invia-ordine, non l'app;
--   * un ordine inviato non si modifica: lo riapre solo l'amministratore;
--   * uno sconto oltre il tetto (config.tetto_sconto) blocca l'invio finché
--     l'amministratore non lo approva.
--
-- Il listino è al kg e i formati sono a pezzo: l'agente ordina i pezzi, il
-- peso e l'imponibile sono stimati. Il peso esatto è quello della fattura.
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
  if to_regtype('public.stato_ordine') is null then
    create type public.stato_ordine as enum ('bozza', 'inviato', 'spedito', 'fatturato');
  end if;
end
$$;
-- I valori nuovi si possono usare solo dopo il "commit": qui sotto compaiono
-- soltanto dentro le funzioni plpgsql, mai in vincoli, viste o permessi.
alter type public.tipo_richiesta add value if not exists 'sconto';
alter type public.tipo_richiesta add value if not exists 'modifica_ordine';

-- ---------------------------------------------------------------------
-- Tabelle
-- ---------------------------------------------------------------------
alter table public.config
  add column if not exists email_mittente text
  check (email_mittente is null or email_mittente ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');
comment on column public.config.email_mittente is
  'Indirizzo da cui partono gli ordini: deve essere un mittente verificato nel servizio di invio (Brevo).';

create table if not exists public.prodotti (
  id         bigint generated always as identity primary key,
  nome       text not null check (length(trim(nome)) between 1 and 200),
  peso_kg    numeric(8,3) not null check (peso_kg > 0),
  prezzo_kg  numeric(10,2) not null check (prezzo_kg > 0),
  attivo     boolean not null default true
);
comment on table public.prodotti is 'Listino unico: una riga per prodotto e formato. Prezzi al kg, IVA esclusa.';
create unique index if not exists prodotti_unici on public.prodotti (lower(nome), peso_kg);

-- Listino nazionale valido dal 01/12/2025. Solo la prima volta: dopo si cambia dall'app.
insert into public.prodotti (nome, peso_kg, prezzo_kg)
select v.nome, f.peso, case when f.peso = 1.2 then v.piccolo else v.grande end
from (values
  (1, 'Mortadella Classica',                      16.00, 17.00),
  (2, 'Mortadella Mora Mora',                     26.00, 27.00),
  (3, 'Mortadella Sette Chiese Biologica',        20.00, 21.00),
  (4, 'Mortadella Galliani Tradizione Bologna',   14.00, 15.00),
  (5, 'Mortadella Galliani al Pistacchio',        14.50, 15.50),
  (6, 'Mortadella Galliani al Tartufo',           18.00, 19.00),
  (7, 'Mortadella Simona Ricetta Classica',       12.00, 13.00),
  (8, 'Mortadella Simona al Pistacchio',          12.50, 13.50),
  (9, 'Salame Rosa Antica Tradizione',            15.00, 16.00)
) v (n, nome, grande, piccolo)
cross join (values (13.0), (7.0), (1.2)) f (peso)
where not exists (select 1 from public.prodotti)
order by v.n, f.peso desc;

create table if not exists public.ordini (
  id               bigint generated always as identity primary key,
  cliente_id       bigint not null references public.clienti (id) on delete restrict,
  opportunita_id   bigint references public.opportunita (id) on delete set null,
  agente_id        uuid not null references public.profili (id) on delete restrict,
  sede_id          bigint references public.sedi_cliente (id) on delete set null,
  -- Copiati qui: l'ordine resta leggibile anche se il cliente passa a un altro agente.
  ragione_sociale  text not null,
  partita_iva      char(11) not null,
  consegna         text,
  note             text,
  stato            public.stato_ordine not null default 'bozza',
  n_invii          integer not null default 0,
  creato_da        uuid references public.profili (id) on delete set null,
  creato_il        timestamptz not null default now(),
  inviato_il       timestamptz,
  spedito_il       timestamptz
);
comment on table public.ordini is 'Ordini: bozza, inviato, spedito, fatturato. Una bozza con n_invii > 0 è un ordine riaperto.';
create index if not exists ordini_agente_idx on public.ordini (agente_id, stato);
create index if not exists ordini_cliente_idx on public.ordini (cliente_id);
create index if not exists ordini_stato_idx on public.ordini (stato, creato_il desc);
create index if not exists ordini_opportunita_idx on public.ordini (opportunita_id);

create table if not exists public.righe_ordine (
  id                bigint generated always as identity primary key,
  ordine_id         bigint not null references public.ordini (id) on delete cascade,
  prodotto_id       bigint not null references public.prodotti (id) on delete restrict,
  -- Copiati dal listino al momento dell'ordine.
  nome              text not null,
  peso_kg           numeric(8,3) not null check (peso_kg > 0),
  prezzo_kg         numeric(10,2) not null check (prezzo_kg > 0),
  pezzi             integer not null check (pezzi between 1 and 9999),
  sconto            numeric(5,2) not null default 0 check (sconto between 0 and 100),
  -- Fino a che sconto ha approvato l'amministratore, se oltre il tetto.
  sconto_approvato  numeric(5,2) check (sconto_approvato between 0 and 100),
  imponibile        numeric(12,2) not null
                    generated always as (round(pezzi * peso_kg * prezzo_kg * (1 - sconto / 100), 2)) stored
);
comment on table public.righe_ordine is 'Righe degli ordini: pezzi × peso del formato × prezzo al kg × (1 − sconto/100).';
create index if not exists righe_ordine_idx on public.righe_ordine (ordine_id);

create table if not exists public.eventi_ordine (
  id           bigint generated always as identity primary key,
  ordine_id    bigint not null references public.ordini (id) on delete cascade,
  quando       timestamptz not null default now(),
  testo        text not null,
  autore_nome  text
);
comment on table public.eventi_ordine is 'Storico di ogni ordine: creazione, invii, richieste, riaperture, spedizione.';
create index if not exists eventi_ordine_idx on public.eventi_ordine (ordine_id, id);

create table if not exists public.invii_ordine (
  id            bigint generated always as identity primary key,
  ordine_id     bigint not null references public.ordini (id) on delete cascade,
  autore_id     uuid references public.profili (id) on delete set null,
  destinatario  text not null,
  copia         text,
  oggetto       text not null,
  contenuto     jsonb not null,
  -- "incerto": non si sa se l'email sia partita (il servizio non ha risposto).
  esito         text not null default 'in_corso' check (esito in ('in_corso', 'inviato', 'fallito', 'incerto')),
  errore        text,
  messaggio_id  text,
  iniziato_il   timestamptz not null default now(),
  concluso_il   timestamptz
);
comment on table public.invii_ordine is 'Ogni email inviata, o tentata, all''ufficio ordini.';
create index if not exists invii_ordine_idx on public.invii_ordine (ordine_id, id desc);

alter table public.richieste
  add column if not exists ordine_id bigint references public.ordini (id) on delete cascade;
create index if not exists richieste_ordine_idx on public.richieste (ordine_id);

-- ---------------------------------------------------------------------
-- Funzioni interne (non chiamabili dall'app)
-- ---------------------------------------------------------------------
create or replace function public._evento_ordine(p_ordine bigint, p_testo text, p_autore uuid default auth.uid())
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.eventi_ordine (ordine_id, testo, autore_nome)
  values (p_ordine, p_testo, public._nome(p_autore))
$$;

-- L'ordine, bloccato per la modifica, se l'utente può lavorarci.
create or replace function public._ordine_mio(p_id bigint)
returns public.ordini
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  o public.ordini;
begin
  select * into o from public.ordini where id = p_id for update;
  if not found or not (public.is_admin() or o.agente_id = v_utente) then
    raise exception 'Questo ordine non esiste più o non è tuo.' using errcode = '42501';
  end if;
  return o;
end
$$;

-- Come sopra, ma solo se si può ancora cambiare: in bozza e senza un'email in partenza.
create or replace function public._ordine_in_bozza(p_id bigint)
returns public.ordini
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_mio(p_id);
begin
  if o.stato <> 'bozza' then
    raise exception 'L''ordine è già stato inviato e non si modifica: chiedi all''amministratore di riaprirlo.' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.invii_ordine i
    where i.ordine_id = p_id and i.esito = 'in_corso' and i.iniziato_il > now() - interval '2 minutes'
  ) then
    raise exception 'L''invio di questo ordine è in corso: aspetta un paio di minuti.' using errcode = '55006';
  end if;
  return o;
end
$$;

create or replace function public._testo_sede(p_sede bigint)
returns text
language sql stable security definer set search_path = ''
as $$
  select concat_ws(', ', s.nome, s.indirizzo,
           concat_ws(' ', s.cap, s.comune, '(' || s.provincia || ')'))
  from public.sedi_cliente s where s.id = p_sede
$$;

create or replace function public._crea_ordine(p_cliente bigint, p_sede bigint, p_opportunita bigint)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  c public.clienti;
  v_sede bigint;
  v_id bigint;
begin
  select * into c from public.clienti where id = p_cliente;
  select s.id into v_sede from public.sedi_cliente s
  where s.cliente_id = p_cliente and (p_sede is null or s.id = p_sede)
  order by s.principale desc, s.id limit 1;
  if p_sede is not null and v_sede is null then
    raise exception 'La sede scelta non è di questo cliente.' using errcode = '22023';
  end if;
  insert into public.ordini (cliente_id, opportunita_id, agente_id, sede_id, ragione_sociale, partita_iva, consegna, creato_da)
  values (c.id, p_opportunita, c.agente_id, v_sede, c.ragione_sociale, c.partita_iva, public._testo_sede(v_sede), auth.uid())
  returning id into v_id;
  perform public._evento_ordine(v_id, case when p_opportunita is null then 'Ordine creato' else 'Ordine creato dall''opportunità vinta' end);
  return v_id;
end
$$;

create or replace function public._riapri_ordine(p_id bigint, p_testo text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini;
begin
  select * into o from public.ordini where id = p_id for update;
  if o.stato is null or o.stato not in ('inviato', 'spedito') then
    raise exception 'Si riapre solo un ordine inviato e non ancora fatturato.' using errcode = '22023';
  end if;
  update public.ordini set stato = 'bozza', spedito_il = null where id = p_id;
  perform public._evento_ordine(p_id, p_testo);
end
$$;

-- ---------------------------------------------------------------------
-- Listino
-- ---------------------------------------------------------------------
create or replace function public.salva_prodotto(
  p_id bigint, p_nome text, p_peso numeric, p_prezzo numeric, p_attivo boolean default true
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
  v_nome text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
begin
  perform public._richiedi_admin();
  if v_nome = '' then
    raise exception 'Scrivi il nome del prodotto.' using errcode = '22023';
  end if;
  if p_peso is null or p_peso <= 0 or p_peso >= 1000 then
    raise exception 'Scrivi il peso di un pezzo in kg, ad esempio 7.' using errcode = '22023';
  end if;
  if p_prezzo is null or round(p_prezzo, 2) <= 0 or p_prezzo >= 100000 then
    raise exception 'Scrivi il prezzo al kg, ad esempio 16,00.' using errcode = '22023';
  end if;
  if exists (select 1 from public.prodotti p
             where lower(p.nome) = lower(v_nome) and p.peso_kg = round(p_peso, 3) and p.id is distinct from p_id) then
    raise exception '% in questo formato è già nel listino.', v_nome using errcode = '23505';
  end if;
  if p_id is null then
    insert into public.prodotti (nome, peso_kg, prezzo_kg, attivo)
    values (v_nome, p_peso, p_prezzo, coalesce(p_attivo, true)) returning id into v_id;
  else
    update public.prodotti set nome = v_nome, peso_kg = p_peso, prezzo_kg = p_prezzo, attivo = coalesce(p_attivo, true)
    where id = p_id returning id into v_id;
    if v_id is null then
      raise exception 'Questo prodotto non esiste più.' using errcode = '22023';
    end if;
  end if;
  return v_id;
end
$$;

-- ---------------------------------------------------------------------
-- Ordini: operazioni chiamate dall'app
-- ---------------------------------------------------------------------
create or replace function public.nuovo_ordine(p_cliente bigint, p_sede bigint default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
begin
  if not exists (select 1 from public.clienti c
                 where c.id = p_cliente and (public.is_admin() or c.agente_id = v_utente)) then
    raise exception 'Questo cliente non è tuo.' using errcode = '42501';
  end if;
  return public._crea_ordine(p_cliente, p_sede, null);
end
$$;

-- Sede di consegna e note per l'ufficio ordini.
create or replace function public.modifica_ordine(p_id bigint, p_sede bigint, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_in_bozza(p_id);
begin
  if p_sede is distinct from o.sede_id then
    if not exists (select 1 from public.sedi_cliente s where s.id = p_sede and s.cliente_id = o.cliente_id) then
      raise exception 'La sede scelta non è di questo cliente.' using errcode = '22023';
    end if;
    update public.ordini set sede_id = p_sede, consegna = public._testo_sede(p_sede) where id = p_id;
  end if;
  update public.ordini set note = nullif(left(trim(p_note), 2000), '') where id = p_id;
end
$$;

-- Aggiunge una riga (p_riga nullo) o corregge quella indicata.
create or replace function public.salva_riga(
  p_ordine bigint, p_riga bigint, p_prodotto bigint, p_pezzi integer, p_sconto numeric default 0
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_in_bozza(p_ordine);
  p public.prodotti;
  r public.righe_ordine;
  v_sconto numeric(5,2);
  v_approvato numeric(5,2);
  v_id bigint;
begin
  if p_pezzi is null or p_pezzi < 1 or p_pezzi > 9999 then
    raise exception 'La quantità deve essere un numero di pezzi maggiore di zero.' using errcode = '22023';
  end if;
  if coalesce(p_sconto, 0) < 0 or coalesce(p_sconto, 0) > 100 then
    raise exception 'Lo sconto deve essere tra 0 e 100.' using errcode = '22023';
  end if;
  v_sconto := coalesce(p_sconto, 0);

  if p_riga is not null then
    select * into r from public.righe_ordine where id = p_riga and ordine_id = p_ordine;
    if not found then
      raise exception 'Questa riga non c''è più.' using errcode = '22023';
    end if;
  end if;

  -- Lo sconto lo approva l'amministratore: scrivendolo lui stesso, oppure con una
  -- richiesta. L'approvazione cade se cambia il prodotto o calano i pezzi.
  if public.is_admin() then
    v_approvato := v_sconto;
  elsif r.prodotto_id = p_prodotto and p_pezzi >= r.pezzi then
    v_approvato := r.sconto_approvato;
  end if;

  if r.prodotto_id is not distinct from p_prodotto and p_riga is not null then
    -- Stesso prodotto: resta il prezzo già copiato.
    update public.righe_ordine set pezzi = p_pezzi, sconto = v_sconto, sconto_approvato = v_approvato where id = p_riga;
    return p_riga;
  end if;

  select * into p from public.prodotti where id = p_prodotto and attivo;
  if not found then
    raise exception 'Scegli un prodotto del listino.' using errcode = '22023';
  end if;
  if p_riga is null then
    insert into public.righe_ordine (ordine_id, prodotto_id, nome, peso_kg, prezzo_kg, pezzi, sconto, sconto_approvato)
    values (p_ordine, p.id, p.nome, p.peso_kg, p.prezzo_kg, p_pezzi, v_sconto, v_approvato)
    returning id into v_id;
  else
    update public.righe_ordine set
      prodotto_id = p.id, nome = p.nome, peso_kg = p.peso_kg, prezzo_kg = p.prezzo_kg,
      pezzi = p_pezzi, sconto = v_sconto, sconto_approvato = v_approvato
    where id = p_riga returning id into v_id;
  end if;
  return v_id;
end
$$;

create or replace function public.togli_riga(p_ordine bigint, p_riga bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_in_bozza(p_ordine);
begin
  delete from public.righe_ordine where id = p_riga and ordine_id = o.id;
end
$$;

-- Si elimina solo una bozza mai inviata.
create or replace function public.elimina_ordine(p_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_in_bozza(p_id);
begin
  if o.n_invii > 0 or exists (select 1 from public.invii_ordine i where i.ordine_id = p_id and i.esito <> 'fallito') then
    raise exception 'Un ordine già inviato all''ufficio ordini non si elimina.' using errcode = '42501';
  end if;
  delete from public.ordini where id = p_id;
end
$$;

-- L'agente chiede di approvare gli sconti oltre il tetto. Se la richiesta c'è
-- già ed è in attesa, la aggiorna con le righe di adesso.
create or replace function public.richiedi_sconto(p_ordine bigint, p_motivo text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_in_bozza(p_ordine);
  v_dati jsonb;
  v_righe jsonb;
  v_id bigint;
begin
  if nullif(trim(p_motivo), '') is null then
    raise exception 'Scrivi il motivo dello sconto.' using errcode = '22023';
  end if;
  select jsonb_agg(jsonb_build_object('riga', r.id, 'nome', r.nome, 'peso_kg', r.peso_kg, 'pezzi', r.pezzi,
                                      'sconto', r.sconto, 'imponibile', r.imponibile) order by r.id)
  into v_righe
  from public.righe_ordine r cross join public.config c
  where r.ordine_id = p_ordine and r.sconto > c.tetto_sconto and r.sconto > coalesce(r.sconto_approvato, 0);
  if v_righe is null then
    raise exception 'In questo ordine non ci sono sconti da approvare.' using errcode = '22023';
  end if;
  v_dati := jsonb_build_object('cliente', o.ragione_sociale, 'righe', v_righe);

  select q.id into v_id from public.richieste q
  where q.ordine_id = p_ordine and q.tipo = 'sconto' and q.stato = 'in_attesa' for update;
  if v_id is null then
    insert into public.richieste (tipo, richiedente_id, ordine_id, dati, motivo)
    values ('sconto', auth.uid(), p_ordine, v_dati, trim(p_motivo)) returning id into v_id;
  else
    update public.richieste set dati = v_dati, motivo = trim(p_motivo), creata_il = now() where id = v_id;
  end if;
  perform public._evento_ordine(p_ordine, 'Chiesta l''approvazione dello sconto: ' || trim(p_motivo));
  return v_id;
end
$$;

create or replace function public.richiedi_modifica_ordine(p_ordine bigint, p_motivo text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_mio(p_ordine);
  v_id bigint;
begin
  if o.stato not in ('inviato', 'spedito') then
    raise exception 'La modifica si chiede solo per un ordine inviato e non ancora fatturato.' using errcode = '22023';
  end if;
  if nullif(trim(p_motivo), '') is null then
    raise exception 'Scrivi cosa va cambiato e perché.' using errcode = '22023';
  end if;
  if exists (select 1 from public.richieste q
             where q.ordine_id = p_ordine and q.tipo = 'modifica_ordine' and q.stato = 'in_attesa') then
    raise exception 'C''è già una richiesta di modifica in attesa per questo ordine.' using errcode = '23505';
  end if;
  insert into public.richieste (tipo, richiedente_id, ordine_id, dati, motivo)
  values ('modifica_ordine', auth.uid(), p_ordine, jsonb_build_object('cliente', o.ragione_sociale), trim(p_motivo))
  returning id into v_id;
  perform public._evento_ordine(p_ordine, 'Chiesta una modifica: ' || trim(p_motivo));
  return v_id;
end
$$;

create or replace function public.riapri_ordine(p_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public._richiedi_admin();
  perform public._riapri_ordine(p_id, 'Ordine riaperto dall''amministratore');
  update public.richieste set stato = 'approvata', decisa_da = auth.uid(), decisa_il = now()
  where ordine_id = p_id and tipo = 'modifica_ordine' and stato = 'in_attesa';
end
$$;

create or replace function public.segna_spedito(p_id bigint, p_spedito boolean default true)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public._richiedi_admin();
  update public.ordini set
    stato = (case when p_spedito then 'spedito' else 'inviato' end)::public.stato_ordine,
    spedito_il = case when p_spedito then now() end
  where id = p_id and stato = (case when p_spedito then 'inviato' else 'spedito' end)::public.stato_ordine;
  if not found then
    raise exception 'Lo stato dell''ordine è cambiato nel frattempo: ricarica la pagina.' using errcode = '22023';
  end if;
  perform public._evento_ordine(p_id, case when p_spedito then 'Spedito' else 'Spedizione annullata' end);
end
$$;

-- ---------------------------------------------------------------------
-- Invio per email (chiamate dalla funzione server invia-ordine)
-- ---------------------------------------------------------------------

-- Primo passo, con i permessi di chi preme "Invia ordine": controlla tutto,
-- registra il tentativo e restituisce ciò che va scritto nell'email.
create or replace function public.prepara_invio(p_ordine bigint)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_in_bozza(p_ordine);
  c public.config;
  a public.profili;
  v_righe jsonb;
  v_da_approvare int;
  v_totale numeric;
  v_kg numeric;
  v_oggetto text;
  v_contenuto jsonb;
  v_copia text;
  v_id bigint;
begin
  select * into c from public.config;
  if c.email_ufficio_ordini is null or c.email_mittente is null then
    raise exception 'Prima di inviare, l''amministratore deve scrivere in Impostazioni l''email dell''ufficio ordini e quella del mittente.' using errcode = '22023';
  end if;

  if public.is_admin() then
    -- Se invia l'amministratore, gli sconti sono approvati.
    update public.righe_ordine set sconto_approvato = sconto
    where ordine_id = p_ordine and sconto > c.tetto_sconto and sconto > coalesce(sconto_approvato, 0);
  end if;

  select jsonb_agg(jsonb_build_object('nome', r.nome, 'peso_kg', r.peso_kg, 'pezzi', r.pezzi, 'prezzo_kg', r.prezzo_kg,
                                      'sconto', r.sconto, 'imponibile', r.imponibile) order by r.id),
         count(*) filter (where r.sconto > c.tetto_sconto and r.sconto > coalesce(r.sconto_approvato, 0)),
         sum(r.imponibile), sum(r.pezzi * r.peso_kg)
  into v_righe, v_da_approvare, v_totale, v_kg
  from public.righe_ordine r where r.ordine_id = p_ordine;
  if v_righe is null then
    raise exception 'L''ordine è vuoto: aggiungi almeno una riga.' using errcode = '22023';
  end if;
  if v_da_approvare > 0 then
    raise exception 'C''è uno sconto oltre il %: serve l''approvazione dell''amministratore.',
      replace(trim_scale(c.tetto_sconto)::text, '.', ',') || '%' using errcode = '42501';
  end if;

  -- Un tentativo rimasto a metà (oltre 2 minuti): non si sa se l'email sia partita.
  update public.invii_ordine set esito = 'incerto', concluso_il = now()
  where ordine_id = p_ordine and esito = 'in_corso';

  select * into a from public.profili where id = o.agente_id;
  v_copia := case when a.attivo and lower(a.email) <> lower(c.email_ufficio_ordini) then a.email end;
  v_oggetto := case when o.n_invii > 0 then 'Ordine modificato' else 'Nuovo ordine' end
               || ' - ' || o.ragione_sociale || ' - ' || a.nome;
  v_contenuto := jsonb_build_object(
    'numero', o.id, 'modificato', o.n_invii > 0, 'cliente', o.ragione_sociale, 'partita_iva', o.partita_iva,
    'consegna', o.consegna, 'agente', a.nome, 'note', o.note,
    'data', to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY'),
    'righe', v_righe, 'kg', v_kg, 'totale', v_totale);

  insert into public.invii_ordine (ordine_id, autore_id, destinatario, copia, oggetto, contenuto)
  values (p_ordine, auth.uid(), c.email_ufficio_ordini, v_copia, v_oggetto, v_contenuto)
  returning id into v_id;

  return jsonb_build_object('invio', v_id, 'mittente', c.email_mittente, 'destinatario', c.email_ufficio_ordini,
    'copia', v_copia, 'oggetto', v_oggetto, 'contenuto', v_contenuto);
end
$$;

-- Secondo passo, riservato alla funzione server (chiave di servizio): com'è andata.
create or replace function public.concludi_invio(
  p_invio bigint, p_esito text, p_messaggio_id text default null, p_errore text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  i public.invii_ordine;
begin
  if p_esito is null or p_esito not in ('inviato', 'fallito', 'incerto') then
    raise exception 'Esito non valido.' using errcode = '22023';
  end if;
  -- Prima l'ordine e poi l'invio, come fa prepara_invio.
  perform 1 from public.ordini where id = (select x.ordine_id from public.invii_ordine x where x.id = p_invio) for update;
  select * into i from public.invii_ordine where id = p_invio for update;
  if not found then
    raise exception 'Invio inesistente.' using errcode = '22023';
  end if;
  if i.esito <> 'in_corso' then
    return;
  end if;
  update public.invii_ordine set esito = p_esito, messaggio_id = p_messaggio_id, errore = left(p_errore, 1000), concluso_il = now()
  where id = p_invio;

  if p_esito = 'inviato' then
    update public.ordini set stato = 'inviato', inviato_il = now(), n_invii = n_invii + 1 where id = i.ordine_id;
    update public.richieste set stato = 'rifiutata', decisa_il = now(),
      nota_decisione = 'Non più necessaria: l''ordine è stato inviato senza quello sconto.'
    where ordine_id = i.ordine_id and tipo = 'sconto' and stato = 'in_attesa';
    perform public._evento_ordine(i.ordine_id,
      case when (i.contenuto ->> 'modificato')::boolean then 'Ordine modificato inviato a ' else 'Ordine inviato a ' end
      || i.destinatario || coalesce(', in copia ' || i.copia, ''), i.autore_id);
  elsif p_esito = 'fallito' then
    perform public._evento_ordine(i.ordine_id, 'Invio non riuscito', i.autore_id);
  else
    perform public._evento_ordine(i.ordine_id, 'Invio incerto: il servizio email non ha risposto', i.autore_id);
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- Richieste: aggiunge sconti e modifiche degli ordini
-- ---------------------------------------------------------------------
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
  -- Prima l'ordine e poi la richiesta, come le altre operazioni sugli ordini.
  perform 1 from public.ordini where id = (select x.ordine_id from public.richieste x where x.id = p_id) for update;
  select * into q from public.richieste where id = p_id for update;
  if not found or q.stato <> 'in_attesa' then
    raise exception 'Questa richiesta è già stata decisa.' using errcode = '23505';
  end if;

  if p_approva and q.tipo = 'sconto' then
    -- Vale per le righe com'erano nella richiesta: non se nel frattempo calano i pezzi.
    update public.righe_ordine w set sconto_approvato = (x ->> 'sconto')::numeric
    from jsonb_array_elements(q.dati -> 'righe') x
    where w.ordine_id = q.ordine_id and w.id = (x ->> 'riga')::bigint
      and w.nome = x ->> 'nome' and w.peso_kg = (x ->> 'peso_kg')::numeric and w.pezzi >= (x ->> 'pezzi')::int;
    perform public._evento_ordine(q.ordine_id, 'Sconto approvato');
  elsif p_approva and q.tipo = 'modifica_ordine' then
    perform public._riapri_ordine(q.ordine_id, 'Modifica approvata: ordine riaperto');
  elsif p_approva then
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

  if not p_approva and q.ordine_id is not null then
    perform public._evento_ordine(q.ordine_id,
      case when q.tipo = 'sconto' then 'Sconto non approvato' else 'Modifica non approvata' end
      || coalesce(': ' || nullif(trim(p_nota), ''), ''));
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

-- Un ordine inviato non si modifica, nemmeno dall'editor SQL.
create or replace function public.tg_righe_ordine_bloccate()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.ordini o
    where o.id = (case when tg_op = 'DELETE' then old.ordine_id else new.ordine_id end) and o.stato <> 'bozza'
  ) then
    raise exception 'L''ordine è già stato inviato e non si modifica.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
create or replace trigger righe_ordine_bloccate
  before insert or update or delete on public.righe_ordine
  for each row execute function public.tg_righe_ordine_bloccate();

-- Opportunità vinta: nasce la bozza dell'ordine per la sede appena acquisita.
create or replace function public.tg_opportunita_vinta_ordine()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public._crea_ordine(new.cliente_id, (
    select s.id from public.sedi_cliente s
    where s.cliente_id = new.cliente_id and s.cap = new.cap
      and public._nome_semplice(s.indirizzo) = public._nome_semplice(new.indirizzo)
    order by s.id desc limit 1
  ), new.id);
  return null;
end
$$;
create or replace trigger opportunita_vinta_ordine
  after update of stato on public.opportunita
  for each row when (new.stato = 'vinta' and old.stato <> 'vinta' and new.cliente_id is not null)
  execute function public.tg_opportunita_vinta_ordine();

-- Il cliente cambia agente: passano le bozze mai inviate, non gli ordini già emessi.
create or replace function public.tg_clienti_cambia_agente_ordini()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.ordini set agente_id = new.agente_id
  where cliente_id = new.id and stato = 'bozza' and n_invii = 0;
  return null;
end
$$;
create or replace trigger clienti_cambia_agente_ordini
  after update of agente_id on public.clienti
  for each row when (new.agente_id <> old.agente_id)
  execute function public.tg_clienti_cambia_agente_ordini();

create or replace trigger audit_prodotti     after insert or update or delete on public.prodotti     for each row execute function public.tg_audit();
create or replace trigger audit_ordini       after insert or update or delete on public.ordini       for each row execute function public.tg_audit();
create or replace trigger audit_righe_ordine after insert or update or delete on public.righe_ordine for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Row Level Security: sola lettura, si scrive con le funzioni qui sopra.
-- ---------------------------------------------------------------------
alter table public.prodotti      enable row level security;
alter table public.ordini        enable row level security;
alter table public.righe_ordine  enable row level security;
alter table public.eventi_ordine enable row level security;
alter table public.invii_ordine  enable row level security;

drop policy if exists prodotti_lettura on public.prodotti;
create policy prodotti_lettura on public.prodotti for select to authenticated
  using ((select public.uid_attivo()) is not null);

drop policy if exists ordini_lettura on public.ordini;
create policy ordini_lettura on public.ordini for select to authenticated
  using ((select public.is_admin()) or agente_id = (select public.uid_attivo()));

drop policy if exists righe_ordine_lettura on public.righe_ordine;
create policy righe_ordine_lettura on public.righe_ordine for select to authenticated
  using (exists (select 1 from public.ordini o where o.id = ordine_id));

drop policy if exists eventi_ordine_lettura on public.eventi_ordine;
create policy eventi_ordine_lettura on public.eventi_ordine for select to authenticated
  using (exists (select 1 from public.ordini o where o.id = ordine_id));

-- Il dettaglio tecnico degli invii lo vede solo l'amministratore.
drop policy if exists invii_ordine_lettura on public.invii_ordine;
create policy invii_ordine_lettura on public.invii_ordine for select to authenticated
  using ((select public.is_admin()));

-- Elenco per l'app: con agente, totali e sconti da approvare. Vale la RLS di chi legge.
create or replace view public.ordini_elenco
with (security_invoker = true)
as
select
  o.*,
  p.nome as agente_nome,
  coalesce(r.n, 0)::int as n_righe,
  coalesce(r.kg, 0) as kg,
  coalesce(r.totale, 0) as totale,
  coalesce(r.da_approvare, 0)::int as sconti_da_approvare
from public.ordini o
left join public.profili p on p.id = o.agente_id
left join lateral (
  select count(*) as n, sum(x.pezzi * x.peso_kg) as kg, sum(x.imponibile) as totale,
         count(*) filter (where x.sconto > c.tetto_sconto and x.sconto > coalesce(x.sconto_approvato, 0)) as da_approvare
  from public.righe_ordine x cross join public.config c
  where x.ordine_id = o.id
) r on true;

-- ---------------------------------------------------------------------
-- Privilegi
-- ---------------------------------------------------------------------
revoke all on public.prodotti, public.ordini, public.righe_ordine, public.eventi_ordine, public.invii_ordine,
              public.ordini_elenco from anon, authenticated;
grant select on public.prodotti, public.ordini, public.righe_ordine, public.eventi_ordine, public.invii_ordine,
                public.ordini_elenco to authenticated;

revoke execute on function
  public._evento_ordine(bigint, text, uuid), public._ordine_mio(bigint), public._ordine_in_bozza(bigint),
  public._testo_sede(bigint), public._crea_ordine(bigint, bigint, bigint), public._riapri_ordine(bigint, text),
  public.tg_righe_ordine_bloccate(), public.tg_opportunita_vinta_ordine(), public.tg_clienti_cambia_agente_ordini(),
  public.concludi_invio(bigint, text, text, text)
from public, anon, authenticated;
-- Solo la funzione server può dire che un'email è partita.
grant execute on function public.concludi_invio(bigint, text, text, text) to service_role;

do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'public.salva_prodotto(bigint, text, numeric, numeric, boolean)',
    'public.nuovo_ordine(bigint, bigint)',
    'public.modifica_ordine(bigint, bigint, text)',
    'public.salva_riga(bigint, bigint, bigint, integer, numeric)',
    'public.togli_riga(bigint, bigint)',
    'public.elimina_ordine(bigint)',
    'public.richiedi_sconto(bigint, text)',
    'public.richiedi_modifica_ordine(bigint, text)',
    'public.riapri_ordine(bigint)',
    'public.segna_spedito(bigint, boolean)',
    'public.prepara_invio(bigint)',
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
