-- =====================================================================
-- CRM rete commerciale Artigianquality - Cruscotto, vendite per prodotto e campioni
--
-- Campioni: a chi sono stati dati, quali prodotti e quando. Li registra chi
-- segue l'opportunità o il cliente (o l'amministratore). Diventano un ordine:
--   * per un'opportunità, col primo ordine inviato dopo che è vinta, qualunque
--     prodotto contenga;
--   * per chi è già cliente, col primo ordine che contiene uno dei prodotti
--     assaggiati, perché gli altri li comprava già.
-- L'ordine conta dal giorno del campione in poi.
--
-- Vendite per prodotto: kg, pezzi e importi stimati degli ordini inviati, per
-- provincia e comune della sede di consegna. Ogni agente vede solo le proprie.
--
-- Cruscotto: opportunità chiuse e clienti nuovi del mese, solo per
-- l'amministratore. Il fatturato resta quello di fatturato_agenti.
--
-- Non cambia i dati esistenti e si può eseguire più di una volta.
-- =====================================================================
begin;

create table if not exists public.campioni (
  id              bigint generated always as identity primary key,
  opportunita_id  bigint references public.opportunita (id) on delete cascade,
  cliente_id      bigint references public.clienti (id) on delete cascade,
  consegnato_il   date not null,
  note            text,
  creato_da       uuid references public.profili (id) on delete set null,
  -- Copiato qui perché un agente non può leggere i profili degli altri.
  autore_nome     text,
  creato_il       timestamptz not null default now(),
  constraint campioni_uno_solo check (num_nonnulls(opportunita_id, cliente_id) = 1)
);
comment on table public.campioni is 'Campioni dati a un''opportunità o a un cliente. Si leggono e si scrivono solo con le funzioni.';
create index if not exists campioni_opportunita_idx on public.campioni (opportunita_id) where opportunita_id is not null;
create index if not exists campioni_cliente_idx on public.campioni (cliente_id) where cliente_id is not null;
create index if not exists campioni_data_idx on public.campioni (consegnato_il desc);

create table if not exists public.campioni_prodotti (
  campione_id  bigint not null references public.campioni (id) on delete cascade,
  -- Uno dei formati del prodotto: conta il nome, perché l'assaggio non ha un formato.
  prodotto_id  bigint not null references public.prodotti (id) on delete restrict,
  primary key (campione_id, prodotto_id)
);
comment on table public.campioni_prodotti is 'I prodotti assaggiati in ogni consegna di campioni.';

-- Nessun permesso diretto: passa tutto dalle funzioni qui sotto.
alter table public.campioni enable row level security;
alter table public.campioni_prodotti enable row level security;
revoke all on public.campioni, public.campioni_prodotti from anon, authenticated;

create or replace trigger audit_campioni after insert or update or delete on public.campioni
  for each row execute function public.tg_audit();
create or replace trigger audit_campioni_prodotti after insert or update or delete on public.campioni_prodotti
  for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Funzioni interne
-- ---------------------------------------------------------------------

-- Di quale agente può vedere i dati chi è collegato: l'amministratore di chi
-- vuole (nullo: tutti), chi vende solo i propri.
create or replace function public._ambito_vendite(p_agente uuid)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_utente uuid := public.uid_attivo();
begin
  if public.is_admin() then
    return p_agente;
  end if;
  if v_utente is not null and public._vende(v_utente) and coalesce(p_agente, v_utente) = v_utente then
    return v_utente;
  end if;
  raise exception 'Puoi vedere solo i tuoi dati.' using errcode = '42501';
end
$$;

create or replace function public._nomi_campione(p_campione bigint)
returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(p.nome order by p.id), '{}')
  from public.campioni_prodotti cp join public.prodotti p on p.id = cp.prodotto_id
  where cp.campione_id = p_campione
$$;

-- Gli ordini arrivati dopo un campione. "assaggiato": c'è uno dei prodotti provati.
create or replace function public._ordini_dopo_campione(p_campione bigint)
returns table (ordine_id bigint, data_ordine date, assaggiato boolean)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.data_ordine, exists (
    select 1
    from public.righe_ordine r
    join public.prodotti p on p.id = r.prodotto_id
    where r.ordine_id = i.id
      and lower(p.nome) in (select lower(n) from unnest(public._nomi_campione(c.id)) n)
  )
  from public.campioni c
  left join public.opportunita o on o.id = c.opportunita_id
  join public._ordini_inviati i on i.cliente_id = coalesce(c.cliente_id, o.cliente_id) and i.data_ordine >= c.consegnato_il
  join public.ordini x on x.id = i.id
  where c.id = p_campione
    -- Se l'opportunità è una sede nuova di chi era già cliente, le altre sedi non contano.
    and (c.cliente_id is not null or (o.stato = 'vinta' and (
      x.opportunita_id = o.id
      or exists (select 1 from public.sedi_cliente s where s.id = x.sede_id and s.cap = o.cap)
    )))
$$;

-- I campioni che chi è collegato può vedere, con l'esito. Li vede chi segue
-- l'opportunità o il cliente; l'amministratore tutti.
create or replace function public._campioni_visibili(p_agente uuid, p_dal date)
returns table (
  id bigint, opportunita_id bigint, cliente_id bigint, nome text, comune text, provincia text,
  agente_id uuid, agente_nome text, consegnato_il date, prodotti text[], note text, autore_nome text,
  persa boolean, ordine_id bigint, ordine_il date, attivita text
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.opportunita_id, c.cliente_id, coalesce(k.ragione_sociale, o.nome),
         coalesce(o.comune, s.comune), coalesce(o.provincia, s.provincia),
         p.id, p.nome, c.consegnato_il, public._nomi_campione(c.id), c.note, c.autore_nome,
         coalesce(o.stato = 'persa', false), e.ordine_id, e.data_ordine,
         -- La stessa attività prima e dopo essere diventata cliente conta una volta.
         coalesce('c' || coalesce(c.cliente_id, case when o.stato = 'vinta' then o.cliente_id end), 'o' || c.opportunita_id)
  from public.campioni c
  left join public.opportunita o on o.id = c.opportunita_id
  left join public.clienti k on k.id = c.cliente_id
  left join public.sedi_cliente s on s.cliente_id = c.cliente_id and s.principale
  left join public.profili p on p.id = coalesce(k.agente_id, o.agente_id)
  left join lateral (
    select d.ordine_id, d.data_ordine from public._ordini_dopo_campione(c.id) d
    where d.assaggiato or c.opportunita_id is not null
    order by d.data_ordine, d.ordine_id limit 1
  ) e on true
  where (p_agente is null or coalesce(k.agente_id, o.agente_id) = p_agente)
    and (p_dal is null or c.consegnato_il >= p_dal)
$$;

revoke execute on function public._ambito_vendite(uuid), public._nomi_campione(bigint),
  public._ordini_dopo_campione(bigint), public._campioni_visibili(uuid, date)
from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Campioni: operazioni chiamate dall'app
-- ---------------------------------------------------------------------

-- p_prodotti: i nomi del listino. Resta un passaggio nello storico e, come per
-- le azioni, si chiude il promemoria arrivato al suo giorno e si può fissare il prossimo.
create or replace function public.registra_campioni(
  p_opportunita bigint, p_cliente bigint, p_prodotti text[], p_consegnato date default null, p_note text default null,
  p_passo_il date default null, p_passo text default null
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  o public.opportunita;
  v_giorno date := coalesce(p_consegnato, public._oggi());
  v_note text := nullif(left(trim(p_note), 1000), '');
  v_nomi text[];
  v_id bigint;
begin
  if num_nonnulls(p_opportunita, p_cliente) <> 1 then
    raise exception 'Scegli a chi hai dato i campioni.' using errcode = '22023';
  end if;
  if p_opportunita is not null then
    o := public._opportunita_mia(p_opportunita);
    if o.stato <> 'assegnata' then
      raise exception 'I campioni si registrano su un''opportunità assegnata e ancora aperta, o sul cliente.' using errcode = '22023';
    end if;
  else
    perform public._richiedi_cliente_mio(p_cliente);
  end if;
  if v_giorno > public._oggi() then
    raise exception 'La data dei campioni non può essere nel futuro.' using errcode = '22023';
  end if;
  if v_giorno < public._oggi() - 730 then
    raise exception 'La data dei campioni è troppo lontana: al massimo due anni fa.' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_prodotti), 0) = 0 then
    raise exception 'Scegli almeno un prodotto.' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(p_prodotti) n
    where not exists (select 1 from public.prodotti p where p.attivo and lower(p.nome) = lower(n))
  ) then
    raise exception 'Uno dei prodotti non è più nel listino: ricarica la pagina.' using errcode = '22023';
  end if;

  insert into public.campioni (opportunita_id, cliente_id, consegnato_il, note, creato_da, autore_nome)
  values (p_opportunita, p_cliente, v_giorno, v_note, auth.uid(), public._nome(auth.uid()))
  returning id into v_id;
  insert into public.campioni_prodotti (campione_id, prodotto_id)
  select v_id, min(p.id) from public.prodotti p
  where p.attivo and lower(p.nome) in (select lower(n) from unnest(p_prodotti) n)
  group by lower(p.nome);
  v_nomi := public._nomi_campione(v_id);

  insert into public.azioni (opportunita_id, cliente_id, tipo, quando, note, autore_id, autore_nome)
  values (p_opportunita, p_cliente, 'evento',
    case when v_giorno = public._oggi() then now() else (v_giorno + time '12:00') at time zone 'Europe/Rome' end,
    'Campioni dati: ' || array_to_string(v_nomi, ', ') || coalesce('. ' || v_note, ''),
    auth.uid(), public._nome(auth.uid()));

  delete from public.promemoria
  where (opportunita_id = p_opportunita or cliente_id = p_cliente) and quando <= v_giorno;
  if p_passo_il is not null then
    perform public._scrivi_promemoria(p_opportunita, p_cliente, p_passo_il,
      coalesce(nullif(trim(p_passo), ''), 'Sentire com''è andato l''assaggio'));
  end if;
  return v_id;
end
$$;

-- Registrati per errore: spariscono dai conti, nello storico resta scritto.
create or replace function public.togli_campioni(p_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  c public.campioni;
begin
  select * into c from public.campioni where id = p_id for update;
  if not found then
    return; -- già tolti, ad esempio da un'altra scheda aperta
  end if;
  if c.opportunita_id is not null then
    perform public._opportunita_mia(c.opportunita_id);
  else
    perform public._richiedi_cliente_mio(c.cliente_id);
  end if;
  insert into public.azioni (opportunita_id, cliente_id, tipo, note, autore_id, autore_nome)
  values (c.opportunita_id, c.cliente_id, 'evento',
    'Tolti i campioni del ' || to_char(c.consegnato_il, 'DD/MM/YYYY') || ': ' || array_to_string(public._nomi_campione(p_id), ', '),
    auth.uid(), public._nome(auth.uid()));
  delete from public.campioni where id = p_id;
end
$$;

-- I campioni, dal più recente; volendo solo quelli di un'opportunità, o di un
-- cliente comprese le opportunità da cui è nato.
create or replace function public.campioni_elenco(
  p_agente uuid default null, p_dal date default null, p_opportunita bigint default null, p_cliente bigint default null
)
returns table (
  id bigint, opportunita_id bigint, cliente_id bigint, nome text, comune text, provincia text,
  agente_nome text, consegnato_il date, prodotti text[], note text, autore_nome text,
  persa boolean, ordine_id bigint, ordine_il date
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_agente uuid := public._ambito_vendite(p_agente);
begin
  return query
  select v.id, v.opportunita_id, v.cliente_id, v.nome, v.comune, v.provincia, v.agente_nome,
         v.consegnato_il, v.prodotti, v.note, v.autore_nome, v.persa, v.ordine_id, v.ordine_il
  from public._campioni_visibili(v_agente, p_dal) v
  where (p_opportunita is null or v.opportunita_id = p_opportunita)
    and (p_cliente is null or v.cliente_id = p_cliente or exists (
      select 1 from public.opportunita o where o.id = v.opportunita_id and o.cliente_id = p_cliente and o.stato = 'vinta'
    ))
  order by v.consegnato_il desc, v.id desc;
end
$$;

-- Quante attività hanno assaggiato e quante hanno ordinato, in tutto e per
-- prodotto. Per prodotto "comprato" vuol dire proprio quello, non un altro.
create or replace function public.campioni_riepilogo(p_agente uuid default null, p_dal date default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_agente uuid := public._ambito_vendite(p_agente);
begin
  return (
    with v as materialized (
      select * from public._campioni_visibili(v_agente, p_dal)
    ), per_prodotto as (
      select n.nome, count(distinct v.attivita) as attivita,
             count(distinct v.attivita) filter (where exists (
               select 1 from public._ordini_dopo_campione(v.id) d
               join public.righe_ordine r on r.ordine_id = d.ordine_id
               join public.prodotti p on p.id = r.prodotto_id
               where lower(p.nome) = lower(n.nome)
             )) as comprato
      from v cross join lateral unnest(v.prodotti) n (nome)
      group by n.nome
    )
    select jsonb_build_object(
      'consegne', (select count(*) from v),
      'attivita', (select count(distinct attivita) from v),
      'ordinato', (select count(distinct attivita) from v where v.ordine_id is not null),
      'prodotti', coalesce((
        select jsonb_agg(jsonb_build_object('nome', x.nome, 'attivita', x.attivita, 'comprato', x.comprato)
                         order by x.attivita desc, x.nome) from per_prodotto x
      ), '[]'::jsonb))
  );
end
$$;

-- ---------------------------------------------------------------------
-- Vendite per prodotto
-- ---------------------------------------------------------------------

-- Ordini inviati da p_dal. p_provincia limita i prodotti e dà il dettaglio per
-- comune; vuota ('') vuol dire "sede senza provincia". Importi stimati, senza IVA.
create or replace function public.vendite_prodotti(p_agente uuid default null, p_dal date default null, p_provincia text default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_agente uuid := public._ambito_vendite(p_agente);
begin
  return (
    with righe as materialized (
      select i.cliente_id, coalesce(s.provincia, '') as provincia, coalesce(nullif(trim(s.comune), ''), s.cap::text, '') as comune,
             p.nome, r.peso_kg, r.pezzi, r.pezzi * r.peso_kg as kg, r.imponibile
      from public._ordini_inviati i
      join public.ordini o on o.id = i.id
      join public.righe_ordine r on r.ordine_id = i.id
      join public.prodotti p on p.id = r.prodotto_id
      left join public.sedi_cliente s on s.id = o.sede_id
      where (v_agente is null or i.agente_id = v_agente) and (p_dal is null or i.data_ordine >= p_dal)
    ), scelte as (
      select * from righe where p_provincia is null or provincia = p_provincia
    ), formati as (
      select nome, peso_kg, sum(pezzi) as pezzi, sum(kg) as kg from scelte group by nome, peso_kg
    ), prodotti as (
      select nome, sum(kg) as kg, sum(imponibile) as importo, count(distinct cliente_id) as clienti from scelte group by nome
    ), zone as (
      select true as di_provincia, provincia as zona, * from righe
      union all
      select false, max(comune) over (partition by lower(comune)), * from righe where provincia = p_provincia
    ), zone_prodotti as (
      select di_provincia, zona, nome, sum(kg) as kg,
             row_number() over (partition by di_provincia, zona order by sum(kg) desc, nome) as posto
      from zone group by di_provincia, zona, nome
    ), zone_totali as (
      select z.di_provincia, z.zona, sum(z.kg) as kg, sum(z.imponibile) as importo, count(distinct z.cliente_id) as clienti,
             (select jsonb_agg(jsonb_build_object('nome', q.nome, 'kg', q.kg) order by q.posto)
              from zone_prodotti q where q.di_provincia = z.di_provincia and q.zona = z.zona and q.posto <= 3) as migliori
      from zone z group by z.di_provincia, z.zona
    )
    select jsonb_build_object(
      'prodotti', coalesce((
        select jsonb_agg(jsonb_build_object('nome', x.nome, 'kg', x.kg, 'importo', x.importo, 'clienti', x.clienti,
          'formati', (select jsonb_agg(jsonb_build_object('peso_kg', f.peso_kg, 'pezzi', f.pezzi, 'kg', f.kg) order by f.kg desc, f.peso_kg desc)
                      from formati f where f.nome = x.nome)) order by x.kg desc, x.nome)
        from prodotti x), '[]'::jsonb),
      'province', coalesce((
        select jsonb_agg(to_jsonb(t) - 'di_provincia' order by t.kg desc, t.zona) from zone_totali t where t.di_provincia), '[]'::jsonb),
      'comuni', coalesce((
        select jsonb_agg(to_jsonb(t) - 'di_provincia' order by t.kg desc, t.zona) from zone_totali t where not t.di_provincia), '[]'::jsonb),
      'non_venduti', coalesce((
        select jsonb_agg(n.nome order by n.primo)
        from (select p.nome, min(p.id) as primo from public.prodotti p where p.attivo group by p.nome) n
        where n.nome not in (select nome from prodotti)), '[]'::jsonb))
  );
end
$$;

-- Tutto il listino visto da un cliente: cosa ha comprato, cosa ha solo
-- assaggiato e cosa non ha mai provato. Vale tutta la sua storia, anche con l'agente precedente.
create or replace function public.prodotti_cliente(p_cliente bigint)
returns table (nome text, kg numeric, ordini integer, ultimo date, assaggiato_il date)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public._richiedi_cliente_mio(p_cliente);
  return query
  select l.nome, coalesce(v.kg, 0), coalesce(v.ordini, 0)::int, v.ultimo, a.quando
  from (select p.nome, min(p.id) as primo, bool_or(p.attivo) as attivo from public.prodotti p group by p.nome) l
  left join (
    select p.nome, sum(r.pezzi * r.peso_kg) as kg, count(distinct i.id) as ordini, max(i.data_ordine) as ultimo
    from public._ordini_inviati i
    join public.righe_ordine r on r.ordine_id = i.id
    join public.prodotti p on p.id = r.prodotto_id
    where i.cliente_id = p_cliente group by p.nome
  ) v on v.nome = l.nome
  left join (
    select p.nome, max(c.consegnato_il) as quando
    from public.campioni c
    join public.campioni_prodotti cp on cp.campione_id = c.id
    join public.prodotti p on p.id = cp.prodotto_id
    left join public.opportunita o on o.id = c.opportunita_id
    where c.cliente_id = p_cliente or (o.cliente_id = p_cliente and o.stato = 'vinta')
    group by p.nome
  ) a on a.nome = l.nome
  where l.attivo or v.nome is not null
  order by coalesce(v.kg, 0) desc, l.primo;
end
$$;

-- ---------------------------------------------------------------------
-- Cruscotto
-- ---------------------------------------------------------------------

-- Opportunità vinte e perse e clienti acquisiti nel mese di p_mese. "in_corso" è di oggi.
create or replace function public.cruscotto(p_mese date default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_dal timestamptz := date_trunc('month', coalesce(p_mese, public._oggi())::timestamp) at time zone 'Europe/Rome';
  v_al timestamptz := (date_trunc('month', coalesce(p_mese, public._oggi())::timestamp) + interval '1 month') at time zone 'Europe/Rome';
begin
  perform public._richiedi_admin();
  return (
    with chiuse as (
      select o.stato, o.chiusa_il, jsonb_build_object(
        'id', o.id, 'nome', o.nome, 'agente', p.nome, 'motivo', o.motivo_persa, 'volume_kg', o.volume_stimato_kg) as dati
      from public.opportunita o left join public.profili p on p.id = o.agente_id
      where o.stato in ('vinta', 'persa') and o.chiusa_il >= v_dal and o.chiusa_il < v_al
    )
    select jsonb_build_object(
      'in_corso', (select count(*) from public.opportunita where stato = 'assegnata'),
      'vinte', coalesce((select jsonb_agg(dati order by chiusa_il desc) from chiuse where stato = 'vinta'), '[]'::jsonb),
      'perse', coalesce((select jsonb_agg(dati order by chiusa_il desc) from chiuse where stato = 'persa'), '[]'::jsonb),
      'nuovi', coalesce((
        select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.ragione_sociale, 'agente', p.nome, 'acquisito_il', c.acquisito_il,
          'ordini', (select count(*) from public._ordini_inviati i where i.cliente_id = c.id)) order by c.acquisito_il desc, c.id desc)
        from public.clienti c left join public.profili p on p.id = c.agente_id
        where c.acquisito_il >= v_dal and c.acquisito_il < v_al), '[]'::jsonb))
  );
end
$$;

-- ---------------------------------------------------------------------
-- Privilegi
-- ---------------------------------------------------------------------
do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'public.registra_campioni(bigint, bigint, text[], date, text, date, text)',
    'public.togli_campioni(bigint)',
    'public.campioni_elenco(uuid, date, bigint, bigint)',
    'public.campioni_riepilogo(uuid, date)',
    'public.vendite_prodotti(uuid, date, text)',
    'public.prodotti_cliente(bigint)',
    'public.cruscotto(date)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;

-- Fa vedere subito le novità all'app.
notify pgrst, 'reload schema';
