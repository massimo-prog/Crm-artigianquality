-- =====================================================================
-- CRM rete commerciale Artigianquality
-- Opportunità: al posto del valore stimato in euro, il volume stimato in
-- kg al mese.
--
-- Gli importi in euro già scritti non diventano kg: restano nella colonna
-- valore_stimato, che l'app non mostra e non modifica più.
-- Si applica sopra le migrazioni precedenti e si può eseguire più di una
-- volta senza danni.
-- =====================================================================
begin;

alter table public.opportunita
  add column if not exists volume_stimato_kg numeric(12,2) check (volume_stimato_kg >= 0);
comment on column public.opportunita.volume_stimato_kg is 'Volume stimato, in kg al mese.';
comment on column public.opportunita.valore_stimato is
  'Non più usata dal 23/12/2026: conserva gli importi in euro scritti prima. Vedi volume_stimato_kg.';

-- Le funzioni sono uguali a prima, con volume_stimato_kg al posto di valore_stimato.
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

  v := replace(trim(coalesce(p ->> 'volume_stimato_kg', '')), ',', '.');
  if v <> '' and v !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' then
    raise exception 'Il volume stimato deve essere un numero di kg, ad esempio 150.' using errcode = '22023';
  end if;
  r.volume_stimato_kg := nullif(v, '')::numeric;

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

create or replace function public._crea_opportunita(
  r public.opportunita, p_agente uuid, p_cliente bigint, p_provenienza text, p_importazione uuid
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  insert into public.opportunita (
    nome, tipologia, cap, indirizzo, comune, provincia, partita_iva, referente, telefono, email, note,
    volume_stimato_kg, stato, agente_id, assegnata_il, cliente_id, provenienza, importazione_id, creata_da
  ) values (
    r.nome, r.tipologia, r.cap, r.indirizzo, r.comune, r.provincia, r.partita_iva, r.referente, r.telefono, r.email, r.note,
    r.volume_stimato_kg,
    (case when p_agente is null then 'nuova' else 'assegnata' end)::public.stato_opportunita,
    p_agente, case when p_agente is not null then now() end,
    p_cliente, nullif(trim(p_provenienza), ''), p_importazione, auth.uid()
  )
  returning id into v_id;

  perform public._evento(v_id, case
    when p_importazione is not null then 'Importata' || coalesce(' da ' || nullif(trim(p_provenienza), ''), '')
    when p_agente is null then 'Inserita, libera per la zona'
    else 'Inserita e assegnata a ' || public._nome(p_agente)
  end);
  return v_id;
end
$$;

create or replace function public.inserisci_opportunita(
  p_dati jsonb,
  p_agente uuid default null,
  p_libera boolean default false,
  p_azione jsonb default null,
  p_conferma boolean default false,
  p_motivo text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_utente uuid := public._richiedi_utente();
  v_admin boolean := public.is_admin();
  r public.opportunita := public._leggi_dati(p_dati);
  d record;
  v_agente uuid;
  v_cliente bigint;
  v_id bigint;
  v_perche text;
begin
  perform public._blocca_doppioni();
  select * into d from public._cerca_doppione(r, null);

  if v_admin then
    if (d.o_opp is not null or d.o_cliente is not null) and not coalesce(p_conferma, false) then
      return jsonb_build_object('esito', 'doppione', 'messaggio',
        case when d.o_cliente is not null
          then r.nome || ' sembra già un cliente di ' || public._nome(d.o_agente) || '.'
          else r.nome || ' sembra già tra le opportunità aperte (' ||
               coalesce('di ' || public._nome(d.o_agente), 'libera') || ').'
        end);
    end if;
    if d.o_cliente is not null and r.partita_iva is not null then
      v_cliente := d.o_cliente;
    end if;
    -- Scelta dell'amministratore, altrimenti l'agente del cliente, altrimenti libera.
    v_agente := coalesce(p_agente, case when v_cliente is not null then d.o_agente end);
    if v_agente is not null then
      perform public._richiedi_agente(v_agente);
    end if;
  else
    if d.o_opp is not null and d.o_agente = v_utente then
      raise exception '% è già tra le tue opportunità.', r.nome using errcode = '23505';
    end if;
    if d.o_opp is not null and d.o_agente is null and public._copre(v_utente, d.o_cap) then
      raise exception '% è già tra le opportunità libere della tua zona: cercala lì e prendila.', r.nome using errcode = '23505';
    end if;

    if d.o_cliente is not null and d.o_agente = v_utente then
      v_cliente := d.o_cliente; -- un proprio cliente, anche fuori zona
    elsif d.o_opp is not null or d.o_cliente is not null then
      v_perche := 'risulta già seguita da un altro agente o già inserita in un''altra zona';
    elsif not public._copre(v_utente, r.cap) then
      v_perche := 'il CAP ' || r.cap || ' non è tra i tuoi';
    end if;

    if v_perche is not null then
      if nullif(trim(p_motivo), '') is null then
        return jsonb_build_object('esito', 'serve_richiesta', 'messaggio',
          'Per ' || r.nome || ' serve l''approvazione dell''amministratore: ' || v_perche || '.');
      end if;
      if exists (
        select 1 from public.richieste q
        where q.richiedente_id = v_utente and q.tipo = 'opportunita' and q.stato = 'in_attesa'
          and public._nome_semplice(q.dati ->> 'nome') = public._nome_semplice(r.nome)
          and q.dati ->> 'cap' = r.cap
      ) then
        raise exception 'Hai già una richiesta in attesa per %.', r.nome using errcode = '23505';
      end if;
      insert into public.richieste (tipo, richiedente_id, dati, motivo)
      values (
        'opportunita', v_utente,
        jsonb_strip_nulls(jsonb_build_object(
          'nome', r.nome, 'tipologia', r.tipologia, 'cap', r.cap, 'indirizzo', r.indirizzo, 'comune', r.comune,
          'provincia', r.provincia, 'partita_iva', r.partita_iva, 'referente', r.referente, 'telefono', r.telefono,
          'email', r.email, 'note', r.note, 'volume_stimato_kg', r.volume_stimato_kg::text, 'azione', p_azione,
          'perche', v_perche
        )),
        trim(p_motivo)
      )
      returning id into v_id;
      return jsonb_build_object('esito', 'richiesta', 'id', v_id);
    end if;

    v_agente := case when coalesce(p_libera, false) and v_cliente is null then null else v_utente end;
  end if;

  v_id := public._crea_opportunita(r, v_agente, v_cliente, null, null);
  if p_azione is not null then
    perform public._scrivi_azione(v_id, p_azione, v_utente);
  end if;
  return jsonb_build_object('esito', 'creata', 'id', v_id);
end
$$;

create or replace function public.modifica_opportunita(p_id bigint, p_dati jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.opportunita;
  r public.opportunita := public._leggi_dati(p_dati);
  d record;
begin
  perform public._blocca_doppioni();
  o := public._opportunita_mia(p_id);
  if o.stato in ('vinta', 'persa') then
    raise exception 'Questa opportunità è chiusa: non si modifica.' using errcode = '42501';
  end if;
  if not public.is_admin() then
    if r.cap <> o.cap and not public._copre(auth.uid(), r.cap) then
      raise exception 'Il CAP % non è tra i tuoi: chiedi all''amministratore di cambiarlo.', r.cap using errcode = '42501';
    end if;
    if r.partita_iva is distinct from o.partita_iva or r.nome <> o.nome or r.cap <> o.cap then
      select * into d from public._cerca_doppione(r, p_id);
      if d.o_opp is not null or (d.o_cliente is not null and d.o_agente <> auth.uid()) then
        raise exception 'Con questi dati % risulta già presente: chiedi all''amministratore.', r.nome using errcode = '23505';
      end if;
    end if;
  end if;
  update public.opportunita set
    nome = r.nome, tipologia = r.tipologia, cap = r.cap, indirizzo = r.indirizzo, comune = r.comune,
    provincia = r.provincia, partita_iva = r.partita_iva, referente = r.referente, telefono = r.telefono,
    email = r.email, note = r.note, volume_stimato_kg = r.volume_stimato_kg
  where id = p_id;
end
$$;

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

commit;

-- Fa vedere subito la nuova colonna all'app.
notify pgrst, 'reload schema';
