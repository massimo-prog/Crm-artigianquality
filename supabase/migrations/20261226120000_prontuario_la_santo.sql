-- =====================================================================
-- CRM rete commerciale Artigianquality - Prontuario: confronto con La Santo
--
-- Mortadella Bologna IGP "La Santo" di Villani. Fonti consultate il 26/12/2026.
-- Nasce in bozza. Aggiunge soltanto, e si può eseguire più di una volta: se la
-- scheda è stata tolta o rinominata non torna.
-- =====================================================================
begin;

insert into public.prontuario (sezione, titolo, risposta, approfondimento, evita, fonti, da_verificare)
select v.* from (values

('confronti', 'La Santo (Villani)',
$t$La Santo è una buona IGP di un'azienda storica, e affettata si trova anche al supermercato. La nostra Classica ha una ricetta più essenziale: spalla, rifilatura di prosciutto e gola, senza trippino e senza zucchero. La facciamo a Bologna, in un laboratorio che fa solo mortadelle e salame rosa. Le assaggi vicine e senta la differenza.$t$,
$t$Che cos'è: la Mortadella Bologna IGP di Villani, azienda di Castelnuovo Rangone (Modena). Intera è in vescica naturale, legata a mano, da mezzo chilo a circa 12 kg. C'è anche in vaschetta da 130 g.
Ingredienti: carne di suino, trippino di suino, sale, saccarosio (zucchero), spezie, aromi naturali, antiossidante ascorbato di sodio, conservante nitrito di sodio. Può contenere tracce di pistacchio.
Dove siamo più forti:
• Classica: tre tagli dichiarati, niente trippino, niente zucchero, niente nitrito di sodio tra gli ingredienti
• fatta a Bologna, da chi fa solo mortadelle e salame rosa
• gamma: biologica e Mora Romagnola
• al banco non si confronta con il prezzo della vaschetta al supermercato
Proponi: Classica. Se il cliente vuole per forza l'IGP, tenga La Santo e affianchi la nostra.$t$,
$t$Usare come differenza la vescica naturale, la legatura a mano, il glutine o il latte: siamo alla pari.
Dire che il trippino è uno scarto o che lo zucchero è irregolare: il disciplinare IGP ammette tutti e due.
Dire o far capire che la nostra è IGP.
Usare aromi o conservanti come differenza se proponi Simona o Galliani: li hanno anche loro.
"Senza nitriti" e basta per la Classica: di' "aggiunti", e nomina gli estratti di spinacio e rosmarino.$t$,
$t$Bottega Villani, La Santo affettata | https://bottegavillani.it/mortadella-bologna-igp-la-santo-affettata/
Carrefour, La Santo 130 g | https://www.carrefour.it/p/villani-mortadella-bologna-igp-la-santo-130-g/8002974026101.html
Vecchia Malga, La Santo in vescica | https://vecchiamalga.com/products/mortadella-bologna-igp-la-santo-vescica1kg
Valsana, La Santo intera | https://www.valsana.it/it/mortadella-di-bologna-igp-santo-78710.html
Disciplinare Mortadella Bologna IGP, 2021 | https://mortadellabologna.com/wp-content/uploads/2021/11/Disciplinare_MORTADELLA_BOLOGNA_2021.pdf
Catalogo Artigianquality 2026$t$, null)

) v (sezione, titolo, risposta, approfondimento, evita, fonti, da_verificare)
where not exists (
  select 1 from public.audit_log a
  where a.tabella = 'prontuario' and a.dopo ->> 'titolo' = v.titolo
);

commit;

-- La scheda nuova: deve comparire una riga.
select titolo, case when pubblicata then 'pubblicata' else 'pronta da pubblicare' end as stato
from public.prontuario where titolo = 'La Santo (Villani)';
