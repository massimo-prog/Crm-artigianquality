-- =====================================================================
-- CRM rete commerciale Artigianquality - Prontuario: estratti vegetali e tartufo
--
-- Classica e Sette Chiese non hanno nitriti e nitrati aggiunti come
-- conservanti, ma contengono estratti di spinacio e di rosmarino, usati come
-- antiossidanti (risposta dell'azienda, 23/12/2026). Lo spinacio contiene
-- nitrati in natura: "senza nitriti e nitrati" non si può dire così.
-- Il tartufo della Galliani è quello di Cagli: la scheda non ha più dubbi.
--
-- Corregge solo le schede ancora come sono state inserite: quelle già
-- modificate o pubblicate dall'amministratore non si toccano. Le schede sui
-- nitriti restano in bozza finché la dicitura non è confermata.
-- =====================================================================
begin;

create temporary table nuove (vecchio_titolo text, titolo text, risposta text, approfondimento text, evita text, da_verificare text) on commit drop;

insert into nuove values
('Classica: che cosa la rende diversa', 'Classica: che cosa la rende diversa',
$t$Usiamo solo tre tagli: spalla, rifilatura di prosciutto e gola. La carne viene dalla Filiera Cura Natura, le spezie sono naturali, l'aglio è fresco e il sale è quello integrale di Cervia. Non aggiungiamo nitriti e nitrati come conservanti: usiamo estratti di spinacio e di rosmarino come antiossidanti.$t$,
$t$È la punta di diamante del catalogo, leggera e delicata al gusto.
La carne della filiera è ricca di Omega 3 e senza antibiotici nei 4 mesi prima della macellazione.
Senza nitriti e nitrati aggiunti sono solo la Classica e la Sette Chiese. Tutte le altre hanno nitrito di sodio.
Se chiedono dello spinacio, dillo subito: contiene nitrati in natura, come molte verdure.$t$,
$t$"Senza nitriti e nitrati" e basta: di' sempre "aggiunti", e nomina gli estratti.
"Senza conservanti" o "senza additivi".
"È l'unica in Italia": ce ne sono altre.
"Senza antibiotici" e basta: il catalogo dice nei 4 mesi prima della macellazione.
"Presidio Slow Food": risulta che l'azienda ne sia uscita nel 2021.$t$,
$t$1. Il consulente per le etichette conferma la frase "senza nitriti e nitrati aggiunti"? Per la Commissione europea un estratto vegetale usato per conservare o come antiossidante conta come additivo.
2. Gli estratti di spinacio e rosmarino sono scritti in etichetta? Nel catalogo 2026 non compaiono tra gli ingredienti.
3. Un rivenditore (Valsana) pubblica ingredienti con nitrito, E250, per una "Mortadella Artigianquality": di quale prodotto si tratta?
4. Confermi l'uscita dal Presidio Slow Food nel 2021?$t$),

('La Sincera (Felsineo), senza nitrito aggiunto', 'La Sincera (Felsineo), con estratti vegetali',
$t$È giusto dirlo: la strada è simile, tutte e due usano estratti vegetali invece del nitrito aggiunto. La differenza è nel resto: nella nostra Classica i tagli sono spalla, rifilatura di prosciutto e gola, e la insacchiamo in vescica naturale. Le assaggi vicine: il gusto è la differenza più facile da sentire.$t$,
null,
$t$"Noi siamo gli unici senza nitriti aggiunti."
"La loro ha gli estratti vegetali": li ha anche la nostra.$t$,
$t$Il consulente per le etichette conferma come parlare dei nitriti e degli estratti? Vedi la nota nella scheda "Classica: che cosa la rende diversa".$t$),

('I nitriti fanno male?', 'I nitriti fanno male?',
$t$È una domanda giusta. Il nitrito è un conservante permesso, con limiti europei abbassati nell'ottobre 2025, e serve a proteggere dal botulino. Se un cliente preferisce evitare quelli aggiunti, abbiamo la Classica e la Sette Chiese biologica: al loro posto ci sono estratti di spinacio e di rosmarino, e lo spinacio contiene nitrati in natura. Poi resta un salume: si mangia con gusto e con misura.$t$,
null,
$t$"Senza nitriti e nitrati" e basta: di' sempre "aggiunti".
"La nostra fa bene", "non è cancerogena", "le altre fanno venire il cancro": la valutazione dell'OMS riguarda tutte le carni lavorate e non distingue quelle senza nitriti aggiunti.$t$,
$t$Il consulente per le etichette conferma la frase "senza nitriti e nitrati aggiunti" per Classica e Sette Chiese? Vedi la nota nella scheda "Classica: che cosa la rende diversa".$t$),

('Senza nitriti è sicura?', 'Senza nitriti aggiunti è sicura?',
$t$È giusto chiederlo. È un prodotto cotto, da tenere in frigo e da consumare entro la data in etichetta. Scegliamo carne di alta qualità e abbiamo un nostro metodo di produzione per lavorare senza nitriti aggiunti. Se vuole i dettagli tecnici, la faccio chiamare da chi la produce.$t$,
null,
$t$Improvvisare su botulino, acidità o analisi.
"Lo spinacio fa da conservante": da noi è usato come antiossidante.$t$,
$t$Quali controlli o analisi fate sulla Classica e sulla Sette Chiese, e chi risponde alle domande tecniche? La qualità della carne e il metodo da soli non bastano come risposta a chi chiede della sicurezza.$t$),

('È meno rosa delle altre', 'È meno rosa delle altre',
$t$Il rosa acceso dei salumi cotti dipende soprattutto dal nitrito. Nella Classica e nella Sette Chiese non lo aggiungiamo, e il colore è più vicino a quello della carne cotta. È un buon argomento al banco: si vede subito che è diversa.$t$,
null, null,
$t$Confermi che Classica e Sette Chiese hanno davvero un colore meno rosa? I nitrati dello spinacio possono contribuire al rosa. Se il colore è simile alle altre, togli questa scheda.$t$),

('Da dove viene il tartufo?', 'Da dove viene il tartufo?',
$t$È tartufo nero di Cagli, nelle Marche: il 2,5% dell'impasto, ed è scritto tra gli ingredienti.$t$,
$t$È nella Galliani al Tartufo.$t$,
$t$"Tartufo di Norcia": lo dice una pagina del catalogo 2026, ma oggi usiamo quello di Cagli.$t$,
null);

-- Il momento dell'inserimento è lo stesso della prima riga in audit_log: se
-- "aggiornata_il" è diverso, qualcuno ha già salvato o pubblicato la scheda.
update public.prontuario p set
  titolo = n.titolo, risposta = n.risposta,
  approfondimento = coalesce(n.approfondimento, p.approfondimento),
  evita = coalesce(n.evita, p.evita),
  da_verificare = n.da_verificare, aggiornata_il = clock_timestamp()
from nuove n
where p.titolo = n.vecchio_titolo and not p.pubblicata
  and exists (
    select 1 from public.audit_log a
    where a.tabella = 'prontuario' and a.azione = 'INSERT' and a.record_id = p.id::text and a.istante = p.aggiornata_il
  );

commit;

-- Le schede dopo la correzione. "da rivedere": era già stata modificata a mano.
select titolo, case when risposta ilike '%aggiun%' or risposta ilike '%estratti%' or risposta ilike '%Cagli%' then 'aggiornata' else 'da rivedere' end as esito
from public.prontuario
where titolo in ('Classica: che cosa la rende diversa', 'La Sincera (Felsineo), con estratti vegetali', 'La Sincera (Felsineo), senza nitrito aggiunto',
  'I nitriti fanno male?', 'Senza nitriti aggiunti è sicura?', 'Senza nitriti è sicura?', 'È meno rosa delle altre', 'Da dove viene il tartufo?')
order by id;
