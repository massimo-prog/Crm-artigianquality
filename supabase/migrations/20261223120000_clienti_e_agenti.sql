-- =====================================================================
-- CRM rete commerciale Artigianquality - Schede clienti e lavoro degli agenti
-- Per ogni cliente: ultimo ordine, ordine medio e tempo medio di riacquisto,
-- e la correzione dei dati da parte di chi lo segue.
-- Per l'amministratore: il lavoro di ogni agente, tra opportunità e ordini.
--
-- Come si conta:
--   * valgono solo gli ordini inviati all'ufficio ordini: non le bozze, e
--     nemmeno un ordine riaperto finché non viene inviato di nuovo;
--   * la data è quella del primo invio: un ordine riaperto e rinviato resta
--     uno solo e non sposta i tempi di riacquisto;
--   * gli importi sono quelli dell'ordine: stimati sul peso nominale, senza IVA;
--   * il tempo di riacquisto è la media dei giorni tra un ordine e il
--     successivo; più ordini nello stesso giorno (ad esempio per più sedi)
--     valgono come un solo acquisto.
--
-- Eseguirlo non cambia i dati esistenti e si può eseguire più di una volta.
-- =====================================================================
begin;

-- La vista dipende dalle funzioni: si ricrea tutto da capo.
drop view if exists public.clienti_elenco;
drop function if exists public._dati_ordini_cliente(bigint);
drop function if exists public.lavoro_agenti(date);
drop function if exists public.ordini_inviati_agente(uuid, date);
drop view if exists public._ordini_inviati;

-- Gli ordini che contano. Interna: la usano solo le funzioni qui sotto.
create view public._ordini_inviati
with (security_invoker = true)
as
select
  o.id, o.cliente_id, o.agente_id, o.ragione_sociale, o.stato,
  (coalesce(
    (select min(i.concluso_il) from public.invii_ordine i where i.ordine_id = o.id and i.esito = 'inviato'),
    o.inviato_il, o.creato_il
  ) at time zone 'Europe/Rome')::date as data_ordine,
  coalesce(r.kg, 0) as kg,
  coalesce(r.totale, 0) as totale
from public.ordini o
left join lateral (
  select sum(x.pezzi * x.peso_kg) as kg, sum(x.imponibile) as totale
  from public.righe_ordine x where x.ordine_id = o.id
) r on true
where o.stato <> 'bozza';

-- Chi segue il cliente vede i dati di tutti i suoi ordini, anche di quelli
-- fatti con l'agente precedente. Per i clienti altrui risulta tutto vuoto.
create function public._dati_ordini_cliente(p_cliente bigint)
returns table (n_ordini integer, ultimo_ordine date, ordine_medio numeric, giorni_riacquisto numeric)
language sql stable security definer set search_path = ''
as $$
  select
    count(*)::int,
    max(o.data_ordine),
    round(avg(o.totale), 2),
    case when count(distinct o.data_ordine) > 1
      then round((max(o.data_ordine) - min(o.data_ordine))::numeric / (count(distinct o.data_ordine) - 1), 1) end
  from public._ordini_inviati o
  where o.cliente_id = p_cliente
    and ((select public.is_admin()) or exists (
      select 1 from public.clienti c where c.id = p_cliente and c.agente_id = (select public.uid_attivo())
    ))
$$;

-- Elenco per l'app: si ordina e si filtra per ognuno dei dati. Vale la RLS di chi legge.
create view public.clienti_elenco
with (security_invoker = true)
as
select c.*, p.nome as agente_nome, d.n_ordini, d.ultimo_ordine, d.ordine_medio, d.giorni_riacquisto
from public.clienti c
left join public.profili p on p.id = c.agente_id
left join lateral public._dati_ordini_cliente(c.id) d on true;
comment on view public.clienti_elenco is
  'Clienti con ultimo ordine, ordine medio (stimato, senza IVA) e giorni medi di riacquisto (dal secondo ordine).';

-- Una riga per agente. p_dal limita azioni, vinte e ordini; le opportunità in
-- corso, i clienti e le date più recenti sono sempre quelli di oggi.
create function public.lavoro_agenti(p_dal date default null)
returns table (
  agente_id uuid, nome text, attivo boolean,
  opportunita_in_corso integer, volume_kg numeric, ultima_azione timestamptz, azioni integer, vinte integer,
  clienti integer, ordini integer, totale numeric, ordine_medio numeric, ultimo_ordine date
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public._richiedi_admin();
  return query
  select p.id, p.nome, p.attivo,
         opp.in_corso, opp.kg, az.ultima, az.n, opp.vinte,
         (select count(*)::int from public.clienti c where c.agente_id = p.id),
         ord.n, ord.totale, ord.medio, ord.ultimo
  from public.profili p
  cross join lateral (
    select count(*) filter (where o.stato = 'assegnata')::int as in_corso,
           coalesce(sum(o.volume_stimato_kg) filter (where o.stato = 'assegnata'), 0) as kg,
           count(*) filter (where o.stato = 'vinta'
             and (p_dal is null or (o.chiusa_il at time zone 'Europe/Rome')::date >= p_dal))::int as vinte
    from public.opportunita o where o.agente_id = p.id
  ) opp
  cross join lateral (
    select max(a.quando) as ultima,
           count(*) filter (where p_dal is null or (a.quando at time zone 'Europe/Rome')::date >= p_dal)::int as n
    from public.azioni a where a.autore_id = p.id and a.tipo <> 'evento'
  ) az
  cross join lateral (
    select count(*) filter (where p_dal is null or i.data_ordine >= p_dal)::int as n,
           coalesce(sum(i.totale) filter (where p_dal is null or i.data_ordine >= p_dal), 0) as totale,
           round(avg(i.totale) filter (where p_dal is null or i.data_ordine >= p_dal), 2) as medio,
           max(i.data_ordine) as ultimo
    from public._ordini_inviati i where i.agente_id = p.id
  ) ord
  -- Chi vende, più chi non vende più ma ha ancora ordini suoi.
  where p.ruolo = 'agente' or p.anche_agente or ord.ultimo is not null
  order by p.attivo desc, p.nome, p.id;
end
$$;

create function public.ordini_inviati_agente(p_agente uuid, p_dal date default null)
returns table (id bigint, ragione_sociale text, stato public.stato_ordine, data_ordine date, kg numeric, totale numeric)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public._richiedi_admin();
  return query
  select i.id, i.ragione_sociale, i.stato, i.data_ordine, i.kg, i.totale
  from public._ordini_inviati i
  where i.agente_id = p_agente and (p_dal is null or i.data_ordine >= p_dal)
  order by i.data_ordine desc, i.id desc;
end
$$;

-- Corregge i dati di un cliente e delle sue sedi: l'agente solo per i propri
-- clienti, l'amministratore per tutti. p_dati: ragione_sociale, partita_iva e
-- sedi [{id, nome, indirizzo, cap, comune, provincia}]; le sedi non indicate non
-- cambiano. Le correzioni passano agli ordini in bozza, non a quelli già inviati.
-- Chi ha cambiato cosa resta in audit_log.
create or replace function public.modifica_cliente(p_cliente bigint, p_dati jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  c public.clienti;
  r public.opportunita;
  v_ragione text := left(regexp_replace(trim(coalesce(p_dati ->> 'ragione_sociale', '')), '\s+', ' ', 'g'), 200);
  v_piva text := public._piva(p_dati ->> 'partita_iva');
  v_sede jsonb;
begin
  select * into c from public.clienti where id = p_cliente for update;
  if not found or not (public.is_admin() or c.agente_id = v_utente) then
    raise exception 'Questo cliente non è tuo.' using errcode = '42501';
  end if;
  if v_ragione = '' then
    raise exception 'Scrivi la ragione sociale.' using errcode = '22023';
  end if;
  if v_piva is null then
    raise exception 'Scrivi la partita IVA.' using errcode = '22023';
  end if;

  begin
    update public.clienti set ragione_sociale = v_ragione, partita_iva = v_piva
    where id = p_cliente and (ragione_sociale, partita_iva) is distinct from (v_ragione, v_piva::char(11));
  exception when unique_violation then
    raise exception 'Questa partita IVA è già di un altro cliente: chiedi all''amministratore.' using errcode = '23505';
  end;

  for v_sede in select * from jsonb_array_elements(coalesce(p_dati -> 'sedi', '[]'::jsonb)) loop
    r := public._leggi_dati(v_sede || jsonb_build_object('nome', coalesce(nullif(trim(v_sede ->> 'nome'), ''), v_ragione)));
    update public.sedi_cliente set
      nome = r.nome, indirizzo = r.indirizzo, comune = r.comune, provincia = r.provincia, cap = r.cap
    where id = (v_sede ->> 'id')::bigint and cliente_id = p_cliente;
    if not found then
      raise exception 'Una delle sedi non c''è più: ricarica la pagina.' using errcode = '22023';
    end if;
  end loop;

  update public.ordini o set
    ragione_sociale = v_ragione, partita_iva = v_piva, consegna = coalesce(public._testo_sede(o.sede_id), o.consegna)
  where o.cliente_id = p_cliente and o.stato = 'bozza'
    and (o.ragione_sociale, o.partita_iva, o.consegna)
      is distinct from (v_ragione, v_piva::char(11), coalesce(public._testo_sede(o.sede_id), o.consegna));
  -- Altrimenti, vincendo un'opportunità ancora aperta, nascerebbe un secondo cliente con la partita IVA sbagliata.
  update public.opportunita set partita_iva = v_piva
  where cliente_id = p_cliente and stato in ('nuova', 'assegnata') and partita_iva = c.partita_iva and c.partita_iva <> v_piva;
end
$$;

-- ---------------------------------------------------------------------
-- Privilegi
-- ---------------------------------------------------------------------
revoke all on public._ordini_inviati, public.clienti_elenco from anon, authenticated;
grant select on public.clienti_elenco to authenticated;

revoke execute on function public._dati_ordini_cliente(bigint), public.lavoro_agenti(date),
  public.ordini_inviati_agente(uuid, date), public.modifica_cliente(bigint, jsonb) from public, anon;
grant execute on function public._dati_ordini_cliente(bigint), public.lavoro_agenti(date),
  public.ordini_inviati_agente(uuid, date), public.modifica_cliente(bigint, jsonb) to authenticated;

commit;

-- Fa vedere subito le novità all'app.
notify pgrst, 'reload schema';
