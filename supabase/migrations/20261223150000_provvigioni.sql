-- =====================================================================
-- CRM rete commerciale Artigianquality - Provvigioni
--
--   * La provvigione matura alla fattura, sul valore senza IVA scritto
--     quando l'ordine è segnato spedito, nel mese della data della fattura.
--   * All'agente dell'ordine va la sua aliquota diretta. Al suo capo agente
--     va in più l'aliquota sui sub-agenti: è un extra a carico dell'azienda
--     e non si toglie al sub-agente.
--   * Aliquote e capo agente sono quelli in vigore alla data della fattura:
--     cambiarli oggi non cambia le provvigioni passate.
--   * Le provvigioni si calcolano, non si salvano: se una fattura si corregge
--     o si annulla cambiano da sole. Quando succede a un mese già finito,
--     il cambiamento resta scritto e si vede in quel mese.
--   * L'amministratore vede tutto, un agente solo le proprie. Il capo agente
--     vede quanto hanno fatturato i sub-agenti, non i loro clienti.
--     La logistica non vede nulla.
--
-- Si applica sopra le migrazioni precedenti senza toccare i dati esistenti
-- e si può eseguire anche più di una volta senza danni.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- Storico dei capi agente
-- ---------------------------------------------------------------------
create table if not exists public.capi_storico (
  agente_id  uuid not null references public.profili (id) on delete cascade,
  -- Nullo: da quel giorno è un agente diretto.
  capo_id    uuid references public.profili (id) on delete restrict,
  dal        date not null,
  primary key (agente_id, dal)
);
comment on table public.capi_storico is 'Il capo agente di ogni agente, dal giorno indicato. Scritta solo dal trigger di profili.';

create or replace function public.tg_profili_capo_storico()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.capi_storico (agente_id, capo_id, dal)
  values (new.id, new.capo_agente_id, (now() at time zone 'Europe/Rome')::date)
  on conflict (agente_id, dal) do update set capo_id = excluded.capo_id;
  return null;
end
$$;
create or replace trigger profili_capo_storico_nuovo
  after insert on public.profili
  for each row execute function public.tg_profili_capo_storico();
create or replace trigger profili_capo_storico_cambio
  after update of capo_agente_id on public.profili
  for each row when (new.capo_agente_id is distinct from old.capo_agente_id)
  execute function public.tg_profili_capo_storico();

-- Si parte dai legami di oggi.
insert into public.capi_storico (agente_id, capo_id, dal)
select p.id, p.capo_agente_id, (p.creato_il at time zone 'Europe/Rome')::date
from public.profili p
where not exists (select 1 from public.capi_storico c where c.agente_id = p.id);

-- ---------------------------------------------------------------------
-- Fatture cambiate quando il mese era già finito
-- ---------------------------------------------------------------------
create table if not exists public.fatture_variazioni (
  id                bigint generated always as identity primary key,
  ordine_id         bigint not null references public.ordini (id) on delete cascade,
  quando            timestamptz not null default now(),
  -- Prima vuoto: fattura registrata in ritardo. Dopo vuoto: spedizione annullata.
  prima_data        date,
  prima_imponibile  numeric(12,2),
  dopo_data         date,
  dopo_imponibile   numeric(12,2)
);
comment on table public.fatture_variazioni is 'Fatture registrate, corrette o annullate dopo la fine del loro mese: spiegano perché una provvigione passata è cambiata.';
create index if not exists fatture_variazioni_prima_idx on public.fatture_variazioni (prima_data);
create index if not exists fatture_variazioni_dopo_idx on public.fatture_variazioni (dopo_data);

create or replace function public.tg_ordini_variazioni()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- "least" salta i valori vuoti.
  if least(old.fattura_data, new.fattura_data) < date_trunc('month', now() at time zone 'Europe/Rome')::date then
    insert into public.fatture_variazioni (ordine_id, prima_data, prima_imponibile, dopo_data, dopo_imponibile)
    values (new.id, old.fattura_data, old.fattura_imponibile, new.fattura_data, new.fattura_imponibile);
  end if;
  return null;
end
$$;
create or replace trigger ordini_variazioni
  after update of fattura_data, fattura_imponibile on public.ordini
  for each row when ((old.fattura_data, old.fattura_imponibile) is distinct from (new.fattura_data, new.fattura_imponibile))
  execute function public.tg_ordini_variazioni();

-- ---------------------------------------------------------------------
-- Calcolo (funzioni interne, non chiamabili dall'app)
-- ---------------------------------------------------------------------
-- Il capo agente alla data indicata; prima del primo legame conosciuto vale quello.
create or replace function public._capo_alla_data(p_agente uuid, p_data date)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select c.capo_id from public.capi_storico c
  where c.agente_id = p_agente
  order by c.dal <= p_data desc, abs(c.dal - p_data)
  limit 1
$$;

-- Le aliquote alla data indicata; prima della prima aliquota vale la prima.
create or replace function public._aliquota_alla_data(p_agente uuid, p_data date)
returns public.aliquote
language sql stable security definer set search_path = ''
as $$
  select a from public.aliquote a
  where a.agente_id = p_agente
  order by a.valida_dal <= p_data desc, abs(a.valida_dal - p_data)
  limit 1
$$;

-- Una riga per ogni provvigione delle fatture del mese: quella diretta
-- dell'agente e, se aveva un capo agente, quella del capo. Ogni riga è
-- arrotondata al centesimo, così il totale è la somma di ciò che si vede.
create or replace function public._provvigioni_righe(p_mese date)
returns table (
  agente_id uuid, diretta boolean, ordine_id bigint, venditore_id uuid,
  data date, imponibile numeric, aliquota numeric, provvigione numeric
)
language sql stable security definer set search_path = ''
as $$
  with fatture as (
    select o.id, o.agente_id as venditore, o.fattura_data, o.fattura_imponibile,
           public._capo_alla_data(o.agente_id, o.fattura_data) as capo
    from public.ordini o
    where o.fattura_imponibile is not null
      and o.fattura_data >= date_trunc('month', p_mese::timestamp)::date
      and o.fattura_data < (date_trunc('month', p_mese::timestamp) + interval '1 month')::date
  ), quote as (
    select f.venditore as agente, true as diretta, f.*,
           (public._aliquota_alla_data(f.venditore, f.fattura_data)).provvigione_diretta as perc
    from fatture f
    union all
    select f.capo, false, f.*,
           (public._aliquota_alla_data(f.capo, f.fattura_data)).provvigione_sub
    from fatture f where f.capo is not null
  )
  select q.agente, q.diretta, q.id, q.venditore, q.fattura_data, q.fattura_imponibile,
         q.perc, round(q.fattura_imponibile * q.perc / 100, 2)
  from quote q
$$;

-- L'agente di cui chi è collegato può vedere le provvigioni: l'amministratore
-- chiunque, chi vende solo sé stesso.
create or replace function public._agente_provvigioni(p_agente uuid)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_utente uuid := public.uid_attivo();
  v_agente uuid := coalesce(p_agente, v_utente);
begin
  if public.is_admin() or (v_agente = v_utente and public._vende(v_utente)) then
    return v_agente;
  end if;
  raise exception 'Puoi vedere solo le tue provvigioni.' using errcode = '42501';
end
$$;

-- ---------------------------------------------------------------------
-- Cosa legge l'app
-- ---------------------------------------------------------------------
-- Riepilogo del mese. L'amministratore vede tutti, un agente solo sé stesso.
create or replace function public.provvigioni_agenti(p_mese date default null)
returns table (
  agente_id uuid, nome text, attivo boolean,
  fatturato numeric, diretta numeric, fatturato_sub numeric, da_sub numeric, totale numeric
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_mese date := coalesce(p_mese, (now() at time zone 'Europe/Rome')::date);
  v_admin boolean := public.is_admin();
  v_utente uuid := public.uid_attivo();
begin
  return query
  select p.id, p.nome, p.attivo,
         coalesce(r.fatturato, 0), coalesce(r.diretta, 0), coalesce(r.fatturato_sub, 0), coalesce(r.da_sub, 0), coalesce(r.totale, 0)
  from public.profili p
  left join (
    select x.agente_id as agente,
           sum(x.imponibile) filter (where x.diretta) as fatturato,
           sum(x.provvigione) filter (where x.diretta) as diretta,
           sum(x.imponibile) filter (where not x.diretta) as fatturato_sub,
           sum(x.provvigione) filter (where not x.diretta) as da_sub,
           sum(x.provvigione) as totale
    from public._provvigioni_righe(v_mese) x
    group by x.agente_id
  ) r on r.agente = p.id
  where case when v_admin
    -- Chi vende, più chi non vende più ma ha provvigioni in questo mese.
    then p.ruolo::text = 'agente' or p.anche_agente or r.agente is not null
    else p.id = v_utente and public._vende(p.id) end
  order by p.attivo desc, p.nome, p.id;
end
$$;

-- Da cosa è fatta la provvigione di un agente nel mese: le sue fatture, una
-- per una, e il totale di ogni sub-agente per ogni aliquota applicata.
create or replace function public.provvigioni_dettaglio(p_mese date default null, p_agente uuid default null)
returns table (
  diretta boolean, ordine_id bigint, nome text, data date,
  imponibile numeric, aliquota numeric, provvigione numeric
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_mese date := coalesce(p_mese, (now() at time zone 'Europe/Rome')::date);
  v_agente uuid := public._agente_provvigioni(p_agente);
begin
  return query
  select * from (
    select true as dir, x.ordine_id as ordine, o.ragione_sociale as chi, x.data as giorno, x.imponibile as imp, x.aliquota as perc, x.provvigione as provv
    from public._provvigioni_righe(v_mese) x join public.ordini o on o.id = x.ordine_id
    where x.agente_id = v_agente and x.diretta
    union all
    select false, null, p.nome, null, sum(x.imponibile), x.aliquota, sum(x.provvigione)
    from public._provvigioni_righe(v_mese) x join public.profili p on p.id = x.venditore_id
    where x.agente_id = v_agente and not x.diretta
    group by p.id, p.nome, x.aliquota
  ) t
  order by t.dir desc, t.giorno desc, t.ordine desc, t.chi, t.perc;
end
$$;

-- Le fatture di quel mese cambiate dopo che era finito, che toccano la
-- provvigione dell'agente. Per un sub-agente si vede il suo nome, non il cliente.
create or replace function public.provvigioni_variazioni(p_mese date default null, p_agente uuid default null)
returns table (
  id bigint, quando timestamptz, ordine_id bigint, nome text,
  prima_data date, prima_imponibile numeric, dopo_data date, dopo_imponibile numeric
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_da date := date_trunc('month', coalesce(p_mese, (now() at time zone 'Europe/Rome')::date)::timestamp)::date;
  v_a date := (v_da + interval '1 month')::date;
  v_agente uuid := public._agente_provvigioni(p_agente);
begin
  return query
  select v.id, v.quando, case when o.agente_id = v_agente then o.id end,
         case when o.agente_id = v_agente then o.ragione_sociale else p.nome end,
         v.prima_data, v.prima_imponibile, v.dopo_data, v.dopo_imponibile
  from public.fatture_variazioni v
  join public.ordini o on o.id = v.ordine_id
  join public.profili p on p.id = o.agente_id
  where ((v.prima_data >= v_da and v.prima_data < v_a) or (v.dopo_data >= v_da and v.dopo_data < v_a))
    and (o.agente_id = v_agente
         or public._capo_alla_data(o.agente_id, v.prima_data) = v_agente
         or public._capo_alla_data(o.agente_id, v.dopo_data) = v_agente)
  order by v.id desc;
end
$$;

-- ---------------------------------------------------------------------
-- Permessi: le tabelle si leggono solo attraverso le funzioni qui sopra.
-- ---------------------------------------------------------------------
alter table public.capi_storico enable row level security;
alter table public.fatture_variazioni enable row level security;
revoke all on public.capi_storico, public.fatture_variazioni from anon, authenticated;

revoke execute on function
  public.tg_profili_capo_storico(), public.tg_ordini_variazioni(), public._capo_alla_data(uuid, date),
  public._aliquota_alla_data(uuid, date), public._provvigioni_righe(date), public._agente_provvigioni(uuid)
from public, anon, authenticated;

do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'public.provvigioni_agenti(date)',
    'public.provvigioni_dettaglio(date, uuid)',
    'public.provvigioni_variazioni(date, uuid)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;

-- Fa vedere subito le novità all'app.
notify pgrst, 'reload schema';
