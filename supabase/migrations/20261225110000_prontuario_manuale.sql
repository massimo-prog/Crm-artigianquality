-- =====================================================================
-- CRM rete commerciale Artigianquality - Prontuario: dal manuale di vendita
--
-- Schede nuove e correzioni ricavate dal "Manuale di Vendita e Onboarding"
-- dell'azienda (25/12/2026). Le schede nuove nascono in bozza.
--
-- Dal manuale non è stato preso ciò che contraddice il catalogo 2026 (per
-- esempio "senza conservanti" per tutta la gamma), ciò che non ha una fonte
-- (fatturati dei gruppi) e i giudizi su altri produttori.
--
-- Non cambia le schede corrette a mano e si può eseguire più di una volta.
-- =====================================================================
begin;

-- Una scheda già inserita in passato non torna, nemmeno se è stata tolta o rinominata.
insert into public.prontuario (sezione, titolo, risposta, approfondimento, evita, fonti, da_verificare)
select v.* from (values

('punti_forti', 'Che cosa dire a ogni tipo di cliente',
$t$Parto da come lavora lei: chi entra qui che cosa cerca? Le faccio assaggiare quella che secondo me è più adatta.$t$,
$t$• Salumeria o gastronomia: "Le serve qualcosa che il suo cliente non trova al supermercato." Proponi Classica, poi Mora Mora.
• Macelleria: "Chi compra carne da lei guarda la materia prima: qui i tagli sono dichiarati, spalla, rifilatura di prosciutto e gola." Proponi Classica.
• Pizzeria e paninoteca: "La provi su una focaccia calda, insieme agli altri ingredienti." Proponi Simona o Galliani al pistacchio.
• Enoteca e ristorante: "Al calice, a cubetti o a fette, si racconta da sola." Proponi Galliani al Tartufo o Mora Mora.
• Negozio biologico: "È biologica certificata, e l'etichetta si legge in un attimo." Proponi Sette Chiese.
• Regali e feste: il pezzo da 1,2 kg, anche al tartufo.$t$,
$t$Proporla per i bambini o per chi ha problemi di salute: è un salume, e non abbiamo dati per consigliarlo.$t$,
$t$Manuale di vendita Artigianquality
Catalogo Artigianquality 2026$t$, null),

('punti_forti', 'La storia della mortadella in un minuto',
$t$A Bologna la mortadella è una cosa seria da secoli. Al Museo Archeologico c'è una stele romana con i maiali da una parte e il mortaio dall'altra. E il 24 ottobre 1661 il cardinale Farnese fece un bando con le regole per produrla, contro le imitazioni. Noi la facciamo ancora qui, in vescica naturale.$t$,
$t$Il nome: per alcuni viene da "mortarium", il mortaio in cui si pestava la carne; per altri da "myrtatum", la salsiccia romana al mirto.
Il 24 ottobre è il Mortadella Day: una buona occasione per proporre una degustazione in negozio.$t$,
$t$Raccontarla tutta: basta un episodio, poi si assaggia.
Far credere che il bando del 1661 riguardi la nostra azienda.$t$,
$t$Bologna Welcome | https://www.bolognawelcome.com/it/blog/salsamentari-bologna
Consorzio Mortadella Bologna | https://mortadellabologna.com/en/mortadella-bologna/
Manuale di vendita Artigianquality$t$, null),

('obiezioni', 'Ho già un''altra mortadella artigianale',
$t$Bene, allora il suo cliente la qualità la riconosce già. Le va bene come vendita e come margine? Se sì, non la tolga. Assaggiamole vicine: se la nostra le dà un gusto diverso o un cliente in più, la tiene accanto.$t$,
$t$Il confronto in quattro mosse, da fare insieme al cliente:
1. Ingredienti: quanto è lunga la lista? Ci sono zuccheri, aromi, conservanti?
2. Involucro e cottura: vescica naturale o sintetico?
3. Carne: i tagli sono dichiarati? Da dove viene?
4. Al banco: come tiene la fetta dopo qualche ora? Lascia liquido?
Chiedi anche chi la produce: un marchio può non avere un laboratorio suo. Noi la facciamo nel nostro, a Bologna.$t$,
$t$"Falso artigiano", "finto naturale" o altri giudizi su chi la produce.
Usare i conservanti come differenza se proponi Simona, Galliani, Mora Mora o Salame Rosa: hanno nitrito di sodio. Lo stesso per gli "aromi": sono nei loro ingredienti.$t$,
$t$Manuale di vendita Artigianquality
Catalogo Artigianquality 2026$t$, null),

('obiezioni', 'Quanto ci guadagno?',
$t$Facciamo il conto all'etto, è più semplice. Il prezzo al chilo diviso dieci è quanto le costa un etto. A quanto la venderebbe? La differenza è il suo margine, e lo confrontiamo con quella che ha oggi.$t$,
$t$Esempio con numeri inventati: se costa 16 €/kg, un etto costa 1,60 €. Venduto a 2,80 €, IVA esclusa, restano 1,20 €.
Chiedi quante fette butta al mattino: anche quelle sono un costo. Con 100 g al giorno a 16 €/kg, in 25 giorni sono 40 €.
Fagli provare la nostra per qualche giorno e guardate insieme quanto scarto fa.$t$,
$t$Promettere che non si ossida o che non fa scarto: fallo vedere con una prova.
Consigliare un prezzo di vendita: lo decide il negoziante.$t$,
$t$Manuale di vendita Artigianquality$t$, null),

('obiezioni', 'Non eravate Presidio Slow Food?',
$t$Sì, fino al 2021. Siamo grati a Slow Food, ci ha fatto conoscere a tante persone. Poi abbiamo scelto di andare avanti con il nostro nome: il laboratorio è a Bologna, e quello che facciamo si legge in etichetta e si sente all'assaggio.$t$,
$t$Oggi sul sito Slow Food il produttore indicato per la mortadella classica è Bonfatti, di Renazzo.
Se insistono sui motivi: "È stata una scelta dell'azienda, se vuole la metto in contatto con loro."$t$,
$t$Dire che Slow Food non fa controlli o che il marchio si compra: sono accuse, e servirebbero le prove.
Usare il logo o il nome del Presidio per vendere.$t$,
$t$BolognaToday, storia di Artigianquality | https://www.bolognatoday.it/cibo/dove-mangiare/storia-del-salumificio-artigianquality-di-bologna.html
Slow Food, Mortadella classica | https://www.fondazioneslowfood.com/it/presidi-slow-food/mortadella-classica/
Manuale di vendita Artigianquality$t$,
$t$Il manuale dà una risposta più dura: nessun controllo in sei anni e una percentuale sul fatturato. L'ho lasciata fuori, perché nell'articolo di BolognaToday la famiglia ringrazia Slow Food. Va bene questa versione? Se sì, svuota la nota e pubblica.$t$)

) v (sezione, titolo, risposta, approfondimento, evita, fonti, da_verificare)
where not exists (
  select 1 from public.audit_log a
  where a.tabella = 'prontuario' and a.dopo ->> 'titolo' = v.titolo
);

-- Assaggio: i passi del manuale. Solo se i testi sono ancora quelli inseriti all'inizio, anche se è già pubblicata.
update public.prontuario p set
  approfondimento = $t$• Tira fuori la mortadella dal frigo qualche minuto prima: fredda profuma meno.
• Fetta sottile ma non trasparente, senza pane.
• Prima falla annusare, poi assaggiare.
• Aspetta mezzo minuto e chiedi che cosa resta in bocca.
• Lascia che parli per primo il cliente, poi chiedi: "Un suo cliente che cosa direbbe?"
• Registra il campione nella scheda del cliente e fissa subito quando risentirlo.$t$,
  aggiornata_il = clock_timestamp()
where p.titolo = 'Come farla assaggiare'
  and exists (
    select 1 from public.audit_log a
    where a.tabella = 'prontuario' and a.azione = 'INSERT' and a.record_id = p.id::text
      and (a.dopo ->> 'risposta', a.dopo ->> 'approfondimento', a.dopo ->> 'evita') is not distinct from (p.risposta, p.approfondimento, p.evita)
  );

-- Bozze che il manuale completa. In audit_log le modifiche fatte dall'app hanno un utente, quelle dell'SQL Editor no.
create temporary table bozze on commit drop as
  select p.id from public.prontuario p
  where not p.pubblicata and not exists (
    select 1 from public.audit_log a
    where a.tabella = 'prontuario' and a.record_id = p.id::text and a.utente_id is not null
  );

-- L'uscita dal Presidio nel 2021 è confermata.
update public.prontuario p set
  evita = replace(p.evita, 'risulta che l''azienda ne sia uscita nel 2021', 'l''azienda ne è uscita nel 2021'),
  da_verificare = replace(p.da_verificare, E'\n4. Confermi l''uscita dal Presidio Slow Food nel 2021?', ''),
  aggiornata_il = clock_timestamp()
where p.id in (select id from bozze) and p.titolo = 'Classica: che cosa la rende diversa'
  and p.da_verificare like '%4. Confermi l''uscita dal Presidio%';

-- Il colore è confermato: resta la dicitura sui nitriti.
update public.prontuario p set
  risposta = $t$Sì, la Classica e la Sette Chiese sono di un rosa più tenue. Il rosa acceso dei salumi cotti dipende soprattutto dal nitrito, e in queste due non è aggiunto. Al banco è un vantaggio: si vede subito che è diversa.$t$,
  fonti = E'Manuale di vendita Artigianquality\nCatalogo Artigianquality 2026',
  da_verificare = $t$Hai scelto la frase "senza nitriti e nitrati aggiunti". Se il consulente per le etichette l'ha già confermata, svuota questa nota e pubblica.$t$,
  aggiornata_il = clock_timestamp()
where p.id in (select id from bozze) and p.titolo = 'È meno rosa delle altre'
  and p.da_verificare like 'Confermi che Classica e Sette Chiese%';

update public.prontuario p set
  approfondimento = p.approfondimento || E'\n• non indica da dove devono venire i suini',
  aggiornata_il = clock_timestamp()
where p.id in (select id from bozze) and p.titolo = 'Mortadella Bologna IGP, in generale'
  and p.approfondimento not like '%da dove devono venire i suini%';

commit;

-- Le schede del prontuario, in ordine di stato.
select titolo, case when pubblicata then 'pubblicata' when da_verificare is null then 'pronta da pubblicare' else 'da confermare' end as stato
from public.prontuario
order by pubblicata, da_verificare is not null, id;
