-- =====================================================================
-- CRM rete commerciale Artigianquality - Agenda e clienti da risentire
--
-- Promemoria: ogni opportunità assegnata e ogni cliente può avere un prossimo
-- passo, uno solo, con una data e cosa fare. Lo fissa chi segue l'opportunità
-- o il cliente (o l'amministratore). Si chiude da solo quando:
--   * si registra un'azione, o parte un ordine, dal suo giorno in poi;
--   * l'opportunità è vinta, persa o torna libera.
-- Se cambia l'agente, il promemoria passa al nuovo. Quelli tolti restano in audit_log.
--
-- Clienti da risentire: chi ha almeno due acquisti in giorni diversi ha un
-- tempo medio di riacquisto. È in ritardo quando dall'ultimo ordine è passato
-- quel tempo più un margine: un quinto, e almeno 7 giorni.
--
-- Non cambia i dati esistenti e si può eseguire più di una volta.
-- =====================================================================
begin;

create table if not exists public.promemoria (
  id              bigint generated always as identity primary key,
  opportunita_id  bigint unique references public.opportunita (id) on delete cascade,
  cliente_id      bigint unique references public.clienti (id) on delete cascade,
  quando          date not null,
  testo           text not null check (length(testo) between 1 and 500),
  creato_da       uuid references public.profili (id) on delete set null,
  creato_il       timestamptz not null default now(),
  constraint promemoria_uno_solo check (num_nonnulls(opportunita_id, cliente_id) = 1)
);
comment on table public.promemoria is 'Il prossimo passo di un''opportunità o di un cliente: al massimo uno ciascuno.';
create index if not exists promemoria_quando_idx on public.promemoria (quando);

alter table public.promemoria enable row level security;
-- Lo vede chi vede l'opportunità o il cliente.
drop policy if exists promemoria_lettura on public.promemoria;
create policy promemoria_lettura on public.promemoria for select to authenticated
  using (
    exists (select 1 from public.opportunita o where o.id = opportunita_id)
    or exists (select 1 from public.clienti c where c.id = cliente_id)
  );
create or replace trigger audit_promemoria after insert or update or delete on public.promemoria
  for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Funzioni interne
-- ---------------------------------------------------------------------
create or replace function public._oggi()
returns date
language sql stable set search_path = ''
as $$
  select (now() at time zone 'Europe/Rome')::date
$$;

create or replace function public._scrivi_promemoria(p_opportunita bigint, p_cliente bigint, p_quando date, p_testo text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_testo text := coalesce(nullif(left(trim(p_testo), 500), ''), 'Risentire');
begin
  if p_quando is null then
    raise exception 'Scegli la data del prossimo passo.' using errcode = '22023';
  end if;
  if p_quando < public._oggi() then
    raise exception 'La data del prossimo passo è già passata.' using errcode = '22023';
  end if;
  if p_quando > public._oggi() + 730 then
    raise exception 'La data del prossimo passo è troppo lontana: al massimo due anni.' using errcode = '22023';
  end if;
  if p_opportunita is not null then
    insert into public.promemoria (opportunita_id, quando, testo, creato_da)
    values (p_opportunita, p_quando, v_testo, auth.uid())
    on conflict (opportunita_id) do update
      set quando = excluded.quando, testo = excluded.testo, creato_da = excluded.creato_da, creato_il = now();
  else
    insert into public.promemoria (cliente_id, quando, testo, creato_da)
    values (p_cliente, p_quando, v_testo, auth.uid())
    on conflict (cliente_id) do update
      set quando = excluded.quando, testo = excluded.testo, creato_da = excluded.creato_da, creato_il = now();
  end if;
end
$$;

-- Il cliente, se l'utente può lavorarci: l'amministratore sempre, l'agente solo se è suo.
create or replace function public._richiedi_cliente_mio(p_cliente bigint)
returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
begin
  if not exists (
    select 1 from public.clienti c where c.id = p_cliente and (public.is_admin() or c.agente_id = v_utente)
  ) then
    raise exception 'Questo cliente non è tuo.' using errcode = '42501';
  end if;
end
$$;

revoke execute on function public._scrivi_promemoria(bigint, bigint, date, text), public._richiedi_cliente_mio(bigint)
from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Operazioni chiamate dall'app
-- ---------------------------------------------------------------------
create or replace function public.promemoria_opportunita(p_id bigint, p_quando date, p_testo text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.opportunita := public._opportunita_mia(p_id);
begin
  if o.stato <> 'assegnata' then
    raise exception 'Il prossimo passo si fissa solo su un''opportunità assegnata e ancora aperta.' using errcode = '22023';
  end if;
  perform public._scrivi_promemoria(p_id, null, p_quando, p_testo);
end
$$;

create or replace function public.promemoria_cliente(p_cliente bigint, p_quando date, p_testo text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public._richiedi_cliente_mio(p_cliente);
  perform public._scrivi_promemoria(null, p_cliente, p_quando, p_testo);
end
$$;

create or replace function public.togli_promemoria(p_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v public.promemoria;
begin
  select * into v from public.promemoria where id = p_id;
  if not found then
    return; -- già tolto, ad esempio da un'altra scheda aperta
  end if;
  if v.opportunita_id is not null then
    perform public._opportunita_mia(v.opportunita_id);
  else
    perform public._richiedi_cliente_mio(v.cliente_id);
  end if;
  delete from public.promemoria where id = p_id;
end
$$;

-- Come prima, e in più: chiude il promemoria arrivato al suo giorno e, se
-- indicato, fissa il prossimo passo nella stessa operazione.
drop function if exists public.registra_azione(bigint, text, text, timestamptz);
create or replace function public.registra_azione(
  p_id bigint, p_tipo text, p_note text, p_quando timestamptz default now(),
  p_passo_il date default null, p_passo text default null
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  o public.opportunita := public._opportunita_mia(p_id);
  v_id bigint;
begin
  if o.stato = 'persa' then
    raise exception 'Questa opportunità è persa: riaprila per registrare nuove azioni.' using errcode = '22023';
  end if;
  v_id := public._scrivi_azione(p_id,
    jsonb_build_object('tipo', p_tipo, 'note', p_note, 'quando', coalesce(p_quando, now())), auth.uid());
  delete from public.promemoria
  where opportunita_id = p_id and quando <= (coalesce(p_quando, now()) at time zone 'Europe/Rome')::date;
  if p_passo_il is not null then
    perform public.promemoria_opportunita(p_id, p_passo_il, p_passo);
  end if;
  return v_id;
end
$$;

-- ---------------------------------------------------------------------
-- Chiusura automatica
-- ---------------------------------------------------------------------
create or replace function public.tg_opportunita_chiude_promemoria()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.promemoria where opportunita_id = new.id;
  return null;
end
$$;
create or replace trigger opportunita_chiude_promemoria
  after update of stato on public.opportunita
  for each row when (new.stato <> 'assegnata') execute function public.tg_opportunita_chiude_promemoria();

create or replace function public.tg_ordini_chiude_promemoria()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.promemoria where cliente_id = new.cliente_id and quando <= public._oggi();
  return null;
end
$$;
create or replace trigger ordini_chiude_promemoria
  after update of stato on public.ordini
  for each row when (old.stato = 'bozza' and new.stato = 'inviato') execute function public.tg_ordini_chiude_promemoria();

revoke execute on function public.tg_opportunita_chiude_promemoria(), public.tg_ordini_chiude_promemoria()
from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Elenchi per l'app. Vale la Row Level Security di chi legge.
-- ---------------------------------------------------------------------

-- Il telefono del cliente è quello scritto sulle sue opportunità, che possono
-- essere di un agente precedente. Vuoto per i clienti altrui.
create or replace function public._contatto_cliente(p_cliente bigint)
returns table (telefono text, referente text)
language sql stable security definer rows 1 set search_path = ''
as $$
  select o.telefono, o.referente
  from public.opportunita o
  where o.cliente_id = p_cliente and o.telefono is not null
    and ((select public.is_admin()) or exists (
      select 1 from public.clienti c where c.id = p_cliente and c.agente_id = (select public.uid_attivo())
    ))
  order by (o.stato = 'vinta') desc, o.id desc
  limit 1
$$;

-- Restituisce sempre una riga: senza dirlo, il database ne prevede mille per
-- cliente e spreca più di mezzo secondo a preparare l'elenco.
alter function public._dati_ordini_cliente(bigint) rows 1;

drop view if exists public.promemoria_elenco;
create view public.promemoria_elenco
with (security_invoker = true)
as
select
  m.id, m.opportunita_id, m.cliente_id, m.quando, m.testo,
  coalesce(o.nome, c.ragione_sociale) as nome,
  coalesce(o.agente_id, c.agente_id) as agente_id,
  p.nome as agente_nome,
  coalesce(o.telefono, k.telefono) as telefono,
  coalesce(o.referente, k.referente) as referente,
  o.cap, o.comune, o.provincia
from public.promemoria m
left join public.opportunita o on o.id = m.opportunita_id
left join public.clienti c on c.id = m.cliente_id
left join public.profili p on p.id = coalesce(o.agente_id, c.agente_id)
left join lateral public._contatto_cliente(m.cliente_id) k on true;

-- In più: il prossimo passo e da quando non succede nulla (azioni e passaggi).
drop view if exists public.opportunita_elenco;
create view public.opportunita_elenco
with (security_invoker = true)
as
select
  o.*,
  exists (select 1 from public.zone_cap z where z.cap = public.cap_zona(o.cap)) as zona_coperta,
  p.nome as agente_nome,
  coalesce(a.n, 0)::int as n_azioni,
  a.ultima as ultima_azione,
  (coalesce(a.movimento, o.creata_il) at time zone 'Europe/Rome')::date as ferma_dal,
  m.id as promemoria_id, m.quando as passo_il, m.testo as passo
from public.opportunita o
left join public.profili p on p.id = o.agente_id
left join public.promemoria m on m.opportunita_id = o.id
left join lateral (
  select count(*) filter (where x.tipo <> 'evento') as n,
         max(x.quando) filter (where x.tipo <> 'evento') as ultima,
         max(x.quando) as movimento
  from public.azioni x where x.opportunita_id = o.id
) a on true;

-- In più: contatto, promemoria e ritardo. "da_risentire" è chi è in ritardo e non ha già un promemoria.
drop view if exists public.clienti_elenco;
create view public.clienti_elenco
with (security_invoker = true)
as
select
  c.*, p.nome as agente_nome, d.n_ordini, d.ultimo_ordine, d.ordine_medio, d.giorni_riacquisto,
  k.telefono, k.referente,
  m.id as promemoria_id, m.quando as passo_il, m.testo as passo,
  d.ultimo_ordine + ceil(d.giorni_riacquisto)::int as atteso_il,
  coalesce(
    public._oggi() > d.ultimo_ordine + ceil(d.giorni_riacquisto + greatest(7, d.giorni_riacquisto / 5))::int, false
  ) and m.id is null as da_risentire
from public.clienti c
left join public.profili p on p.id = c.agente_id
left join public.promemoria m on m.cliente_id = c.id
left join lateral public._dati_ordini_cliente(c.id) d on true
left join lateral public._contatto_cliente(c.id) k on true;
comment on view public.clienti_elenco is
  'Clienti con ultimo ordine, ordine medio (stimato, senza IVA), giorni medi di riacquisto (dal secondo ordine) e ritardo.';

-- ---------------------------------------------------------------------
-- Privilegi
-- ---------------------------------------------------------------------
revoke all on public.promemoria, public.promemoria_elenco, public.opportunita_elenco, public.clienti_elenco
  from anon, authenticated;
grant select on public.promemoria, public.promemoria_elenco, public.opportunita_elenco, public.clienti_elenco
  to authenticated;

revoke execute on function public._oggi(), public._contatto_cliente(bigint),
  public.promemoria_opportunita(bigint, date, text), public.promemoria_cliente(bigint, date, text),
  public.togli_promemoria(bigint), public.registra_azione(bigint, text, text, timestamptz, date, text)
from public, anon;
grant execute on function public._oggi(), public._contatto_cliente(bigint),
  public.promemoria_opportunita(bigint, date, text), public.promemoria_cliente(bigint, date, text),
  public.togli_promemoria(bigint), public.registra_azione(bigint, text, text, timestamptz, date, text)
to authenticated;

commit;

-- Fa vedere subito le novità all'app.
notify pgrst, 'reload schema';
