-- =====================================================================
-- CRM rete commerciale Artigianquality - Prontuario: Gloriosa IGP (Gianni Negrini)
--
-- Fonti consultate il 28/12/2026. Nasce in bozza.
--
-- Aggiunge soltanto, e si può eseguire più di una volta: se la scheda è già
-- stata inserita non torna, nemmeno se è stata tolta o rinominata.
-- =====================================================================
begin;

insert into public.prontuario (sezione, titolo, risposta, approfondimento, evita, fonti, da_verificare)
select v.* from (values

('confronti', 'Gloriosa IGP (Gianni Negrini)',
$t$La Gloriosa è una buona IGP in vescica, di un'azienda che lavora dal 1955. La nostra Classica ha una ricetta più essenziale: spalla, rifilatura di prosciutto e gola, senza trippino e senza zucchero. La facciamo a Bologna, in un laboratorio che fa solo mortadelle e salame rosa. Le assaggi vicine e senta la differenza.$t$,
$t$Che cos'è: la Mortadella Bologna IGP in vescica naturale di Gianni Negrini, azienda di Renazzo di Cento (Ferrara). Intera da 13 kg, mezza da circa 6,5 kg, e da 700 g in astuccio. C'è anche con pistacchio, al tartufo e in forma cilindrica.
Ingredienti, dal loro negozio online: carne di suino, trippino suino, sale, saccarosio (zucchero), aromi naturali, antiossidante ascorbato di sodio, spezie, conservante nitrito di sodio. Può contenere tracce di pistacchio.
Dove siamo più forti:
• Classica: tre tagli dichiarati, niente trippino, niente zucchero, niente nitrito di sodio tra gli ingredienti
• fatta a Bologna, da chi fa solo mortadelle e salame rosa: il loro catalogo ha anche prosciutti cotti, arrosti e salami
• gamma: biologica e Mora Romagnola, che tra le loro mortadelle a catalogo non ci sono
• formato intermedio da 7 kg intero, non a metà
Se il cliente dice che è fatta "solo con tagli nobili": alcuni rivenditori la descrivono così, ma l'etichetta elenca anche il trippino. Leggetela insieme.
Proponi: Classica. Se il cliente vuole per forza l'IGP, tenga la Gloriosa e affianchi la nostra.$t$,
$t$Usare come differenza la vescica naturale, il glutine, il lattosio o i polifosfati: siamo alla pari.
Dire che il trippino è uno scarto o che lo zucchero è irregolare: il disciplinare IGP ammette tutti e due.
Dire o far capire che la nostra è IGP.
Usare aromi o conservanti come differenza se proponi Simona o Galliani: li hanno anche loro.
"Senza nitriti" e basta per la Classica: di' "aggiunti", e nomina gli estratti di spinacio e rosmarino.$t$,
$t$Gianni Negrini, Gloriosa: ingredienti | https://www.gianninegrini.com/negozio/Mortadella-Gloriosa-Bologna-Igp-6-kg-met%C3%A0-s-v-p190808326
Gianni Negrini, Gloriosa: formati | https://www.gianninegrini.com/prodotti/mortadelle/gloriosa/
Gianni Negrini, catalogo aprile 2025 | https://www.gianninegrini.com/wp-content/uploads/2025/04/catalogo-gianni-negrini-salumi-04.2025.pdf
Casa Mamè, l'azienda e la Gloriosa | https://www.casamame.it/produttore/gianni-negrini/
Disciplinare Mortadella Bologna IGP, 2021 | https://mortadellabologna.com/wp-content/uploads/2021/11/Disciplinare_MORTADELLA_BOLOGNA_2021.pdf
Catalogo Artigianquality 2026$t$, null)

) v (sezione, titolo, risposta, approfondimento, evita, fonti, da_verificare)
where not exists (
  select 1 from public.audit_log a
  where a.tabella = 'prontuario' and a.dopo ->> 'titolo' = v.titolo
);

commit;

-- La scheda nuova: deve comparire una riga.
select titolo, case when pubblicata then 'pubblicata' when da_verificare is null then 'pronta da pubblicare' else 'da confermare' end as stato
from public.prontuario
where titolo = 'Gloriosa IGP (Gianni Negrini)';
