-- =====================================================================
-- CRM rete commerciale Artigianquality - Telefonate e visite ai clienti
--
-- Le azioni (telefonata, visita, email, altro) si registrano anche sui clienti
-- acquisiti, con le stesse regole delle opportunità: nota obbligatoria, niente
-- date future, e una volta salvate non si modificano. Le registra chi segue il
-- cliente, o l'amministratore. Se il cliente cambia agente, lo storico lo segue.
--
-- Insieme all'azione si può fissare il prossimo passo, che va in Agenda.
-- L'azione chiude il promemoria del cliente arrivato al suo giorno.
--
-- Clienti da risentire: chi è stato sentito negli ultimi 7 giorni esce
-- dall'elenco, e ci torna se nel frattempo non ha ordinato.
--
-- Si applica sopra le migrazioni precedenti, non cambia i dati esistenti e si
-- può eseguire più di una volta.
-- =====================================================================
begin;

alter table public.azioni add column if not exists cliente_id bigint references public.clienti (id) on delete cascade;
alter table public.azioni alter column opportunita_id drop not null;
alter table public.azioni drop constraint if exists azioni_una_sola;
alter table public.azioni add constraint azioni_una_sola check (num_nonnulls(opportunita_id, cliente_id) = 1);
comment on table public.azioni is
  'Storico di ogni opportunità e di ogni cliente: telefonate, email, visite con le note, e i passaggi di stato.';
create index if not exists azioni_cliente_idx on public.azioni (cliente_id, quando desc) where cliente_id is not null;

-- Lo storico lo vede chi vede l'opportunità o il cliente.
drop policy if exists azioni_lettura on public.azioni;
create policy azioni_lettura on public.azioni for select to authenticated
  using (
    (opportunita_id is not null and exists (select 1 from public.opportunita o where o.id = opportunita_id))
    or (cliente_id is not null and exists (select 1 from public.clienti c where c.id = cliente_id))
  );

-- ---------------------------------------------------------------------
-- Registrazione
-- ---------------------------------------------------------------------

-- Come prima, e in più: l'azione può essere di un cliente (p_opp vuoto).
drop function if exists public._scrivi_azione(bigint, jsonb, uuid);
create or replace function public._scrivi_azione(p_opp bigint, p jsonb, p_autore uuid, p_cliente bigint default null)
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
  insert into public.azioni (opportunita_id, cliente_id, tipo, quando, note, autore_id, autore_nome)
  values (p_opp, p_cliente, (p ->> 'tipo')::public.tipo_azione, v_quando, v_note, p_autore, public._nome(p_autore))
  returning id into v_id;
  return v_id;
end
$$;
revoke execute on function public._scrivi_azione(bigint, jsonb, uuid, bigint) from public, anon, authenticated;

create or replace function public.registra_azione_cliente(
  p_cliente bigint, p_tipo text, p_note text, p_quando timestamptz default now(),
  p_passo_il date default null, p_passo text default null
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  perform public._richiedi_cliente_mio(p_cliente);
  v_id := public._scrivi_azione(null,
    jsonb_build_object('tipo', p_tipo, 'note', p_note, 'quando', coalesce(p_quando, now())), auth.uid(), p_cliente);
  delete from public.promemoria
  where cliente_id = p_cliente and quando <= (coalesce(p_quando, now()) at time zone 'Europe/Rome')::date;
  if p_passo_il is not null then
    perform public._scrivi_promemoria(null, p_cliente, p_passo_il, p_passo);
  end if;
  return v_id;
end
$$;

-- ---------------------------------------------------------------------
-- Elenchi per l'app. Vale la Row Level Security di chi legge.
-- ---------------------------------------------------------------------

-- Le azioni del cliente e quelle delle sue opportunità, che raccontano com'è diventato cliente.
drop view if exists public.storico_cliente;
create view public.storico_cliente
with (security_invoker = true)
as
select a.cliente_id, a.id, a.tipo, a.quando, a.note, a.autore_nome
from public.azioni a where a.cliente_id is not null
union all
select o.cliente_id, a.id, a.tipo, a.quando, a.note, a.autore_nome
from public.azioni a join public.opportunita o on o.id = a.opportunita_id
where o.cliente_id is not null;

-- In più: quante azioni sul cliente e l'ultima, che lo toglie per 7 giorni da quelli da risentire.
drop view if exists public.clienti_elenco;
create view public.clienti_elenco
with (security_invoker = true)
as
select
  c.*, p.nome as agente_nome, d.n_ordini, d.ultimo_ordine, d.ordine_medio, d.giorni_riacquisto,
  k.telefono, k.referente,
  m.id as promemoria_id, m.quando as passo_il, m.testo as passo,
  coalesce(a.n, 0)::int as n_azioni, a.ultima as ultima_azione,
  d.ultimo_ordine + ceil(d.giorni_riacquisto)::int as atteso_il,
  coalesce(
    public._oggi() > d.ultimo_ordine + ceil(d.giorni_riacquisto + greatest(7, d.giorni_riacquisto / 5))::int, false
  ) and m.id is null
    and coalesce((a.ultima at time zone 'Europe/Rome')::date <= public._oggi() - 7, true) as da_risentire
from public.clienti c
left join public.profili p on p.id = c.agente_id
left join public.promemoria m on m.cliente_id = c.id
left join lateral public._dati_ordini_cliente(c.id) d on true
left join lateral public._contatto_cliente(c.id) k on true
left join lateral (
  select count(*) as n, max(x.quando) as ultima
  from public.azioni x where x.cliente_id = c.id and x.tipo <> 'evento'
) a on true;
comment on view public.clienti_elenco is
  'Clienti con ultimo ordine, ordine medio (stimato, senza IVA), giorni medi di riacquisto (dal secondo ordine), ultima azione e ritardo.';

-- ---------------------------------------------------------------------
-- Privilegi
-- ---------------------------------------------------------------------
revoke all on public.storico_cliente, public.clienti_elenco from anon, authenticated;
grant select on public.storico_cliente, public.clienti_elenco to authenticated;

revoke execute on function public.registra_azione_cliente(bigint, text, text, timestamptz, date, text) from public, anon;
grant execute on function public.registra_azione_cliente(bigint, text, text, timestamptz, date, text) to authenticated;

commit;

-- Fa vedere subito le novità all'app.
notify pgrst, 'reload schema';
