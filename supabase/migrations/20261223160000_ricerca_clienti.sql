-- =====================================================================
-- CRM rete commerciale Artigianquality
-- Ricerca di nuovi clienti: macellerie, salumerie, botteghe ed enoteche
-- prese da OpenStreetMap, da trasformare in opportunità.
--
-- L'elenco dei negozi non sta nel database: è nei file dell'app. Qui entra
-- solo ciò che qualcuno sceglie di seguire.
--
-- Regole imposte dal database:
--   * la ricerca nasce spenta: la accende l'amministratore, dopo le
--     verifiche sulla privacy;
--   * un agente aggiunge solo attività delle sue zone, e se le assegna;
--   * clienti e opportunità già presenti non si aggiungono due volte;
--   * chi scarta un'attività non la rivede; se la scarta l'amministratore
--     non la vede e non la aggiunge più nessuno (ad esempio chi ha chiesto
--     di non essere contattato).
--
-- Si applica sopra le migrazioni precedenti e si può eseguire più di una
-- volta senza danni.
-- =====================================================================
begin;

alter table public.config add column if not exists ricerca_clienti boolean not null default false;
comment on column public.config.ricerca_clienti is 'Se vero, gli agenti possono cercare nuovi clienti. Lo accende l''amministratore.';

alter table public.opportunita add column if not exists fonte_id text;
comment on column public.opportunita.fonte_id is 'Identificativo in OpenStreetMap, ad esempio n123, se nasce dalla ricerca di nuovi clienti.';
create index if not exists opportunita_fonte_idx on public.opportunita (fonte_id);

-- La vista va ricreata per avere la colonna nuova.
drop view if exists public.opportunita_elenco;
create view public.opportunita_elenco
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
revoke all on public.opportunita_elenco from anon, authenticated;
grant select on public.opportunita_elenco to authenticated;

create table if not exists public.candidati_scartati (
  id         bigint generated always as identity primary key,
  fonte      text not null check (fonte ~ '^[nwr][0-9]{1,15}$'),
  utente_id  uuid references public.profili (id) on delete set null,
  -- Scartata dall'amministratore: vale per tutta la rete, anche se il suo account non c'è più.
  per_tutti  boolean not null,
  creato_il  timestamptz not null default now(),
  unique (utente_id, fonte)
);
comment on table public.candidati_scartati is 'Attività scartate nella ricerca di nuovi clienti. Contiene solo l''identificativo, non i dati.';
create index if not exists candidati_scartati_fonte_idx on public.candidati_scartati (fonte);

-- Si legge e si scrive solo con le funzioni qui sotto.
alter table public.candidati_scartati enable row level security;
revoke all on public.candidati_scartati from anon, authenticated;

-- ---------------------------------------------------------------------
-- Funzioni
-- ---------------------------------------------------------------------
create or replace function public._richiedi_ricerca()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
begin
  if not exists (select 1 from public.config c where c.ricerca_clienti) then
    raise exception 'La ricerca di nuovi clienti è spenta: la accende l''amministratore.' using errcode = '42501';
  end if;
  return v_utente;
end
$$;

-- Quali attività trovate sono già conosciute. p_righe: [{"fonte", "nome", "cap", "partita_iva"}].
-- Restituisce solo quelle da segnalare:
--   cliente  → è già un cliente;
--   aperta   → è già tra le opportunità aperte;
--   esclusa  → scartata dall'amministratore, per tutti;
--   scartata → scartata da chi cerca;
--   persa    → è stata un'opportunità persa: si può riprovare.
-- Due punti diversi della mappa con lo stesso nome ("Alimentari", "Macelleria") sono due negozi:
-- il nome si confronta solo con ciò che non viene dalla mappa.
create or replace function public.controlla_candidati(p_righe jsonb)
returns table (fonte text, esito text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_ricerca();
begin
  if jsonb_typeof(p_righe) is distinct from 'array' or jsonb_array_length(p_righe) > 5000 then
    raise exception 'Troppe attività insieme: scegli una zona più piccola.' using errcode = '22023';
  end if;
  return query
  with righe as materialized (
    select x ->> 'fonte' as fonte, public._nome_semplice(x ->> 'nome') as nome, x ->> 'cap' as cap,
           nullif(x ->> 'partita_iva', '') as piva
    from jsonb_array_elements(p_righe) x
  ), opp as materialized (
    select o.fonte_id, public._nome_semplice(o.nome) as nome, o.cap::text as cap, o.partita_iva::text as piva, o.stato
    from public.opportunita o
    where o.stato <> 'vinta'
  ), sedi as materialized (
    select public._nome_semplice(n.nome) as nome, s.cap::text as cap
    from public.sedi_cliente s
    join public.clienti c on c.id = s.cliente_id
    cross join lateral (values (s.nome), (c.ragione_sociale)) n (nome)
  ), trovate as (
    select r.fonte, 1 as ordine, 'cliente' as esito
    from righe r join sedi s on s.nome = r.nome and r.nome <> '' and public._stesso_cap(s.cap, r.cap)
    union all
    select r.fonte, 1, 'cliente' from righe r join public.clienti c on c.partita_iva = r.piva
    union all
    select r.fonte, 1, 'cliente' from righe r join public.opportunita o on o.fonte_id = r.fonte and o.stato = 'vinta'
    union all
    select r.fonte, case when o.stato = 'persa' then 5 else 2 end, case when o.stato = 'persa' then 'persa' else 'aperta' end
    from righe r join opp o on o.nome = r.nome and r.nome <> '' and o.fonte_id is null and public._stesso_cap(o.cap, r.cap)
    union all
    select r.fonte, case when o.stato = 'persa' then 5 else 2 end, case when o.stato = 'persa' then 'persa' else 'aperta' end
    from righe r join opp o on o.fonte_id = r.fonte
    union all
    select r.fonte, case when o.stato = 'persa' then 5 else 2 end, case when o.stato = 'persa' then 'persa' else 'aperta' end
    from righe r join opp o on o.piva = r.piva
    union all
    select r.fonte, case when s.per_tutti then 3 else 4 end, case when s.per_tutti then 'esclusa' else 'scartata' end
    from righe r join public.candidati_scartati s on s.fonte = r.fonte and (s.per_tutti or s.utente_id = v_utente)
  )
  select distinct on (t.fonte) t.fonte, t.esito from trovate t order by t.fonte, t.ordine;
end
$$;

-- Trasforma le attività scelte in opportunità. L'agente se le assegna;
-- l'amministratore le dà a un agente o, senza p_agente, le lascia libere per la zona.
-- p_righe: i dati di un'attività come in inserisci_opportunita, più "fonte".
create or replace function public.aggiungi_candidati(p_righe jsonb, p_agente uuid default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_ricerca();
  v_admin boolean := public.is_admin();
  v_agente uuid := case when v_admin then p_agente else v_utente end;
  v_import uuid := gen_random_uuid();
  v_riga jsonb;
  v_fonte text;
  v_motivo text;
  v_id bigint;
  v_ok int := 0;
  v_saltate jsonb := '[]'::jsonb;
  v_esiti jsonb;
  r public.opportunita;
begin
  if jsonb_typeof(p_righe) is distinct from 'array' or jsonb_array_length(p_righe) = 0 then
    raise exception 'Scegli almeno un''attività.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_righe) > 200 then
    raise exception 'Al massimo 200 attività per volta.' using errcode = '22023';
  end if;
  if v_agente is not null then
    perform public._richiedi_agente(v_agente);
  end if;
  perform public._blocca_doppioni();
  select coalesce(jsonb_object_agg(c.fonte, c.esito) filter (where c.fonte is not null), '{}'::jsonb) into v_esiti
  from public.controlla_candidati(p_righe) c;

  for v_riga in select value from jsonb_array_elements(p_righe) loop
    v_motivo := null;
    v_fonte := coalesce(v_riga ->> 'fonte', '');
    begin
      if v_fonte !~ '^[nwr][0-9]{1,15}$' then
        raise exception 'Attività non riconosciuta: ripeti la ricerca.' using errcode = '22023';
      end if;
      r := public._leggi_dati(v_riga);
    exception when others then
      v_saltate := v_saltate || jsonb_build_object('nome', v_riga ->> 'nome', 'motivo', sqlerrm);
      continue;
    end;
    if not v_admin and not public._copre(v_utente, r.cap) then
      v_motivo := 'non è nelle tue zone';
    else
      v_motivo := case v_esiti ->> v_fonte
        when 'esclusa' then 'è esclusa dall''amministratore'
        when 'cliente' then 'è già un cliente'
        when 'aperta' then 'è già tra le opportunità aperte'
      end;
    end if;
    if v_motivo is not null then
      v_saltate := v_saltate || jsonb_build_object('nome', r.nome, 'motivo', v_motivo);
      continue;
    end if;
    v_id := public._crea_opportunita(r, v_agente, null, 'OpenStreetMap', v_import);
    update public.opportunita set fonte_id = v_fonte where id = v_id;
    if v_agente is not null then
      perform public._evento(v_id, 'Assegnata a ' || public._nome(v_agente));
    end if;
    v_esiti := v_esiti || jsonb_build_object(v_fonte, 'aperta'); -- se è scritta due volte
    v_ok := v_ok + 1;
  end loop;

  return jsonb_build_object('importazione_id', v_import, 'inserite', v_ok, 'saltate', v_saltate);
end
$$;

-- Scarta un'attività, o la rimette tra i risultati.
create or replace function public.scarta_candidato(p_fonte text, p_scarta boolean default true)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_ricerca();
  v_admin boolean := public.is_admin();
begin
  if coalesce(p_fonte, '') !~ '^[nwr][0-9]{1,15}$' then
    raise exception 'Attività non riconosciuta: ripeti la ricerca.' using errcode = '22023';
  end if;
  if p_scarta then
    insert into public.candidati_scartati (fonte, utente_id, per_tutti) values (p_fonte, v_utente, v_admin)
    on conflict (utente_id, fonte) do update set per_tutti = excluded.per_tutti;
  else
    delete from public.candidati_scartati s
    where s.fonte = p_fonte and ((s.utente_id = v_utente and not s.per_tutti) or (v_admin and s.per_tutti));
  end if;
end
$$;

revoke execute on function public._richiedi_ricerca() from public, anon, authenticated;
revoke execute on function public.controlla_candidati(jsonb), public.aggiungi_candidati(jsonb, uuid),
  public.scarta_candidato(text, boolean) from public, anon;
grant execute on function public.controlla_candidati(jsonb), public.aggiungi_candidati(jsonb, uuid),
  public.scarta_candidato(text, boolean) to authenticated;

commit;

-- Fa vedere subito le novità all'app.
notify pgrst, 'reload schema';
