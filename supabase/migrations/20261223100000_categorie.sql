-- =====================================================================
-- CRM rete commerciale Artigianquality
-- Categorie delle opportunità gestite dall'amministratore dall'app, al
-- posto dell'elenco fisso (macelleria, salumeria, bottega, enoteca, altro).
-- Un agente a cui manca una categoria la chiede con una richiesta.
--
-- Le opportunità esistenti conservano la loro categoria. Si applica sopra
-- le migrazioni precedenti e si può eseguire più di una volta senza danni.
-- =====================================================================
begin;

-- Il valore nuovo si può usare solo dopo il "commit": qui sotto compare
-- soltanto dentro le funzioni plpgsql.
alter type public.tipo_richiesta add value if not exists 'categoria';

create table if not exists public.tipologie (
  nome       text primary key check (nome = trim(nome) and length(nome) between 1 and 40),
  attiva     boolean not null default true,
  creata_il  timestamptz not null default now()
);
comment on table public.tipologie is
  'Categorie delle opportunità. Una categoria tolta ma già usata resta qui con attiva = false.';
create unique index if not exists tipologie_nome_unico on public.tipologie (lower(nome));

insert into public.tipologie (nome) values
  ('macelleria'), ('salumeria'), ('bottega'), ('enoteca'), ('altro')
on conflict do nothing;

alter table public.opportunita drop constraint if exists opportunita_tipologia_check;
alter table public.opportunita drop constraint if exists opportunita_tipologia_fk;
alter table public.opportunita
  add constraint opportunita_tipologia_fk foreign key (tipologia) references public.tipologie (nome);

-- Come prima, ma la categoria si cerca nell'elenco (senza badare alle maiuscole).
create or replace function public._leggi_dati(p jsonb)
returns public.opportunita
language plpgsql stable set search_path = ''
as $$
declare
  r public.opportunita;
  v text;
begin
  r.nome := regexp_replace(trim(coalesce(p ->> 'nome', '')), '\s+', ' ', 'g');
  if r.nome = '' then
    raise exception 'Manca il nome dell''attività.' using errcode = '22023';
  end if;
  if length(r.nome) > 200 then
    raise exception 'Il nome dell''attività è troppo lungo.' using errcode = '22023';
  end if;

  v := trim(coalesce(p ->> 'cap', ''));
  if v !~ '^[0-9]{5}$' then
    raise exception 'Il CAP deve avere 5 cifre.' using errcode = '22023';
  end if;
  r.cap := v;

  -- Le categorie tolte restano valide per le opportunità che le hanno già.
  select t.nome into r.tipologia
  from public.tipologie t
  where lower(t.nome) = lower(regexp_replace(trim(coalesce(p ->> 'tipologia', '')), '\s+', ' ', 'g'));
  r.tipologia := coalesce(r.tipologia, 'altro');

  v := upper(trim(coalesce(p ->> 'provincia', '')));
  if v <> '' and v !~ '^[A-Z]{2}$' then
    raise exception 'La provincia va scritta con 2 lettere, ad esempio BO.' using errcode = '22023';
  end if;
  r.provincia := nullif(v, '');

  v := replace(trim(coalesce(p ->> 'valore_stimato', '')), ',', '.');
  if v <> '' and v !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' then
    raise exception 'Il valore stimato deve essere un numero, ad esempio 1500.' using errcode = '22023';
  end if;
  r.valore_stimato := nullif(v, '')::numeric;

  r.partita_iva := public._piva(p ->> 'partita_iva');
  r.indirizzo := nullif(left(trim(p ->> 'indirizzo'), 300), '');
  r.comune := nullif(left(trim(p ->> 'comune'), 100), '');
  r.referente := nullif(left(trim(p ->> 'referente'), 200), '');
  r.telefono := nullif(left(trim(p ->> 'telefono'), 60), '');
  r.email := nullif(left(lower(trim(p ->> 'email')), 200), '');
  r.note := nullif(left(trim(p ->> 'note'), 4000), '');
  return r;
end
$$;

create or replace function public.aggiungi_tipologia(p_nome text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_nome text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
  t public.tipologie;
begin
  perform public._richiedi_admin();
  if v_nome = '' then
    raise exception 'Scrivi il nome della categoria.' using errcode = '22023';
  end if;
  if length(v_nome) > 40 then
    raise exception 'Il nome della categoria è troppo lungo: al massimo 40 caratteri.' using errcode = '22023';
  end if;
  select * into t from public.tipologie where lower(nome) = lower(v_nome);
  if found then
    if t.attiva then
      raise exception 'La categoria % esiste già.', v_nome using errcode = '23505';
    end if;
    update public.tipologie set attiva = true where nome = t.nome; -- era stata tolta
    return t.nome;
  end if;
  insert into public.tipologie (nome) values (v_nome);
  return v_nome;
end
$$;

-- Toglie la categoria dall'elenco. Le opportunità che la usano la conservano.
create or replace function public.togli_tipologia(p_nome text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public._richiedi_admin();
  if p_nome = 'altro' then
    raise exception 'La categoria Altro serve sempre e non si toglie.' using errcode = '22023';
  end if;
  if exists (select 1 from public.opportunita o where o.tipologia = p_nome) then
    update public.tipologie set attiva = false where nome = p_nome;
  else
    delete from public.tipologie where nome = p_nome;
  end if;
end
$$;

create or replace function public.richiedi_categoria(p_nome text, p_motivo text default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  v_nome text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
  v_id bigint;
begin
  if v_nome = '' then
    raise exception 'Scrivi il nome della categoria.' using errcode = '22023';
  end if;
  if length(v_nome) > 40 then
    raise exception 'Il nome della categoria è troppo lungo: al massimo 40 caratteri.' using errcode = '22023';
  end if;
  if exists (select 1 from public.tipologie t where t.attiva and lower(t.nome) = lower(v_nome)) then
    raise exception 'La categoria % esiste già: la trovi nell''elenco.', v_nome using errcode = '23505';
  end if;
  if exists (select 1 from public.richieste q where q.richiedente_id = v_utente and q.tipo = 'categoria'
             and q.stato = 'in_attesa' and lower(q.dati ->> 'nome') = lower(v_nome)) then
    raise exception 'Hai già una richiesta in attesa per la categoria %.', v_nome using errcode = '23505';
  end if;
  insert into public.richieste (tipo, richiedente_id, dati, motivo)
  values ('categoria', v_utente, jsonb_build_object('nome', v_nome),
          coalesce(nullif(trim(p_motivo), ''), 'Categoria non presente nell''elenco'))
  returning id into v_id;
  return v_id;
end
$$;

-- Come nella fase 3, con in più le richieste di categoria.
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
  elsif p_approva and q.tipo = 'categoria' then
    -- Se nel frattempo è già stata aggiunta non c'è altro da fare.
    if not exists (select 1 from public.tipologie t where t.attiva and lower(t.nome) = lower(q.dati ->> 'nome')) then
      perform public.aggiungi_tipologia(q.dati ->> 'nome');
    end if;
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

create or replace trigger audit_tipologie
  after insert or update or delete on public.tipologie
  for each row execute function public.tg_audit();

alter table public.tipologie enable row level security;
drop policy if exists tipologie_lettura on public.tipologie;
create policy tipologie_lettura on public.tipologie for select to authenticated
  using ((select public.uid_attivo()) is not null);

revoke all on public.tipologie from anon, authenticated;
grant select on public.tipologie to authenticated;
revoke execute on function public._leggi_dati(jsonb) from public, anon, authenticated;
revoke execute on function public.aggiungi_tipologia(text), public.togli_tipologia(text), public.richiedi_categoria(text, text) from public, anon;
grant execute on function public.aggiungi_tipologia(text), public.togli_tipologia(text), public.richiedi_categoria(text, text) to authenticated;

commit;

-- Fa vedere subito la nuova tabella all'app.
notify pgrst, 'reload schema';
