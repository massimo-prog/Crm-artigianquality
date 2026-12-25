-- =====================================================================
-- CRM rete commerciale Artigianquality - Prontuario: altri cinque confronti
--
-- Zivieri, Opera (Franceschini), Due Torri (Alcisa), Bidinelli (BBS) e
-- La Sposa (Capitelli). Fonti consultate il 25/12/2026. Ogni scheda parte dai
-- punti in cui Artigianquality è più forte e dice quali non usare, perché il
-- concorrente è alla pari. Nascono in bozza.
--
-- Aggiunge soltanto, e si può eseguire più di una volta: una scheda già
-- inserita non torna, nemmeno se è stata tolta o rinominata.
-- =====================================================================
begin;

insert into public.prontuario (sezione, titolo, risposta, approfondimento, evita, fonti, da_verificare)
select v.* from (values

('confronti', 'Mortadella artigianale in vescica (Zivieri)',
$t$Zivieri è una macelleria che alleva e fa molti prodotti, dalla carne fresca ai salumi. Noi facciamo solo mortadelle e salame rosa, e su quello abbiamo più scelta: la Classica con i tre tagli dichiarati, la Sette Chiese biologica, e la Mora Mora fatta solo con carne di Mora Romagnola. Le assaggi vicine e scelga quella che manca al suo banco.$t$,
$t$Che cos'è: mortadella di filiera, insaccata e legata a mano in vescica naturale, da mezzo chilo a 14 kg. La fanno a Zola Predosa (Bologna).
Ingredienti trovati: carne dei suini degli allevamenti Zivieri, in prevalenza Mora Romagnola, sale di Cervia, aglio di Voghiera, pepe nero. Vengono da un articolo del 2020: l'etichetta completa non è online, quindi non sappiamo se ci sono conservanti.
Dove siamo più forti:
• specializzazione: solo mortadelle e salame rosa
• Mora Mora: solo Mora Romagnola, non "in prevalenza"
• tagli dichiarati nella Classica: spalla, rifilatura di prosciutto e gola
• gamma: biologica, pistacchio di Bronte, tartufo nero di Cagli
Proponi: Mora Mora se il cliente cerca la razza, Classica per tutti gli altri.$t$,
$t$Usare come differenza la vescica naturale, la legatura a mano, il sale di Cervia o la zona di Bologna: li hanno anche loro.
Dire che ha conservanti, o che non ne ha: leggete insieme l'etichetta.$t$,
$t$Premiata Salumeria Italiana 6/2020, Zivieri | https://www.pubblicitaitalia.com/food/prodotti/premiata-salumeria-italiana/2020/6/19328
Zivieri, il salumificio | https://www.zivieri.com/la-filiera/il-salumificio/
Catalogo Artigianquality 2026$t$, null),

('confronti', 'Opera (Franceschini)',
$t$La Opera è fatta bene, e chi la vende cerca già la qualità. La nostra Classica fa un passo in più: oltre a spalla e gola c'è la rifilatura di prosciutto, e non c'è nitrito di sodio tra gli ingredienti. In più abbiamo la biologica e quella di Mora Romagnola, per dare al suo banco qualcosa di diverso.$t$,
$t$Che cos'è: mortadella artigianale di Valsamoggia (Bologna), legata a mano in budello naturale, cotta lentamente. Pezzi da 1,2 a 30 kg. C'è anche con pistacchio e con tartufo.
Ingredienti: carne di suino italiano (spalla e gola), sale, pepe bianco e nero, aglio, antiossidante E301, conservante E250 (nitrito di sodio).
Dove siamo più forti:
• Classica: rifilatura di prosciutto nell'impasto, niente nitrito di sodio
• gamma: biologica e Mora Romagnola, che sul loro sito non ci sono
• prezzo: in una classifica del Gambero Rosso la Simona, che è la più economica del nostro listino, è alla pari con la Opera
Proponi: Classica nel confronto diretto, Simona se conta il prezzo.$t$,
$t$Usare come differenza trippino, polifosfati, budello naturale o carne italiana: sono alla pari o lo dichiarano anche loro.
Parlare di aromi se proponi Simona o Galliani: la Opera è dichiarata senza, le nostre hanno aromi naturali.
"Senza nitriti" e basta per la Classica: di' "aggiunti", e nomina gli estratti di spinacio e rosmarino.$t$,
$t$Mortadella Opera, sito ufficiale | https://www.mortadellaopera.com/mortadella-opera/
Bottega Cremonese, scheda Opera | https://www.bottegacremonese.it/en/salame-of-cremona/411-mezza-mortadella-opera-classica-3-kg-salumificio-franceschini.html
Affaritaliani, classifica Gambero Rosso, 08/04/2024 | https://www.affaritaliani.it/economia/ecco-la-migliore-mortazza-la-classifica-delle-mortadelle-di-maggior-qualita-910910.html
Catalogo Artigianquality 2026 e listino dal 01/12/2025$t$, null),

('confronti', 'Due Torri (Alcisa)',
$t$La Due Torri è un'IGP conosciuta, e si compra anche nella spesa online dei supermercati. Con la nostra lei ha qualcosa che il cliente non trova lì: un laboratorio di Bologna che fa solo questo, e una Classica con i tagli scritti uno per uno, spalla, rifilatura di prosciutto e gola.$t$,
$t$Che cos'è: Mortadella Bologna IGP in vescica naturale, cotta in stufa ad aria secca. C'è anche la "Due Torri Nazionale", da 3 kg: carne italiana, solo spalla e gola, in involucro di cellulosa.
Ingredienti della IGP: carne di suino, sale, pepe, aglio, antiossidante ascorbato di sodio, conservante nitrito di sodio. In quella con pistacchio, pistacchio 0,6%.
Dove siamo più forti:
• tagli dichiarati nella Classica: nella loro IGP c'è scritto "carne di suino"
• Classica: niente nitrito di sodio tra gli ingredienti
• sempre vescica naturale, mentre la loro Nazionale è in cellulosa
• pistacchio di Bronte nelle nostre: per la loro la provenienza non è indicata nella scheda che abbiamo trovato
• al banco non si confronta con il prezzo del supermercato
Proponi: Classica per distinguersi, Galliani o Simona al pistacchio se vende quella con pistacchio.$t$,
$t$"Dentro c'è il trippino", "ha i polifosfati" o "ha il lattosio": è dichiarata senza.
Dire che la IGP è in budello sintetico: è in vescica naturale.
Usare i conservanti come differenza se proponi Simona o Galliani: hanno nitrito di sodio anche loro.
"Senza nitriti" e basta per la Classica: di' "aggiunti", e nomina gli estratti di spinacio e rosmarino.$t$,
$t$Bucci, Alcisa Due Torri | https://bucci-srl.com/il-gusto-autentico-di-bologna/
La Casa del Formaggio, ingredienti | https://www.lacasadelformaggio.it/shop/salumi/173-mortadella-a-tranci.html
Everli, Due Torri con pistacchio | https://it.everli.com/it/p/prodotti/465789-due-torri-mortadella-gold-quality-con-pistacchio
CosìComodo, spesa online | https://www.cosicomodo.it/spesa-online/Salumi-da-banco/Alcisa-Mortadella-Due-Torri/p/UNICOMM_EMI_002115217001
Catalogo Artigianquality 2026$t$, null),

('confronti', 'Bidinelli (Salumificio BBS)',
$t$La Bidinelli è una buona mortadella reggiana. La nostra Classica ha una ricetta più essenziale: spalla, rifilatura di prosciutto e gola, senza trippino e senza destrosio, che è uno zucchero. Ed è fatta a Bologna, che per una mortadella si racconta da sola. Le tagli vicine e senta la differenza.$t$,
$t$Che cos'è: la mortadella del Salumificio BBS di Novellara (Reggio Emilia), su ricetta del salumificio Bidinelli, fondato nel 1949. Legata a mano. C'è classica, con pistacchio e con tartufo.
Ingredienti di quella con pistacchio: spalla di suino (80%), lardelli di gola, trippini di suino, sale marino, destrosio, aromi e spezie, antiossidante E301, conservante E250 (nitrito di sodio), pistacchio di Bronte DOP 1,5%.
Dove siamo più forti:
• Classica: tre tagli, niente trippino, niente destrosio, niente nitrito di sodio tra gli ingredienti
• sempre in vescica naturale: sul loro sito alcuni formati sono in cellulosa o in vescica ricostituita
• fatta a Bologna
• gamma: biologica e Mora Romagnola
Se citano la classifica del Gambero Rosso: la Bidinelli con pistacchio era seconda e la nostra Simona quarta. Riconoscilo e passa all'assaggio della Classica.$t$,
$t$Usare come differenza il pistacchio di Bronte, la carne italiana, la legatura a mano, il glutine o il lattosio: siamo alla pari.
Dire che il trippino è uno scarto: è un ingrediente della tradizione.
"Senza nitriti" e basta per la Classica: di' "aggiunti", e nomina gli estratti di spinacio e rosmarino.$t$,
$t$Salumificio BBS, Mortadella Bidinelli | https://www.salumificiobbs.com/mortadella-bidinelli/
Sirio Food Passion, Salumificio BBS | https://www.siriofoodpassion.it/our-companies/salami-factory-bbs/?lang=en
Affaritaliani, classifica Gambero Rosso, 08/04/2024 | https://www.affaritaliani.it/economia/ecco-la-migliore-mortazza-la-classifica-delle-mortadelle-di-maggior-qualita-910910.html
Catalogo Artigianquality 2026$t$, null),

('confronti', 'La Sposa (Capitelli)',
$t$La Sposa è molto premiata, e Capitelli è famoso per il prosciutto cotto. Noi facciamo solo mortadelle e salame rosa, a Bologna. Nella Classica usiamo spalla, rifilatura di prosciutto e gola, senza trippino, e la insacchiamo in vescica naturale. Se il suo cliente cerca la mortadella di Bologna, è questa che racconta la storia giusta.$t$,
$t$Che cos'è: la mortadella di Capitelli, di Borgonovo Val Tidone (Piacenza), nel tessuto di cotone nero. Pezzi da circa 10 kg, o 7 kg con pistacchio. Secondo il sito di Capitelli, che parla del 2023, la produce su sua ricetta un artigiano di Palazzo Pignano (Cremona).
Ingredienti: carne fresca di suino italiano (60% spalla, 20% trippino, 20% gola), sale, aromi e spezie naturali, E301 ed E250 (nitrito di sodio).
Dove siamo più forti:
• Classica: rifilatura di prosciutto al posto del trippino, niente nitrito di sodio tra gli ingredienti
• vescica naturale, non tessuto
• la facciamo noi, nel nostro laboratorio di Bologna
• formato da 1,2 kg, per chi vende poco o fa regali
• gamma: biologica e Mora Romagnola
Se citano i premi: era prima nella classifica del Gambero Rosso, dove la nostra Simona era quarta. Sono meritati: rispondi con l'assaggio della Classica.$t$,
$t$Sminuire i premi, o dire che il trippino è uno scarto.
"Non la fanno loro" come accusa: usa solo "la nostra la facciamo noi".
Dare per certi i conservanti: un rivenditore la descrive senza conservanti aggiunti. Leggete insieme l'etichetta.
"Senza nitriti" e basta per la Classica: di' "aggiunti", e nomina gli estratti di spinacio e rosmarino.$t$,
$t$Capitelli, La Sposa | https://cottocapitelli.com/prodotti/mortadella-capitelli/
Capitelli, tagli e produzione | https://cottocapitelli.com/mortadella-capitelli-migliore-gambero-rosso/
Affaritaliani, classifica Gambero Rosso, 08/04/2024 | https://www.affaritaliani.it/economia/ecco-la-migliore-mortazza-la-classifica-delle-mortadelle-di-maggior-qualita-910910.html
Gustarivo, scheda di un rivenditore | https://gustarivo.com/products/mortadella-la-sposa-capitelli
Catalogo Artigianquality 2026$t$, null)

) v (sezione, titolo, risposta, approfondimento, evita, fonti, da_verificare)
where not exists (
  select 1 from public.audit_log a
  where a.tabella = 'prontuario' and a.dopo ->> 'titolo' = v.titolo
);

commit;

-- Le schede del prontuario, in ordine di stato.
select titolo, case when pubblicata then 'pubblicata' when da_verificare is null then 'pronta da pubblicare' else 'da confermare' end as stato
from public.prontuario
order by pubblicata, da_verificare is not null, id;
