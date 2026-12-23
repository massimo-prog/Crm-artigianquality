-- =====================================================================
-- CRM rete commerciale Artigianquality
-- Una nota per ogni prodotto dell'ordine, con le indicazioni di
-- preparazione. Arriva all'ufficio ordini nell'email.
--
-- Prima di questo script conviene aggiornare la funzione invia-ordine: la
-- versione precedente manda l'ordine ma non scrive le note.
--
-- Si applica sopra le migrazioni precedenti senza toccare i dati esistenti
-- e si può eseguire anche più di una volta senza danni.
-- =====================================================================
begin;

alter table public.righe_ordine
  add column if not exists nota text check (length(nota) <= 500);
comment on column public.righe_ordine.nota is 'Indicazioni per la preparazione di questo prodotto.';

-- Cambia l'elenco dei parametri: la versione di prima va tolta, non affiancata.
drop function if exists public.salva_riga(bigint, bigint, bigint, integer, numeric);

-- Aggiunge una riga (p_riga nullo) o corregge quella indicata.
create or replace function public.salva_riga(
  p_ordine bigint, p_riga bigint, p_prodotto bigint, p_pezzi integer, p_sconto numeric default 0,
  p_nota text default null
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_in_bozza(p_ordine);
  p public.prodotti;
  r public.righe_ordine;
  v_sconto numeric(5,2);
  v_approvato numeric(5,2);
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

revoke execute on function public.salva_riga(bigint, bigint, bigint, integer, numeric, text) from public, anon;
grant execute on function public.salva_riga(bigint, bigint, bigint, integer, numeric, text) to authenticated;

-- Primo passo dell'invio: come prima, con la nota di ogni prodotto.
create or replace function public.prepara_invio(p_ordine bigint)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  o public.ordini := public._ordine_in_bozza(p_ordine);
  c public.config;
  a public.profili;
  v_righe jsonb;
  v_da_approvare int;
  v_totale numeric;
  v_kg numeric;
  v_oggetto text;
  v_contenuto jsonb;
  v_copia text;
  v_id bigint;
begin
  select * into c from public.config;
  if c.email_ufficio_ordini is null or c.email_mittente is null then
    raise exception 'Prima di inviare, l''amministratore deve scrivere in Impostazioni l''email dell''ufficio ordini e quella del mittente.' using errcode = '22023';
  end if;

  if public.is_admin() then
    -- Se invia l'amministratore, gli sconti sono approvati.
    update public.righe_ordine set sconto_approvato = sconto
    where ordine_id = p_ordine and sconto > c.tetto_sconto and sconto > coalesce(sconto_approvato, 0);
  end if;

  select jsonb_agg(jsonb_build_object('nome', r.nome, 'peso_kg', r.peso_kg, 'pezzi', r.pezzi, 'prezzo_kg', r.prezzo_kg,
                                      'sconto', r.sconto, 'imponibile', r.imponibile, 'nota', r.nota) order by r.id),
         count(*) filter (where r.sconto > c.tetto_sconto and r.sconto > coalesce(r.sconto_approvato, 0)),
         sum(r.imponibile), sum(r.pezzi * r.peso_kg)
  into v_righe, v_da_approvare, v_totale, v_kg
  from public.righe_ordine r where r.ordine_id = p_ordine;
  if v_righe is null then
    raise exception 'L''ordine è vuoto: aggiungi almeno una riga.' using errcode = '22023';
  end if;
  if v_da_approvare > 0 then
    raise exception 'C''è uno sconto oltre il %: serve l''approvazione dell''amministratore.',
      replace(trim_scale(c.tetto_sconto)::text, '.', ',') || '%' using errcode = '42501';
  end if;

  -- Un tentativo rimasto a metà (oltre 2 minuti): non si sa se l'email sia partita.
  update public.invii_ordine set esito = 'incerto', concluso_il = now()
  where ordine_id = p_ordine and esito = 'in_corso';

  select * into a from public.profili where id = o.agente_id;
  v_copia := case when a.attivo and lower(a.email) <> lower(c.email_ufficio_ordini) then a.email end;
  v_oggetto := case when o.n_invii > 0 then 'Ordine modificato' else 'Nuovo ordine' end
               || ' - ' || o.ragione_sociale || ' - ' || a.nome;
  v_contenuto := jsonb_build_object(
    'numero', o.id, 'modificato', o.n_invii > 0, 'cliente', o.ragione_sociale, 'partita_iva', o.partita_iva,
    'consegna', o.consegna, 'agente', a.nome, 'note', o.note,
    'data', to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY'),
    'righe', v_righe, 'kg', v_kg, 'totale', v_totale);

  insert into public.invii_ordine (ordine_id, autore_id, destinatario, copia, oggetto, contenuto)
  values (p_ordine, auth.uid(), c.email_ufficio_ordini, v_copia, v_oggetto, v_contenuto)
  returning id into v_id;

  return jsonb_build_object('invio', v_id, 'mittente', c.email_mittente, 'destinatario', c.email_ufficio_ordini,
    'copia', v_copia, 'oggetto', v_oggetto, 'contenuto', v_contenuto);
end
$$;

commit;

-- Fa vedere subito la nuova colonna all'app.
notify pgrst, 'reload schema';
