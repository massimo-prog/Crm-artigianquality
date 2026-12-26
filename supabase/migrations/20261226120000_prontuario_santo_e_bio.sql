-- =====================================================================
-- CRM rete commerciale Artigianquality - Prontuario: La Santo, PrimaVera Bio e Pavanese
--
-- La Santo (Villani), PrimaVera Bio (Pedrazzoli) e Pavanese (Savigni). Fonti
-- consultate il 26/12/2026. Nascono in bozza. Il sito di Savigni mette la
-- Pavanese nella linea "Suino nazionale", non in quella biologica.
--
-- Si può eseguire più di una volta, anche dopo una versione precedente: una scheda già
-- inserita non torna, nemmeno se è stata tolta o rinominata.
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
Catalogo Artigianquality 2026$t$, null),

('confronti', 'Mortadella biologica PrimaVera Bio (Pedrazzoli)',
$t$Pedrazzoli lavora nel biologico da tanti anni, è un nome serio. La nostra Sette Chiese è biologica anche lei, e ha una ricetta più essenziale: spalla, rifilatura di prosciutto e gola, senza zucchero e senza nitriti e nitrati aggiunti. Usiamo estratti di spinacio e rosmarino come antiossidanti. Chi compra biologico legge l'etichetta: mettiamole vicine.$t$,
$t$Che cos'è: la mortadella biologica del Salumificio Pedrazzoli di San Giovanni del Dosso (Mantova), linea PrimaVera Bio. C'è affettata da 100 g, intera da circa 7 kg, a metà, e con pistacchio.
Ingredienti: carne di suino biologico, sale, zucchero di canna biologico, preparato di spezie biologiche, spezie biologiche, antiossidante acido ascorbico, conservante nitrito di sodio. In quella con pistacchio, pistacchio biologico 0,5%.
Dove siamo più forti:
• Sette Chiese: niente nitrito di sodio e niente zucchero tra gli ingredienti
• tagli dichiarati uno per uno: nella loro etichetta c'è "carne di suino biologico"
• sempre in vescica naturale, anche da 1,2 kg
• fatta a Bologna, da chi fa solo mortadelle e salame rosa
Un articolo del 2012 parla di vescica, spalla, prosciutto e trippa per la loro mortadella biologica: è vecchio, e la trippa oggi non è in etichetta. Non usarlo.
Proponi: Sette Chiese.$t$,
$t$Usare come differenza la qualità o l'origine della carne, il biologico, il glutine, il latte o i polifosfati: qui non c'è differenza da far valere. Si parla solo di ricetta ed etichetta, con rispetto.
"La loro non è un vero biologico": è certificata, e il nitrito di sodio nel biologico è ammesso.
"Senza nitriti" e basta per la Sette Chiese: di' "aggiunti", e nomina gli estratti.
Parlare del nitrito a memoria: il loro sito in inglese dice "senza nitriti e nitrati" per la linea, la scheda della mortadella lo elenca. Leggete insieme l'etichetta.$t$,
$t$Bottega Pedrazzoli, mortadella biologica 100 g | https://bottegapedrazzoli.it/products/mortadella-biologica-100-g
Bottega Pedrazzoli, con pistacchio | https://bottegapedrazzoli.it/products/mortadella-con-pistacchi-3-kg
Spaghetti & Mandolino, intera 7 kg | https://www.spaghettiemandolino.it/p783-mortadella-bologna-igp-bio-intera-senza-pistacchi-7kg
Pedrazzoli, linea biologica | https://www.salumificiopedrazzoli.it/en/the-organic-line/
Catalogo Artigianquality 2026$t$, null),

('confronti', 'Mortadella Pavanese (Savigni)',
$t$Savigni alleva i suoi animali sull'Appennino pistoiese e fa tanti prodotti, dalla carne fresca ai salumi. Noi facciamo solo mortadelle e salame rosa, a Bologna. La nostra Sette Chiese è biologica certificata, con tre tagli dichiarati, spalla, rifilatura di prosciutto e gola, senza zuccheri e senza nitriti e nitrati aggiunti. Le assaggi vicine.$t$,
$t$Che cos'è: la mortadella dell'azienda agricola Savigni di Pavana (Pistoia), da una ricetta di famiglia. Sul sito si vende la "mini", da circa 0,5 e 1 kg, nella linea "Suino nazionale", che non è quella biologica.
Ingredienti della mini (scheda tecnica 2026): carne di suino e grasso suino italiani, sale, zucchero, destrosio, spezie, aromi naturali, aroma, antiossidante E301, conservante E250 (nitrito di sodio).
Una scheda del 2020 della Pavanese indica 75% carne e 25% grasso, e tra le provenienze anche il suino "Sambucano BIO" e la Cinta Senese.
Dove siamo più forti:
• Sette Chiese: niente zucchero, destrosio, aromi o nitrito di sodio tra gli ingredienti
• tagli dichiarati: nella loro scheda c'è "carne di suino" e "grasso suino"
• specializzazione: solo mortadelle e salame rosa, a Bologna
• tre formati, fino a 13 kg, per il banco
Proponi: Sette Chiese a chi cerca il biologico, Mora Mora a chi cerca una razza italiana.$t$,
$t$Dire che Savigni non fa biologico: ha carni e salumi biologici.
Usare come differenza la carne italiana o l'allevamento: il loro è un punto di forza.
"Senza nitriti" e basta per la Sette Chiese: di' "aggiunti", e nomina gli estratti di spinacio e rosmarino.$t$,
$t$Savigni, mini mortadella Pavanese | https://savigni.com/products/mini-mortadella-pavanese-kg-20-80
Savigni, scheda tecnica 2026 | https://cdn.shopify.com/s/files/1/0679/6777/9113/files/ST_-_mini_mortadella_pavanese_rev._01.pdf
Savigni, scheda tecnica 2020 | https://cdn.shopify.com/s/files/1/0679/6777/9113/files/MORTADELLA_pavanese_1.pdf
Savigni, allevamento | https://savigni.com/en/pages/produzione
Catalogo Artigianquality 2026$t$, null)

) v (sezione, titolo, risposta, approfondimento, evita, fonti, da_verificare)
where not exists (
  select 1 from public.audit_log a
  where a.tabella = 'prontuario' and a.dopo ->> 'titolo' = v.titolo
);

-- La prima versione di questo file aveva una nota sulla Pavanese, ora chiarita.
update public.prontuario set da_verificare = null, aggiornata_il = clock_timestamp()
where titolo = 'Mortadella Pavanese (Savigni)' and da_verificare like 'Online non ho trovato una mortadella Savigni%';

-- La prima versione aveva due avvertenze diverse nella scheda Pedrazzoli.
update public.prontuario set
  evita = replace(replace(evita,
    $t$Usare come differenza il biologico, il glutine, il latte, i polifosfati o la carne italiana: siamo alla pari o lo dichiarano anche loro.$t$,
    $t$Usare come differenza la qualità o l'origine della carne, il biologico, il glutine, il latte o i polifosfati: qui non c'è differenza da far valere. Si parla solo di ricetta ed etichetta, con rispetto.$t$),
    $t$Fidarsi del loro sito in inglese: dice "senza nitriti e nitrati" per la linea, ma la scheda della mortadella elenca il nitrito. Leggete insieme l'etichetta.$t$,
    $t$Parlare del nitrito a memoria: il loro sito in inglese dice "senza nitriti e nitrati" per la linea, la scheda della mortadella lo elenca. Leggete insieme l'etichetta.$t$),
  aggiornata_il = clock_timestamp()
where titolo = 'Mortadella biologica PrimaVera Bio (Pedrazzoli)' and evita like '%o la carne italiana: siamo alla pari%';

commit;

-- Le schede nuove: devono comparire tre righe.
select titolo, case when pubblicata then 'pubblicata' when da_verificare is null then 'pronta da pubblicare' else 'da confermare' end as stato
from public.prontuario
where titolo in ('La Santo (Villani)', 'Mortadella biologica PrimaVera Bio (Pedrazzoli)', 'Mortadella Pavanese (Savigni)')
order by id;
