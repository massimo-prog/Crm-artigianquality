-- =====================================================================
-- CRM rete commerciale Artigianquality - Quantità dei campioni
--
-- Ogni prodotto dato in una consegna è un campione da 0,3 kg. Il peso si copia
-- sulla riga: se un giorno cambia, quelli già dati restano com'erano. Per
-- cambiarlo basta un nuovo valore predefinito della colonna peso_kg.
-- Anche i campioni già registrati valgono 0,3 kg.
--
-- Si applica sopra le migrazioni precedenti, non toglie dati e si può eseguire
-- più di una volta.
-- =====================================================================
begin;

alter table public.campioni_prodotti
  add column if not exists peso_kg numeric(6,3) not null default 0.3 check (peso_kg > 0);
comment on column public.campioni_prodotti.peso_kg is 'Quantità data, in kg: il valore predefinito è il peso di un campione.';

-- Come prima, e in più i kg di ogni consegna. Cambiano le colonne, quindi si ricrea.
drop function if exists public.campioni_elenco(uuid, date, bigint, bigint);
create function public.campioni_elenco(
  p_agente uuid default null, p_dal date default null, p_opportunita bigint default null, p_cliente bigint default null
)
returns table (
  id bigint, opportunita_id bigint, cliente_id bigint, nome text, comune text, provincia text,
  agente_nome text, consegnato_il date, prodotti text[], note text, autore_nome text,
  persa boolean, ordine_id bigint, ordine_il date, kg numeric
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_agente uuid := public._ambito_vendite(p_agente);
begin
  return query
  select v.id, v.opportunita_id, v.cliente_id, v.nome, v.comune, v.provincia, v.agente_nome,
         v.consegnato_il, v.prodotti, v.note, v.autore_nome, v.persa, v.ordine_id, v.ordine_il,
         (select coalesce(sum(cp.peso_kg), 0) from public.campioni_prodotti cp where cp.campione_id = v.id)
  from public._campioni_visibili(v_agente, p_dal) v
  where (p_opportunita is null or v.opportunita_id = p_opportunita)
    and (p_cliente is null or v.cliente_id = p_cliente or exists (
      select 1 from public.opportunita o where o.id = v.opportunita_id and o.cliente_id = p_cliente and o.stato = 'vinta'
    ))
  order by v.consegnato_il desc, v.id desc;
end
$$;

-- Come prima, e in più quanti campioni e quanti kg, in tutto e per prodotto.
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
    ), dati as (
      select v.id, p.nome, cp.peso_kg
      from v join public.campioni_prodotti cp on cp.campione_id = v.id join public.prodotti p on p.id = cp.prodotto_id
    ), per_prodotto as (
      select n.nome, count(distinct v.attivita) as attivita,
             count(distinct v.attivita) filter (where exists (
               select 1 from public._ordini_dopo_campione(v.id) d
               join public.righe_ordine r on r.ordine_id = d.ordine_id
               join public.prodotti p on p.id = r.prodotto_id
               where lower(p.nome) = lower(n.nome)
             )) as comprato,
             (select sum(x.peso_kg) from dati x where x.nome = n.nome) as kg
      from v cross join lateral unnest(v.prodotti) n (nome)
      group by n.nome
    )
    select jsonb_build_object(
      'consegne', (select count(*) from v),
      'campioni', (select count(*) from dati),
      'kg', (select coalesce(sum(peso_kg), 0) from dati),
      'attivita', (select count(distinct attivita) from v),
      'ordinato', (select count(distinct attivita) from v where v.ordine_id is not null),
      'prodotti', coalesce((
        select jsonb_agg(jsonb_build_object('nome', x.nome, 'attivita', x.attivita, 'comprato', x.comprato, 'kg', x.kg)
                         order by x.attivita desc, x.nome) from per_prodotto x
      ), '[]'::jsonb))
  );
end
$$;

revoke execute on function public.campioni_elenco(uuid, date, bigint, bigint), public.campioni_riepilogo(uuid, date) from public, anon;
grant execute on function public.campioni_elenco(uuid, date, bigint, bigint), public.campioni_riepilogo(uuid, date) to authenticated;

commit;

-- Fa vedere subito le novità all'app.
notify pgrst, 'reload schema';
