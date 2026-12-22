-- =====================================================================
-- CRM rete commerciale Artigianquality - Zone per città
-- Da eseguire una volta nell'SQL Editor (rieseguirlo non fa danni).
--   * Alessandria, Cesena, La Spezia e Verbania hanno più CAP: anche per
--     loro la zona è tutta la città, come per Bologna;
--   * Oristano (09170) e Gorizia (34170) non sono più confuse con Cagliari
--     e Trieste, che hanno le stesse prime tre cifre.
-- Le zone già assegnate restano agli stessi agenti.
-- =====================================================================
begin;

insert into public.cap_generici (cap, comune, provincia) values
  ('15100', 'Alessandria', 'AL'),
  ('47500', 'Cesena', 'FC'),
  ('19100', 'La Spezia', 'SP'),
  ('28900', 'Verbania', 'VB')
on conflict (cap) do nothing;

create or replace function public.cap_zona(p_cap text)
returns char(5)
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select g.cap from public.cap_generici g
     where g.cap = left(p_cap, 3) || '00' and p_cap not in ('09170', '34170')),
    p_cap
  )::char(5)
$$;

-- Chi aveva un CAP di via di queste città (es. 19121) ora ha tutta la città.
-- Il controllo si sospende per non perdere le zone degli agenti disattivati.
alter table public.zone_cap disable trigger zone_cap_valida;

insert into public.zone_cap (cap, agente_id, assegnato_da, assegnato_il)
select public.cap_zona(z.cap), z.agente_id, (array_agg(z.assegnato_da order by z.assegnato_il))[1], min(z.assegnato_il)
from public.zone_cap z
where public.cap_zona(z.cap) <> z.cap
group by 1, 2
on conflict (cap, agente_id) do nothing;

delete from public.zone_cap z where public.cap_zona(z.cap) <> z.cap;

alter table public.zone_cap enable trigger zone_cap_valida;

commit;
