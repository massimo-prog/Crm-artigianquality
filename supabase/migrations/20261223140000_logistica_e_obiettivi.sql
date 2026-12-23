-- =====================================================================
-- CRM rete commerciale Artigianquality - Logistica, fatturato e obiettivi
--
--   * Nuovo ruolo "logistica": vede solo gli ordini già inviati. Non vede
--     bozze, opportunità, clienti, fatturato e provvigioni degli agenti.
--   * La logistica corregge un ordine inviato senza riaprirlo. Ogni
--     correzione resta nello storico dell'ordine, con chi l'ha fatta.
--   * "Spedito" vuol dire fatturato: si segna scrivendo il valore della
--     fattura, senza e con IVA. Nel fatturato dell'agente dell'ordine entra
--     l'imponibile (senza IVA), nel mese della data della fattura.
--   * L'amministratore dà a ogni agente un obiettivo mensile e uno annuo,
--     per anno. Ogni agente vede solo il proprio.
--
-- Si applica sopra le migrazioni precedenti senza toccare i dati esistenti
-- e si può eseguire anche più di una volta senza danni.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- Ruolo
-- ---------------------------------------------------------------------
-- Il valore nuovo si può usare solo dopo il "commit": qui si confronta come testo.
alter type public.ruolo_utente add value if not exists 'logistica';

create or replace function public.is_logistica()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profili p where p.id = auth.uid() and p.attivo and p.ruolo::text = 'logistica'
  )
$$;

-- Come prima, ma "anche agente" vale solo per gli amministratori.
create or replace function public.tg_profili_valida()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_capo public.profili;
begin
  new.email := lower(trim(new.email));
  new.nome := trim(new.nome);
  if new.ruolo <> 'amministratore' then
    new.anche_agente := false;
  end if;

  -- Chi smette di vendere non deve lasciare zone o legami in sospeso.
  if new.ruolo <> 'agente' and not new.anche_agente then
    if exists (select 1 from public.profili s where s.capo_agente_id = new.id) then
      raise exception '% ha dei sub-agenti: prima assegnali a un altro capo agente o rendili agenti diretti.', new.nome using errcode = '23514';
    end if;
    if exists (select 1 from public.zone_cap z where z.agente_id = new.id) then
      raise exception '% ha dei CAP assegnati: prima toglili dalla scheda Zone.', new.nome using errcode = '23514';
    end if;
    if new.capo_agente_id is not null then
      raise exception 'Solo un agente può essere sub-agente: prima imposta % come agente diretto.', new.nome using errcode = '23514';
    end if;
  end if;

  if new.capo_agente_id is not null then
    select * into v_capo from public.profili where id = new.capo_agente_id;
    if not found then
      raise exception 'Il capo agente indicato non esiste.' using errcode = '23503';
    end if;
    if v_capo.ruolo <> 'agente' and not v_capo.anche_agente then
      raise exception 'Il capo agente deve essere un agente.' using errcode = '23514';
    end if;
    if v_capo.capo_agente_id is not null then
      raise exception '% è a sua volta sub-agente: è previsto un solo livello.', v_capo.nome using errcode = '23514';
    end if;
    if exists (select 1 from public.profili s where s.capo_agente_id = new.id) then
      raise exception '% ha già dei sub-agenti e non può diventare sub-agente.', new.nome using errcode = '23514';
    end if;
  end if;

  -- L'amministratore non può togliersi da solo ruolo o accesso (evita di restare chiusi fuori).
  if tg_op = 'UPDATE' and old.id = auth.uid() then
    if new.ruolo <> old.ruolo or (old.attivo and not new.attivo) then
      raise exception 'Non puoi cambiare il tuo ruolo né disattivare il tuo account.' using errcode = '42501';
    end if;
  end if;

  return new;
end
$$;

-- ---------------------------------------------------------------------
-- Tabelle
-- ---------------------------------------------------------------------
alter table public.ordini
  add column if not exists fattura_imponibile numeric(12,2) check (fattura_imponibile > 0),
  add column if not exists fattura_totale numeric(12,2) check (fattura_totale >= fattura_imponibile),
  add column if not exists fattura_data date;
comment on column public.ordini.fattura_imponibile is 'Valore della fattura senza IVA: è quello che conta nel fatturato dell''agente.';
comment on column public.ordini.fattura_totale is 'Totale della fattura con IVA, copiato dalla fattura e non calcolato.';
comment on column public.ordini.fattura_data is 'Decide in quale mese e anno conta il fatturato.';
create index if not exists ordini_fatturato_idx on public.ordini (fattura_data, agente_id) where fattura_imponibile is not null;

create table if not exists public.obiettivi (
  id         bigint generated always as identity primary key,
  agente_id  uuid not null references public.profili (id) on delete cascade,
  anno       integer not null check (anno between 2020 and 2100),
  -- Lo stesso per ogni mese dell'anno. Nullo: nessun obiettivo.
  mensile    numeric(12,2) check (mensile > 0),
  annuale    numeric(12,2) check (annuale > 0),
  unique (agente_id, anno)
);
comment on table public.obiettivi is 'Obiettivi di fatturato (senza IVA) di ogni agente, per anno: uno mensile e uno annuo.';
create or replace trigger audit_obiettivi after insert or update or delete on public.obiettivi for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- Funzioni interne (non chiamabili dall'app)
-- ---------------------------------------------------------------------
create or replace function public._euro(p numeric)
returns text
language sql immutable set search_path = ''
as $$
  select translate(to_char(p, 'FM999,999,999,990.00'), ',.', '.,') || ' €'
$$;

create or replace function public._testo_fattura(p_imponibile numeric, p_totale numeric, p_data date)
returns text
language sql immutable set search_path = ''
as $$
  select public._euro(p_imponibile) || ' senza IVA, ' || public._euro(p_totale) || ' con IVA, fattura del ' || to_char(p_data, 'DD/MM/YYYY')
$$;

create or replace function public._testo_riga(r public.righe_ordine)
returns text
language sql immutable set search_path = ''
as $$
  select r.nome || ' ' || replace(trim_scale(r.peso_kg)::text, '.', ',') || ' kg, ' || r.pezzi || ' pz'
    || case when r.sconto > 0 then ', sconto ' || replace(trim_scale(r.sconto)::text, '.', ',') || '%' else '' end
    || coalesce(' (' || r.nota || ')', '')
$$;

create or replace function public._richiedi_logistica()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (public.is_logistica() or public.is_admin()) then
    raise exception 'Operazione riservata alla logistica e all''amministratore.' using errcode = '42501';
  end if;
end
$$;

-- L'ordine, bloccato, se chi è collegato può cambiarne il contenuto: agente e
-- amministratore finché è in bozza, la logistica quando è da spedire.
create or replace function public._ordine_modificabile(p_id bigint)
returns public.ordini
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini;
begin
  if not public.is_logistica() then
    return public._ordine_in_bozza(p_id);
  end if;
  select * into o from public.ordini where id = p_id for update;
  if not found or o.stato = 'bozza' then
    raise exception 'Questo ordine non è tra quelli da spedire: ricarica la pagina.' using errcode = '42501';
  end if;
  if o.stato <> 'inviato' then
    raise exception 'L''ordine è già spedito: per correggerlo annulla prima la spedizione.' using errcode = '42501';
  end if;
  -- Permette al trigger righe_ordine_bloccate di accettare la modifica, solo per
  -- questo ordine e solo fino alla fine di questa operazione.
  perform set_config('crm.correzione', p_id::text, true);
  return o;
end
$$;

-- ---------------------------------------------------------------------
-- Correzioni: le stesse operazioni della bozza, aperte alla logistica
-- ---------------------------------------------------------------------
create or replace function public.modifica_ordine(p_id bigint, p_sede bigint, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_modificabile(p_id);
begin
  if p_sede is distinct from o.sede_id then
    if not exists (select 1 from public.sedi_cliente s where s.id = p_sede and s.cliente_id = o.cliente_id) then
      raise exception 'La sede scelta non è di questo cliente.' using errcode = '22023';
    end if;
    update public.ordini set sede_id = p_sede, consegna = public._testo_sede(p_sede) where id = p_id;
  end if;
  update public.ordini set note = nullif(left(trim(p_note), 2000), '') where id = p_id;
end
$$;

create or replace function public.salva_riga(
  p_ordine bigint, p_riga bigint, p_prodotto bigint, p_pezzi integer, p_sconto numeric default 0,
  p_nota text default null
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_modificabile(p_ordine);
  p public.prodotti;
  r public.righe_ordine;
  v_sconto numeric(5,2);
  v_approvato numeric(5,2);
  v_tetto numeric;
  v_id bigint;
  v_nota text := nullif(left(trim(p_nota), 500), '');
begin
  if p_pezzi is null or p_pezzi < 1 or p_pezzi > 9999 then
    raise exception 'La quantità deve essere un numero di pezzi maggiore di zero.' using errcode = '22023';
  end if;
  if coalesce(p_sconto, 0) < 0 or coalesce(p_sconto, 0) > 100 then
    raise exception 'Lo sconto deve essere tra 0 e 100.' using errcode = '22023';
  end if;
  v_sconto := coalesce(p_sconto, 0);

  if p_riga is not null then
    select * into r from public.righe_ordine where id = p_riga and ordine_id = p_ordine;
    if not found then
      raise exception 'Questa riga non c''è più.' using errcode = '22023';
    end if;
  end if;

  -- Senza p_nota (app non ancora aggiornata) la nota già scritta resta; un testo vuoto la toglie.
  if p_nota is null then
    v_nota := r.nota;
  end if;

  -- Lo sconto lo approva l'amministratore: scrivendolo lui stesso, oppure con una
  -- richiesta. L'approvazione cade se cambia il prodotto o calano i pezzi.
  if public.is_admin() then
    v_approvato := v_sconto;
  elsif public.is_logistica() then
    -- La logistica corregge un ordine già accettato: lo sconto che c'era resta
    -- valido, ma oltre il tetto non può alzarlo.
    select tetto_sconto into v_tetto from public.config;
    if v_sconto > v_tetto and v_sconto > coalesce(r.sconto, 0) then
      raise exception 'Uno sconto oltre il % lo può dare solo l''amministratore.',
        replace(trim_scale(v_tetto)::text, '.', ',') || '%' using errcode = '42501';
    end if;
    v_approvato := r.sconto_approvato;
  elsif r.prodotto_id = p_prodotto and p_pezzi >= r.pezzi then
    v_approvato := r.sconto_approvato;
  end if;

  if r.prodotto_id is not distinct from p_prodotto and p_riga is not null then
    -- Stesso prodotto: resta il prezzo già copiato.
    update public.righe_ordine set pezzi = p_pezzi, sconto = v_sconto, sconto_approvato = v_approvato, nota = v_nota where id = p_riga;
    return p_riga;
  end if;

  select * into p from public.prodotti where id = p_prodotto and attivo;
  if not found then
    raise exception 'Scegli un prodotto del listino.' using errcode = '22023';
  end if;
  if p_riga is null then
    insert into public.righe_ordine (ordine_id, prodotto_id, nome, peso_kg, prezzo_kg, pezzi, sconto, sconto_approvato, nota)
    values (p_ordine, p.id, p.nome, p.peso_kg, p.prezzo_kg, p_pezzi, v_sconto, v_approvato, v_nota)
    returning id into v_id;
  else
    update public.righe_ordine set
      prodotto_id = p.id, nome = p.nome, peso_kg = p.peso_kg, prezzo_kg = p.prezzo_kg,
      pezzi = p_pezzi, sconto = v_sconto, sconto_approvato = v_approvato, nota = v_nota
    where id = p_riga returning id into v_id;
  end if;
  return v_id;
end
$$;

create or replace function public.togli_riga(p_ordine bigint, p_riga bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_modificabile(p_ordine);
begin
  if o.stato <> 'bozza' and not exists (select 1 from public.righe_ordine where ordine_id = o.id and id <> p_riga) then
    raise exception 'È l''unico prodotto dell''ordine: correggilo, oppure chiedi all''amministratore di riaprire l''ordine.' using errcode = '22023';
  end if;
  delete from public.righe_ordine where id = p_riga and ordine_id = o.id;
end
$$;

-- Le sedi tra cui la logistica può scegliere per un ordine da spedire (la
-- scheda del cliente non la vede).
create or replace function public.sedi_ordine(p_id bigint)
returns setof public.sedi_cliente
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public._richiedi_logistica();
  return query
  select s.* from public.sedi_cliente s join public.ordini o on o.cliente_id = s.cliente_id
  where o.id = p_id and o.stato = 'inviato' order by s.id;
end
$$;

-- Un ordine inviato non si modifica, nemmeno dall'editor SQL: fanno eccezione le
-- correzioni della logistica.
create or replace function public.tg_righe_ordine_bloccate()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_ordine bigint := case when tg_op = 'DELETE' then old.ordine_id else new.ordine_id end;
begin
  if exists (select 1 from public.ordini o where o.id = v_ordine and o.stato <> 'bozza')
     and current_setting('crm.correzione', true) is distinct from v_ordine::text then
    raise exception 'L''ordine è già stato inviato e non si modifica.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;

-- Storico delle correzioni: cosa c'era prima e cosa c'è adesso.
create or replace function public.tg_righe_ordine_correzioni()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_ordine bigint := case when tg_op = 'DELETE' then old.ordine_id else new.ordine_id end;
begin
  if not exists (select 1 from public.ordini o where o.id = v_ordine and o.stato <> 'bozza') then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform public._evento_ordine(v_ordine, 'Correzione: aggiunto ' || public._testo_riga(new));
  elsif tg_op = 'DELETE' then
    perform public._evento_ordine(v_ordine, 'Correzione: tolto ' || public._testo_riga(old));
  elsif public._testo_riga(old) <> public._testo_riga(new) then
    perform public._evento_ordine(v_ordine, 'Correzione: ' || public._testo_riga(new) || '. Prima: ' || public._testo_riga(old));
  end if;
  return null;
end
$$;
create or replace trigger righe_ordine_correzioni
  after insert or update or delete on public.righe_ordine
  for each row execute function public.tg_righe_ordine_correzioni();

create or replace function public.tg_ordini_correzioni()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.consegna is distinct from old.consegna then
    perform public._evento_ordine(new.id, 'Correzione: consegna a ' || coalesce(new.consegna, '-') || '. Prima: ' || coalesce(old.consegna, '-'));
  end if;
  if new.note is distinct from old.note then
    perform public._evento_ordine(new.id, 'Correzione delle note: ' || coalesce(new.note, 'nessuna') || '. Prima: ' || coalesce(old.note, 'nessuna'));
  end if;
  return null;
end
$$;
create or replace trigger ordini_correzioni
  after update of consegna, note on public.ordini
  for each row when (old.stato <> 'bozza' and new.stato <> 'bozza')
  execute function public.tg_ordini_correzioni();

-- ---------------------------------------------------------------------
-- Spedizione e fattura
-- ---------------------------------------------------------------------
-- Prima bastava segnare "spedito": ora serve il valore della fattura.
drop function if exists public.segna_spedito(bigint, boolean);

-- Segna l'ordine spedito e fatturato. Su un ordine già fatturato corregge il
-- valore o la data. Senza p_data vale oggi.
create or replace function public.registra_fattura(p_id bigint, p_imponibile numeric, p_totale numeric, p_data date default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini;
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_imponibile numeric := round(p_imponibile, 2);
  v_totale numeric := round(p_totale, 2);
  v_data date;
begin
  perform public._richiedi_logistica();
  select * into o from public.ordini where id = p_id for update;
  if not found or o.stato = 'bozza' then
    raise exception 'Questo ordine non è tra quelli da spedire: ricarica la pagina.' using errcode = '22023';
  end if;
  if v_imponibile is null or v_imponibile <= 0 or v_imponibile >= 100000000 then
    raise exception 'Scrivi il valore della fattura senza IVA, ad esempio 1.250,00.' using errcode = '22023';
  end if;
  if v_totale is null or v_totale >= 1000000000 then
    raise exception 'Scrivi anche il totale della fattura con IVA.' using errcode = '22023';
  end if;
  if v_totale < v_imponibile then
    raise exception 'Il totale con IVA non può essere più basso del valore senza IVA: controlla di non averli scambiati.' using errcode = '22023';
  end if;
  v_data := coalesce(p_data, o.fattura_data, v_oggi);
  if v_data > v_oggi then
    raise exception 'La data della fattura non può essere nel futuro.' using errcode = '22023';
  end if;
  if v_data < v_oggi - 366 then
    raise exception 'La data della fattura è di oltre un anno fa: controlla l''anno.' using errcode = '22023';
  end if;
  if o.stato = 'fatturato' and (o.fattura_imponibile, o.fattura_totale, o.fattura_data) is not distinct from (v_imponibile, v_totale, v_data) then
    return;
  end if;

  update public.ordini set
    stato = 'fatturato', spedito_il = coalesce(spedito_il, now()),
    fattura_imponibile = v_imponibile, fattura_totale = v_totale, fattura_data = v_data
  where id = p_id;
  if o.fattura_imponibile is null then
    perform public._evento_ordine(p_id, 'Spedito e fatturato: ' || public._testo_fattura(v_imponibile, v_totale, v_data));
  else
    perform public._evento_ordine(p_id, 'Fattura corretta: ' || public._testo_fattura(v_imponibile, v_totale, v_data)
      || '. Prima: ' || public._testo_fattura(o.fattura_imponibile, o.fattura_totale, o.fattura_data));
  end if;

  -- Un ordine fatturato non si riapre: una modifica ancora in attesa non serve più.
  update public.richieste set stato = 'rifiutata', decisa_il = now(),
    nota_decisione = 'Chiusa perché l''ordine è stato spedito. Eventuali correzioni sono nello storico dell''ordine.'
  where ordine_id = p_id and tipo::text = 'modifica_ordine' and stato = 'in_attesa';
end
$$;

-- Segnato per errore: l'ordine torna da spedire e il valore esce dal fatturato.
create or replace function public.annulla_spedizione(p_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini;
begin
  perform public._richiedi_logistica();
  select * into o from public.ordini where id = p_id for update;
  if not found or o.stato not in ('spedito', 'fatturato') then
    raise exception 'Lo stato dell''ordine è cambiato nel frattempo: ricarica la pagina.' using errcode = '22023';
  end if;
  update public.ordini set stato = 'inviato', spedito_il = null, fattura_imponibile = null, fattura_totale = null, fattura_data = null where id = p_id;
  perform public._evento_ordine(p_id, 'Spedizione annullata'
    || coalesce('. Prima: ' || public._testo_fattura(o.fattura_imponibile, o.fattura_totale, o.fattura_data), ''));
end
$$;

-- ---------------------------------------------------------------------
-- Fatturato e obiettivi
-- ---------------------------------------------------------------------
-- Obiettivi di un agente per un anno; vuoti tutti e due, si tolgono.
create or replace function public.salva_obiettivi(p_agente uuid, p_anno integer, p_mensile numeric, p_annuale numeric)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public._richiedi_admin();
  if p_anno is null or p_anno < 2020 or p_anno > 2100 then
    raise exception 'Scegli l''anno.' using errcode = '22023';
  end if;
  if round(p_mensile, 2) <= 0 or p_mensile >= 1000000000 or round(p_annuale, 2) <= 0 or p_annuale >= 1000000000 then
    raise exception 'Gli obiettivi devono essere importi maggiori di zero.' using errcode = '22023';
  end if;
  if p_mensile is null and p_annuale is null then
    delete from public.obiettivi where agente_id = p_agente and anno = p_anno;
    return;
  end if;
  perform public._richiedi_agente(p_agente);
  insert into public.obiettivi (agente_id, anno, mensile, annuale) values (p_agente, p_anno, p_mensile, p_annuale)
  on conflict (agente_id, anno) do update set mensile = excluded.mensile, annuale = excluded.annuale;
end
$$;

-- Fatturato del mese di p_mese e progressivo da gennaio alla fine di quel mese,
-- con gli obiettivi. L'amministratore vede tutti, un agente solo sé stesso.
create or replace function public.fatturato_agenti(p_mese date default null)
returns table (
  agente_id uuid, nome text, attivo boolean,
  mese numeric, anno numeric, obiettivo_mese numeric, obiettivo_anno numeric
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_mese date := date_trunc('month', coalesce(p_mese, (now() at time zone 'Europe/Rome')::date)::timestamp)::date;
  v_admin boolean := public.is_admin();
  v_utente uuid := public.uid_attivo();
begin
  return query
  select p.id, p.nome, p.attivo, f.mese, f.anno, b.mensile, b.annuale
  from public.profili p
  cross join lateral (
    select coalesce(sum(o.fattura_imponibile) filter (where o.fattura_data >= v_mese), 0) as mese,
           coalesce(sum(o.fattura_imponibile), 0) as anno
    from public.ordini o
    where o.agente_id = p.id and o.fattura_imponibile is not null
      and o.fattura_data >= date_trunc('year', v_mese::timestamp)::date
      and o.fattura_data < (v_mese + interval '1 month')::date
  ) f
  left join public.obiettivi b on b.agente_id = p.id and b.anno = extract(year from v_mese)::int
  where (v_admin or p.id = v_utente)
    -- Chi vende, più chi non vende più ma ha fatturato quest'anno.
    and (p.ruolo = 'agente' or p.anche_agente or f.anno > 0)
  order by p.attivo desc, p.nome, p.id;
end
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.obiettivi enable row level security;
drop policy if exists obiettivi_lettura on public.obiettivi;
create policy obiettivi_lettura on public.obiettivi for select to authenticated
  using ((select public.is_admin()) or agente_id = (select public.uid_attivo()));

-- La logistica vede gli ordini inviati, spediti e fatturati di tutti. Righe e
-- storico seguono l'ordine.
drop policy if exists ordini_logistica on public.ordini;
create policy ordini_logistica on public.ordini for select to authenticated
  using (stato <> 'bozza' and (select public.is_logistica()));

-- E le modifiche che gli agenti hanno chiesto su quegli ordini.
drop policy if exists richieste_logistica on public.richieste;
create policy richieste_logistica on public.richieste for select to authenticated
  using ((select public.is_logistica()) and tipo::text = 'modifica_ordine'
         and exists (select 1 from public.ordini o where o.id = ordine_id));

-- Il nome dell'agente di un ordine, per la logistica che non legge i profili.
create or replace function public._nome_per_logistica(p_agente uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select p.nome from public.profili p where p.id = p_agente and public.is_logistica()
$$;

-- Come prima, con la fattura e le modifiche in attesa. Vale la RLS di chi legge.
drop view if exists public.ordini_elenco;
create view public.ordini_elenco
with (security_invoker = true)
as
select
  o.*,
  coalesce(p.nome, public._nome_per_logistica(o.agente_id)) as agente_nome,
  coalesce(r.n, 0)::int as n_righe,
  coalesce(r.kg, 0) as kg,
  coalesce(r.totale, 0) as totale,
  coalesce(r.da_approvare, 0)::int as sconti_da_approvare,
  exists (
    select 1 from public.richieste q
    where q.ordine_id = o.id and q.tipo::text = 'modifica_ordine' and q.stato = 'in_attesa'
  ) as modifica_chiesta
from public.ordini o
left join public.profili p on p.id = o.agente_id
left join lateral (
  select count(*) as n, sum(x.pezzi * x.peso_kg) as kg, sum(x.imponibile) as totale,
         count(*) filter (where x.sconto > c.tetto_sconto and x.sconto > coalesce(x.sconto_approvato, 0)) as da_approvare
  from public.righe_ordine x cross join public.config c
  where x.ordine_id = o.id
) r on true;

-- ---------------------------------------------------------------------
-- Privilegi
-- ---------------------------------------------------------------------
revoke all on public.obiettivi, public.ordini_elenco from anon, authenticated;
grant select on public.obiettivi, public.ordini_elenco to authenticated;

revoke execute on function
  public._euro(numeric), public._testo_fattura(numeric, numeric, date), public._testo_riga(public.righe_ordine), public._richiedi_logistica(),
  public._ordine_modificabile(bigint), public.tg_righe_ordine_correzioni(), public.tg_ordini_correzioni()
from public, anon, authenticated;

do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'public.is_logistica()',
    'public._nome_per_logistica(uuid)',
    'public.sedi_ordine(bigint)',
    'public.registra_fattura(bigint, numeric, numeric, date)',
    'public.annulla_spedizione(bigint)',
    'public.salva_obiettivi(uuid, integer, numeric, numeric)',
    'public.fatturato_agenti(date)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

commit;

-- Fa vedere subito le novità all'app.
notify pgrst, 'reload schema';
