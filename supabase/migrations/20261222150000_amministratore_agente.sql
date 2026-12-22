-- =====================================================================
-- CRM rete commerciale Artigianquality
-- Un amministratore può essere anche agente, con lo stesso account:
-- può avere zone, aliquote e sub-agenti (o un capo agente).
--
-- Si applica sopra 20261221120000_fase1_base.sql senza toccare i dati
-- esistenti: nessuno diventa agente finché non lo si attiva dall'app.
-- Si può eseguire anche più di una volta senza danni.
-- =====================================================================
begin;

alter table public.profili
  add column if not exists anche_agente boolean not null default false;
comment on column public.profili.anche_agente is
  'Solo per gli amministratori: se vero, l''amministratore è anche agente (zone, aliquote, sub-agenti). Per gli agenti resta falso.';

-- Regole sui profili: dove prima contava il ruolo "agente", ora conta se la
-- persona vende (ruolo agente, oppure amministratore che è anche agente).
create or replace function public.tg_profili_valida()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_capo public.profili;
begin
  new.email := lower(trim(new.email));
  new.nome := trim(new.nome);
  if new.ruolo = 'agente' then
    new.anche_agente := false;
  end if;

  -- Chi smette di vendere non deve lasciare zone o legami in sospeso.
  if new.ruolo <> 'agente' and not new.anche_agente then
    if exists (select 1 from public.profili s where s.capo_agente_id = new.id) then
      raise exception '% ha dei sub-agenti: prima assegnali a un altro capo agente o rendili agenti diretti.', new.nome using errcode = '23514';
    end if;
    if exists (select 1 from public.zone_cap z where z.agente_id = new.id) then
      raise exception '% ha dei CAP assegnati: prima toglili dalla scheda Zone.', new.nome using errcode = '23514';
    end if;
    if new.capo_agente_id is not null then
      raise exception 'Solo un agente può essere sub-agente: prima imposta % come agente diretto.', new.nome using errcode = '23514';
    end if;
  end if;

  if new.capo_agente_id is not null then
    select * into v_capo from public.profili where id = new.capo_agente_id;
    if not found then
      raise exception 'Il capo agente indicato non esiste.' using errcode = '23503';
    end if;
    if v_capo.ruolo <> 'agente' and not v_capo.anche_agente then
      raise exception 'Il capo agente deve essere un agente.' using errcode = '23514';
    end if;
    if v_capo.capo_agente_id is not null then
      raise exception '% è a sua volta sub-agente: è previsto un solo livello.', v_capo.nome using errcode = '23514';
    end if;
    if exists (select 1 from public.profili s where s.capo_agente_id = new.id) then
      raise exception '% ha già dei sub-agenti e non può diventare sub-agente.', new.nome using errcode = '23514';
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

-- Aliquote iniziali (10% e 2%) a chi comincia a vendere, anche dopo la
-- creazione dell'account. Chi ha già delle aliquote conserva le sue.
create or replace function public.tg_profili_aliquota_iniziale()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (new.ruolo = 'agente' or new.anche_agente)
     and not exists (select 1 from public.aliquote a where a.agente_id = new.id) then
    insert into public.aliquote (agente_id) values (new.id)
    on conflict (agente_id, valida_dal) do nothing;
  end if;
  return null;
end
$$;

create or replace trigger profili_aliquota_iniziale
  after insert or update of ruolo, anche_agente on public.profili
  for each row execute function public.tg_profili_aliquota_iniziale();

-- Zone: i CAP si assegnano a chi vende.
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
  if not found or (v_ag.ruolo <> 'agente' and not v_ag.anche_agente) then
    raise exception 'I CAP si assegnano solo agli agenti.' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' and not v_ag.attivo then
    raise exception '% non è attivo: non può ricevere CAP.', v_ag.nome using errcode = '23514';
  end if;
  return new;
end
$$;

commit;

-- Fa vedere subito la nuova colonna all'app.
notify pgrst, 'reload schema';
