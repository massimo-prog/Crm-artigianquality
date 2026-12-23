-- =====================================================================
-- CRM rete commerciale Artigianquality
-- Richieste di ogni genere: oltre a zone, categorie, opportunità e ordini,
-- l'agente può chiedere uno sconto maggiore per un cliente o scrivere una
-- richiesta libera.
--
-- Sconto maggiore: se l'amministratore approva, gli ordini di quel cliente
-- fino a quella percentuale si inviano senza chiedere ogni volta
-- (clienti.sconto_max). Oltre, resta l'approvazione ordine per ordine.
--
-- Non cambia i dati esistenti e si può eseguire più di una volta.
-- =====================================================================
begin;

-- I valori nuovi si possono usare solo dopo il "commit": qui sotto compaiono
-- soltanto dentro le funzioni plpgsql.
alter type public.tipo_richiesta add value if not exists 'sconto_cliente';
alter type public.tipo_richiesta add value if not exists 'altro';

alter table public.clienti add column if not exists
  sconto_max numeric(5,2) check (sconto_max between 0 and 100);
comment on column public.clienti.sconto_max is
  'Sconto già approvato dall''amministratore per questo cliente, oltre il tetto. Vuoto: vale solo il tetto.';

-- Come prima, con la colonna nuova.
drop view if exists public.clienti_elenco;
create view public.clienti_elenco
with (security_invoker = true)
as
select c.*, p.nome as agente_nome, d.n_ordini, d.ultimo_ordine, d.ordine_medio, d.giorni_riacquisto
from public.clienti c
left join public.profili p on p.id = c.agente_id
left join lateral public._dati_ordini_cliente(c.id) d on true;
comment on view public.clienti_elenco is
  'Clienti con ultimo ordine, ordine medio (stimato, senza IVA) e giorni medi di riacquisto (dal secondo ordine).';
revoke all on public.clienti_elenco from anon, authenticated;
grant select on public.clienti_elenco to authenticated;

-- Una riga di bozza entro lo sconto approvato per il cliente nasce già
-- approvata: i controlli che c'erano (scheda, elenco, invio) restano uguali.
create or replace function public.tg_righe_ordine_sconto_cliente()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.sconto > coalesce(new.sconto_approvato, 0) and exists (
    select 1 from public.ordini o join public.clienti c on c.id = o.cliente_id
    where o.id = new.ordine_id and o.stato = 'bozza' and new.sconto <= c.sconto_max
  ) then
    new.sconto_approvato := new.sconto;
  end if;
  return new;
end
$$;
create or replace trigger righe_ordine_sconto_cliente
  before insert or update on public.righe_ordine
  for each row execute function public.tg_righe_ordine_sconto_cliente();

create or replace function public.richiedi_sconto_cliente(p_cliente bigint, p_sconto numeric, p_motivo text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  c public.clienti;
  v_sconto numeric := round(p_sconto, 2);
  v_tetto numeric;
  v_id bigint;
begin
  -- "for update": due richieste nello stesso istante non passano entrambe.
  select * into c from public.clienti where id = p_cliente and agente_id = v_utente for update;
  if not found then
    raise exception 'Questo cliente non è tuo.' using errcode = '42501';
  end if;
  if v_sconto is null or v_sconto <= 0 or v_sconto > 100 then
    raise exception 'Lo sconto deve essere tra 0 e 100.' using errcode = '22023';
  end if;
  if nullif(trim(p_motivo), '') is null then
    raise exception 'Scrivi il motivo della richiesta.' using errcode = '22023';
  end if;
  select greatest(tetto_sconto, c.sconto_max) into v_tetto from public.config;
  if v_sconto <= v_tetto then
    raise exception 'Per questo cliente puoi già fare sconti fino al %.',
      replace(trim_scale(v_tetto)::text, '.', ',') || '%' using errcode = '22023';
  end if;
  if exists (select 1 from public.richieste q
             where q.cliente_id = p_cliente and q.tipo = 'sconto_cliente' and q.stato = 'in_attesa') then
    raise exception 'C''è già una richiesta di sconto in attesa per questo cliente.' using errcode = '23505';
  end if;
  insert into public.richieste (tipo, richiedente_id, cliente_id, dati, motivo)
  values ('sconto_cliente', v_utente, p_cliente,
          jsonb_build_object('cliente', c.ragione_sociale, 'sconto', v_sconto), trim(p_motivo))
  returning id into v_id;
  return v_id;
end
$$;

-- Toglie lo sconto approvato: da qui in poi vale di nuovo il tetto. Le righe
-- già scritte nelle bozze restano approvate.
create or replace function public.togli_sconto_cliente(p_cliente bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public._richiedi_admin();
  update public.clienti set sconto_max = null where id = p_cliente;
end
$$;

-- Richiesta libera: un oggetto e il testo. L'amministratore risponde con la nota.
create or replace function public.richiedi_altro(p_oggetto text, p_motivo text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  v_oggetto text := regexp_replace(trim(coalesce(p_oggetto, '')), '\s+', ' ', 'g');
  v_id bigint;
begin
  if v_oggetto = '' then
    raise exception 'Scrivi cosa ti serve.' using errcode = '22023';
  end if;
  if length(v_oggetto) > 100 then
    raise exception 'L''oggetto è troppo lungo: al massimo 100 caratteri.' using errcode = '22023';
  end if;
  if nullif(trim(p_motivo), '') is null then
    raise exception 'Scrivi i dettagli della richiesta.' using errcode = '22023';
  end if;
  insert into public.richieste (tipo, richiedente_id, dati, motivo)
  values ('altro', v_utente, jsonb_build_object('oggetto', v_oggetto), trim(p_motivo))
  returning id into v_id;
  return v_id;
end
$$;

-- Come prima, ma una richiesta di sconto in attesa non blocca il cambio agente.
create or replace function public.richiedi_cambio_agente(p_cliente bigint, p_motivo text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  v_id bigint;
begin
  if not exists (select 1 from public.clienti c where c.id = p_cliente and c.agente_id = v_utente) then
    raise exception 'Questo cliente non è tuo.' using errcode = '42501';
  end if;
  if nullif(trim(p_motivo), '') is null then
    raise exception 'Scrivi il motivo della richiesta.' using errcode = '22023';
  end if;
  if exists (select 1 from public.richieste q where q.cliente_id = p_cliente and q.tipo = 'cambio_agente' and q.stato = 'in_attesa') then
    raise exception 'C''è già una richiesta di cambio agente in attesa per questo cliente.' using errcode = '23505';
  end if;
  insert into public.richieste (tipo, richiedente_id, cliente_id, motivo)
  values ('cambio_agente', v_utente, p_cliente, trim(p_motivo))
  returning id into v_id;
  return v_id;
end
$$;

-- Come prima, con in più lo sconto per un cliente e le richieste libere.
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
  v_sconto numeric;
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
  elsif p_approva and q.tipo = 'categoria' then
    -- Se nel frattempo è già stata aggiunta non c'è altro da fare.
    if not exists (select 1 from public.tipologie t where t.attiva and lower(t.nome) = lower(q.dati ->> 'nome')) then
      perform public.aggiungi_tipologia(q.dati ->> 'nome');
    end if;
  elsif p_approva and q.tipo = 'sconto_cliente' then
    v_sconto := (q.dati ->> 'sconto')::numeric;
    update public.clienti set sconto_max = v_sconto where id = q.cliente_id;
    -- Vale anche per le bozze già scritte.
    update public.righe_ordine w set sconto_approvato = w.sconto
    from public.ordini o, public.config c
    where o.id = w.ordine_id and o.cliente_id = q.cliente_id and o.stato = 'bozza'
      and w.sconto > c.tetto_sconto and w.sconto <= v_sconto and w.sconto > coalesce(w.sconto_approvato, 0);
  elsif p_approva and q.tipo = 'altro' then
    null; -- Niente da fare nel CRM: conta la risposta.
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

revoke execute on function public.tg_righe_ordine_sconto_cliente() from public, anon, authenticated;
revoke execute on function public.richiedi_sconto_cliente(bigint, numeric, text), public.togli_sconto_cliente(bigint),
  public.richiedi_altro(text, text) from public, anon;
grant execute on function public.richiedi_sconto_cliente(bigint, numeric, text), public.togli_sconto_cliente(bigint),
  public.richiedi_altro(text, text) to authenticated;

commit;

-- Fa vedere subito le novità all'app.
notify pgrst, 'reload schema';
