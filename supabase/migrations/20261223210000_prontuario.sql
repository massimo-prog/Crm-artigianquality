-- =====================================================================
-- CRM rete commerciale Artigianquality - Prontuario di vendita
--
-- Schede che l'agente consulta davanti al cliente: punti forti, confronti con
-- altre mortadelle e risposte alle obiezioni. Le scrive l'amministratore.
--
-- Una scheda nasce in bozza e gli agenti la vedono solo quando è pubblicata.
-- Finché ha una nota in "da_verificare" non si può pubblicare: gli agenti
-- ripetono queste frasi ai clienti, e alcune riguardano marchi di altri.
--
-- In fondo ci sono le prime schede, tutte in bozza. Si inseriscono solo se la
-- tabella è vuota, quindi eseguire di nuovo il file non tocca le correzioni.
-- =====================================================================
begin;

create table if not exists public.prontuario (
  id              bigint generated always as identity primary key,
  sezione         text not null check (sezione in ('punti_forti', 'confronti', 'obiezioni')),
  titolo          text not null check (length(titolo) between 1 and 160),
  -- La frase da dire al cliente.
  risposta        text not null check (length(risposta) between 1 and 2000),
  approfondimento text check (length(approfondimento) <= 4000),
  evita           text check (length(evita) <= 2000),
  -- Una per riga: "nome" oppure "nome | https://indirizzo".
  fonti           text check (length(fonti) <= 2000),
  -- Cosa resta da confermare. La vede solo l'amministratore.
  da_verificare   text check (length(da_verificare) <= 2000),
  pubblicata      boolean not null default false,
  aggiornata_il   timestamptz not null default now(),
  constraint prontuario_pubblicata_verificata check (not pubblicata or da_verificare is null)
);
comment on table public.prontuario is 'Prontuario di vendita per gli agenti. Si legge e si scrive solo con le funzioni.';

-- Nessun permesso diretto: gli agenti non devono leggere bozze e note.
alter table public.prontuario enable row level security;
revoke all on public.prontuario from anon, authenticated;

create or replace trigger audit_prontuario after insert or update or delete on public.prontuario
  for each row execute function public.tg_audit();

-- L'amministratore vede tutto, chi vende solo le schede pubblicate.
create or replace function public.prontuario_elenco()
returns setof public.prontuario
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public._richiedi_utente();
  return query
    select * from public.prontuario p
    where p.pubblicata or public.is_admin()
    order by p.id;
end
$$;

-- Crea (p_id nullo) o corregge una scheda.
create or replace function public.salva_scheda_prontuario(p_id bigint, p jsonb)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
  v_titolo text := trim(coalesce(p ->> 'titolo', ''));
  v_risposta text := trim(coalesce(p ->> 'risposta', ''));
  v_nota text := nullif(trim(p ->> 'da_verificare'), '');
  v_pubblicata boolean := coalesce((p ->> 'pubblicata')::boolean, false);
begin
  perform public._richiedi_admin();
  if v_titolo = '' then
    raise exception 'Scrivi il titolo della scheda.' using errcode = '22023';
  end if;
  if v_risposta = '' then
    raise exception 'Scrivi la risposta da dire al cliente.' using errcode = '22023';
  end if;
  if coalesce(p ->> 'sezione', '') not in ('punti_forti', 'confronti', 'obiezioni') then
    raise exception 'Scegli la sezione della scheda.' using errcode = '22023';
  end if;
  if length(v_titolo) > 160 or length(v_risposta) > 2000 or length(p ->> 'approfondimento') > 4000
     or length(p ->> 'evita') > 2000 or length(p ->> 'fonti') > 2000 or length(v_nota) > 2000 then
    raise exception 'Il testo è troppo lungo.' using errcode = '22023';
  end if;
  if v_pubblicata and v_nota is not null then
    raise exception 'C''è ancora qualcosa da confermare: svuota quella nota prima di pubblicare.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.prontuario (sezione, titolo, risposta, approfondimento, evita, fonti, da_verificare, pubblicata)
    values (p ->> 'sezione', v_titolo, v_risposta, nullif(trim(p ->> 'approfondimento'), ''), nullif(trim(p ->> 'evita'), ''),
            nullif(trim(p ->> 'fonti'), ''), v_nota, v_pubblicata)
    returning id into v_id;
  else
    update public.prontuario set
      sezione = p ->> 'sezione', titolo = v_titolo, risposta = v_risposta,
      approfondimento = nullif(trim(p ->> 'approfondimento'), ''), evita = nullif(trim(p ->> 'evita'), ''),
      fonti = nullif(trim(p ->> 'fonti'), ''), da_verificare = v_nota, pubblicata = v_pubblicata, aggiornata_il = now()
    where id = p_id returning id into v_id;
    if v_id is null then
      raise exception 'Questa scheda non esiste più.' using errcode = '22023';
    end if;
  end if;
  return v_id;
end
$$;

-- Pubblica le bozze senza niente da confermare. Restituisce quante.
create or replace function public.pubblica_prontuario()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  n integer;
begin
  perform public._richiedi_admin();
  update public.prontuario set pubblicata = true, aggiornata_il = now()
  where not pubblicata and da_verificare is null;
  get diagnostics n = row_count;
  return n;
end
$$;

create or replace function public.togli_scheda_prontuario(p_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public._richiedi_admin();
  delete from public.prontuario where id = p_id;
end
$$;

do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'public.prontuario_elenco()',
    'public.salva_scheda_prontuario(bigint, jsonb)',
    'public.pubblica_prontuario()',
    'public.togli_scheda_prontuario(bigint)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

-- ---------------------------------------------------------------------
-- Prime schede, in bozza. Fonti consultate il 23/12/2026.
-- ---------------------------------------------------------------------
insert into public.prontuario (sezione, titolo, risposta, approfondimento, evita, fonti, da_verificare)
select v.* from (values

-- Punti forti -----------------------------------------------------------
('punti_forti', 'Presentarsi in trenta secondi',
$t$Siamo un laboratorio di Bologna e facciamo solo mortadelle e salame rosa. Insacchiamo tutto in vescica naturale, in tre formati: 13, 7 e 1,2 kg. Abbiamo ricette diverse per clienti diversi, dalla Simona di tutti i giorni alla Mora Mora di razza Mora Romagnola. Che mortadella vende oggi?$t$,
$t$Chiudi sempre con una domanda: chi parla del proprio banco ti dice da solo cosa gli manca.
Tutti i prodotti del catalogo sono senza glutine e senza lattosio.$t$,
$t$"Siamo i migliori" o "siamo gli unici": non si può dimostrare, e il cliente lo sente dire da tutti.$t$,
'Catalogo Artigianquality 2026', null),

('punti_forti', 'Le domande da fare prima di proporre',
$t$Quale mortadella vende di più? Quanti chili alla settimana? I suoi clienti le chiedono mai qualcosa che oggi non ha?$t$,
$t$Con le risposte scegli una sola mortadella da proporre, al massimo due:
• vende tanto e guarda il prezzo: Simona
• cerca un gusto delicato: Galliani
• vuole distinguersi dal supermercato: Classica
• ha clienti attenti al biologico: Sette Chiese
• ha una clientela che cerca rarità: Mora Mora
• vende panini e aperitivi: pistacchio o tartufo
• vuole una novità al banco: Salame Rosa
I prezzi sono in Ordini, nel listino.$t$,
$t$Elencare tutte e nove le referenze: il cliente si perde e rimanda.$t$,
'Catalogo Artigianquality 2026', null),

('punti_forti', 'Come farla assaggiare',
$t$Prima di parlarne, assaggiamola. Se ha aperta la sua, tagliamole tutte e due: stessa fetta, stessa temperatura.$t$,
$t$• Tira fuori la mortadella dal frigo qualche minuto prima: fredda profuma meno.
• Fetta sottile, senza pane.
• Lascia che parli per primo il cliente, poi racconta tagli e lavorazione.
• Registra il campione nella scheda del cliente e fissa subito quando risentirlo.$t$,
$t$Criticare la mortadella che ha al banco: l'ha scelta lui.$t$,
null, null),

('punti_forti', 'Classica: che cosa la rende diversa',
$t$Usiamo solo spalla, rifilatura di prosciutto e gola. La carne viene dalla Filiera Cura Natura, le spezie sono naturali, l'aglio è fresco e il sale è quello integrale di Cervia. Ed è fatta senza nitriti e nitrati.$t$,
$t$È la punta di diamante del catalogo, leggera e delicata al gusto.
Ingredienti a catalogo: spalla, rifilatura di prosciutto e grasso di gola, spezie naturali e sale, antiossidante ascorbato di sodio.
La carne della filiera è ricca di Omega 3 e senza antibiotici nei 4 mesi prima della macellazione.
Non contengono nitriti, secondo il catalogo, solo la Classica e la Sette Chiese. Tutte le altre hanno nitrito di sodio.$t$,
$t$"È l'unica senza conservanti in Italia": ce ne sono altre.
"Senza antibiotici" e basta: il catalogo dice nei 4 mesi prima della macellazione.
"Presidio Slow Food": risulta che l'azienda ne sia uscita nel 2021.$t$,
$t$Catalogo Artigianquality 2026
BolognaToday, storia di Artigianquality | https://www.bolognatoday.it/cibo/dove-mangiare/storia-del-salumificio-artigianquality-di-bologna.html
Styleconomy, 22/11/2025 | https://styleconomy.com/gastronomia-e-foodie/eventi-e-protagonisti/simona-scapin-la-signora-della-mortadella-italiana-senza-conservanti/
Il Fatto Alimentare, nitriti vegetali | https://ilfattoalimentare.it/nitriti-vegetali-etichette.html$t$,
$t$1. Nell'impasto ci sono spinaci o altri estratti vegetali? Un articolo del 22/11/2025 dice che spinaci e rosmarino in polvere sostituiscono nitriti e nitrati, ma il catalogo non li elenca. Se ci sono e servono a conservare, per la Commissione europea contano come additivo e "senza nitriti e nitrati" può essere contestato: fai controllare la frase al consulente per l'etichettatura.
2. Un rivenditore (Valsana) pubblica ingredienti con nitrito, E250, per una "Mortadella Artigianquality": di quale prodotto si tratta?
3. Confermi l'uscita dal Presidio Slow Food nel 2021?$t$),

-- Confronti -------------------------------------------------------------
('confronti', 'Come si fa un confronto',
$t$Le propongo di leggere insieme le due etichette: che tagli ci sono, se c'è trippino, quali aromi e conservanti, e in che cosa è insaccata. Poi assaggiamo e decide lei.$t$,
$t$Le quattro cose da guardare:
1. Carne: solo "carne di suino" o anche "trippino" (stomaco di suino, ammesso e tradizionale)
2. Aromi e zuccheri aggiunti
3. Conservanti
4. Involucro: vescica o cotenna naturale, oppure sintetico
Le ricette cambiano: vale sempre l'etichetta che ha in mano il cliente, non questa scheda.$t$,
$t$Dire che un concorrente è scadente, finto o dannoso.
Mandare confronti per iscritto, su volantini o sui social: la pubblicità comparativa ha regole precise, ancora più strette per i prodotti IGP. Queste schede servono per rispondere a voce.$t$,
$t$Diritto.it, regole sulla pubblicità comparativa | https://www.diritto.it/la-disciplina-della-pubblicita-ingannevole-e-di-quella-comparativa-il-decreto-legislativo-n-145-del-2007/$t$, null),

('confronti', 'Mortadella Bologna IGP, in generale',
$t$L'IGP è una garanzia seria: dice che la mortadella rispetta un disciplinare. Dentro quelle regole però ci sono prodotti molto diversi, perché la zona comprende otto territori, dal Piemonte al Lazio, e l'involucro può essere naturale o sintetico. La nostra non è IGP: la facciamo a Bologna, sempre in vescica naturale, e le racconto esattamente che cosa c'è dentro.$t$,
$t$Il disciplinare IGP:
• zona: Emilia-Romagna, Piemonte, Lombardia, Veneto, provincia di Trento, Toscana, Marche, Lazio
• ammette, senza obbligo, stomaci suini, aromi naturali e fino allo 0,5% di zucchero
• vieta la carne separata meccanicamente e gli aromi di affumicatura
• chiede almeno 70 °C al cuore$t$,
$t$Chiamare le nostre "Mortadella Bologna": è un nome protetto.
"L'IGP non vale niente" o "usano scarti": è falso, e il disciplinare vieta la carne separata meccanicamente.$t$,
$t$Disciplinare Mortadella Bologna IGP, 2021 | https://mortadellabologna.com/wp-content/uploads/2021/11/Disciplinare_MORTADELLA_BOLOGNA_2021.pdf
Catalogo Artigianquality 2026$t$,
$t$1. Confermi che nessuna delle vostre mortadelle è certificata IGP? Il catalogo non ne parla.
2. Nel listino c'è "Mortadella Galliani Tradizione Bologna": "Mortadella Bologna" è un nome protetto, quindi conviene chiedere al consulente se quel nome va bene.$t$),

('confronti', 'Favola (Palmieri)',
$t$È una mortadella molto conosciuta e ha una sua idea precisa: si cuoce dentro la cotenna. La nostra segue un'altra strada, la vescica naturale, e nella Classica trova solo spalla, rifilatura di prosciutto e gola. Se la Favola le funziona la tenga: le propongo di affiancarne una diversa, per dare una scelta in più al banco.$t$,
$t$Ingredienti della Favola: carne di suino, trippino di suino, sale, miele, aromi naturali, pepe, spezie, ascorbato di sodio, nitrito di sodio.
Involucro: cotenna naturale, cucita e legata a mano, con marchio a fuoco.
Il produttore dichiara suino italiano, senza glutine e senza lattosio: su questi punti siamo pari, non usarli come differenza.
Proponi: Classica, se cerca un prodotto da raccontare; Galliani, se vuole un gusto delicato.$t$,
$t$Dire che è industriale o che il trippino è uno scarto: è un ingrediente della tradizione, ammesso anche dal Presidio Slow Food.
Usare i conservanti come differenza se stai proponendo Simona o Galliani: anche le nostre hanno nitrito di sodio.$t$,
$t$Palmieri, pagina ufficiale | https://palmierisalumi.it/mortadella-favola/
Parmacora, ingredienti | https://parmacora.it/prodotto/palmieri-mortadella-favola-in-cotenna-senza-pistacchi/
Open Food Facts, etichetta | https://it.openfoodfacts.org/product/8011198109101/mortadella-favola-palmieri
Catalogo Artigianquality 2026$t$, null),

('confronti', 'La Blu (Felsineo)',
$t$La Blu è una Mortadella Bologna IGP, con una ricetta pulita. La differenza che può raccontare al banco sono i tagli: nella nostra Classica ci sono solo spalla, rifilatura di prosciutto e gola, e la insacchiamo in vescica naturale.$t$,
$t$Ingredienti de La Blu: carne di suino, trippino di suino, sale, pepe, aglio, ascorbato di sodio, nitrito di sodio.
Il produttore dichiara: solo aromi naturali, senza glutine, senza latte, senza zuccheri, glutammato e polifosfati aggiunti.
Proponi: Classica per distinguersi, Simona se il confronto è sul prezzo.$t$,
$t$"La loro ha il glutammato" o "ha i polifosfati": il produttore dichiara il contrario.$t$,
$t$Felsineo, La Blu 500 g | https://www.felsineo.com/en/product/la-blu-500g/
Catalogo Artigianquality 2026$t$, null),

('confronti', 'La Sincera (Felsineo), senza nitrito aggiunto',
$t$È giusto dirlo: non siamo gli unici a lavorare senza nitrito aggiunto. La Sincera usa estratti vegetali. Nella nostra Classica trova spalla, rifilatura di prosciutto e gola, spezie e sale di Cervia. Le assaggi vicine: il gusto è la differenza più facile da sentire.$t$,
$t$Ingredienti de La Sincera in vaschetta: carne di suino (circa 88,5%), sale, estratti naturali di sedano, carota e mirtillo, pistacchi (0,5%), aglio, estratto di rosmarino. Allergeni: sedano e frutta a guscio.
Gli ingredienti vengono da Open Food Facts, compilato da volontari: controlla l'etichetta.$t$,
$t$"Noi siamo gli unici senza nitriti."$t$,
$t$Open Food Facts, La Sincera 90 g | https://world.openfoodfacts.org/product/8007612246163
Catalogo Artigianquality 2026$t$,
$t$Questa risposta regge solo se nella Classica non ci sono estratti vegetali con la stessa funzione: vedi la nota nella scheda "Classica: che cosa la rende diversa".$t$),

('confronti', 'Bonfatti, Mortadella Classica Presidio Slow Food',
$t$È una mortadella artigianale seria, e chi la vende conosce già il valore di un prodotto così. Ha in comune con noi la vescica naturale e le spezie. Le nostre sono fatte a Bologna e coprono più fasce, dalla Simona alla biologica: può tenere la sua e aggiungere quella che le manca.$t$,
$t$Ingredienti dichiarati da un rivenditore: suino pesante italiano da spalla, gola e trippini, circa 70% magro e 30% grasso; sale, pepe, macis, coriandolo, aglio; nitrito di sodio e ascorbato di sodio.
Sul sito Slow Food è l'unico produttore indicato per il Presidio della mortadella classica.
È il confronto più vicino a noi: punta sulla gamma e sull'assaggio, non sulla parola "artigianale".$t$,
$t$Dire che anche noi siamo Presidio Slow Food.$t$,
$t$Slow Food, Mortadella classica | https://www.fondazioneslowfood.com/it/presidi-slow-food/mortadella-classica/
Gianni Negrini, scheda Bonfatti | https://www.gianninegrini.com/bonfatti/prodotti/mortadella-classica/
Catalogo Artigianquality 2026$t$, null),

('confronti', 'Marche da supermercato (Negroni, Fiorucci)',
$t$Quella il suo cliente la trova anche al supermercato: sul prezzo è una gara difficile per qualsiasi bottega. Una mortadella di laboratorio in vescica naturale le dà qualcosa che lì di solito non c'è, e un motivo per tornare da lei.$t$,
$t$Esempi di etichette:
• Negroni Mortadella Bologna IGP, 100 g: carne di suino (UE), trippino di suino, sale, aromi naturali, ascorbato di sodio, spezie, nitrito di sodio. Dichiarata senza glutammato aggiunto.
• Fiorucci Mortadella Bologna IGP con pistacchio, 7,5 kg: carne di suino, trippino, sale, pistacchi 0,5%, pepe, aromi naturali, ascorbato di sodio, nitrito di sodio.
Proponi: Simona per un prezzo d'ingresso, Classica per distinguersi.$t$,
$t$"Dentro c'è di tutto" o "è carne separata meccanicamente": nell'IGP è vietata.$t$,
$t$Carrefour, Negroni 100 g | https://www.carrefour.it/p/negroni-mortadella-bologna-igp-100-g-/8028257011473.html
Formalactis, Fiorucci 7,5 kg | https://formalactis.com/it/salumi-interi/mortadelle/mortadella-bologna-igp-fiorucci-75-kg-con-pist
Disciplinare Mortadella Bologna IGP, 2021 | https://mortadellabologna.com/wp-content/uploads/2021/11/Disciplinare_MORTADELLA_BOLOGNA_2021.pdf$t$, null),

-- Obiezioni -------------------------------------------------------------
('obiezioni', 'Costa troppo',
$t$Capisco. Rispetto a che cosa, se posso chiedere? Facciamo il conto all'etto: ogni euro in più al chilo sono dieci centesimi all'etto. Se la differenza è di 4 euro al chilo, su un etto sono 40 centesimi. Secondo lei il suo cliente li spende per una mortadella che si ricorda?$t$,
$t$• Fatti dire con quale prodotto confronta: spesso sono due categorie diverse.
• Se il prezzo resta il problema, passa alla Simona, che ha il prezzo più basso del listino.
• Proponi una prova piccola invece di uno sconto.$t$,
$t$Scendere di prezzo alla prima obiezione: fa pensare che il prezzo giusto fosse un altro.$t$,
'Listino Artigianquality, valido dal 01/12/2025', null),

('obiezioni', 'Mi fa uno sconto?',
$t$Vediamo insieme che cosa posso fare. Se partiamo con una quantità fissa ogni mese, ho qualcosa su cui ragionare. Quanti chili pensa di riuscire a vendere?$t$,
$t$Lo sconto si dà in cambio di qualcosa: quantità, continuità, una seconda referenza.
L'app ti dice quando superi il limite: oltre serve l'approvazione dell'amministratore.$t$,
$t$Promettere uno sconto che deve ancora essere approvato.$t$,
null, null),

('obiezioni', 'Ho già il mio fornitore',
$t$Bene, vuol dire che la mortadella la vende. Non le chiedo di cambiarlo: le propongo di affiancarne una diversa per un mese e guardare che cosa fanno i clienti. Se non gira, me lo dice e amici come prima.$t$,
$t$Chiedi che cosa gli piace del fornitore attuale: consegne, prezzo, abitudine. Lì capisci dove hai spazio.
Per provare basta un pezzo da 7 kg, oppure qualche pezzo da 1,2 kg.$t$,
$t$Parlare male del fornitore, o promettere il ritiro dell'invenduto.$t$,
'Catalogo Artigianquality 2026', null),

('obiezioni', 'I miei clienti chiedono l''IGP',
$t$Allora l'IGP la tenga, è giusto. Accanto può mettere una mortadella con una storia da raccontare: fatta a Bologna, in vescica naturale, con i tagli dichiarati uno per uno. Chi chiede l'IGP cerca una garanzia, e davanti a un assaggio ascolta volentieri.$t$,
$t$Per i dettagli sul disciplinare apri la scheda "Mortadella Bologna IGP, in generale" nei confronti.
"Tagli dichiarati" vale per Classica e Sette Chiese. Sulle altre il catalogo dice "carne di suino".$t$,
$t$Dire o far capire che la nostra è IGP.$t$,
$t$Disciplinare Mortadella Bologna IGP, 2021 | https://mortadellabologna.com/wp-content/uploads/2021/11/Disciplinare_MORTADELLA_BOLOGNA_2021.pdf
Catalogo Artigianquality 2026$t$, null),

('obiezioni', 'Non la conosce nessuno',
$t$È proprio il vantaggio: chi la trova da lei non la confronta con il prezzo del supermercato. All'inizio la vende l'assaggio, non il nome. Mettiamo una fetta sul banco per qualche giorno e vediamo.$t$,
$t$Racconta una cosa sola, facile da ripetere al banco: "la fanno in un laboratorio di Bologna, in vescica naturale".$t$,
null, 'Catalogo Artigianquality 2026', null),

('obiezioni', 'Ne vendo poca, mi resta lì',
$t$Per questo c'è il pezzo da 1,2 chili: lo affetta in fretta, oppure lo vende intero, anche come regalo. E chiusa dura 90 giorni dalla produzione, quindi non deve correre.$t$,
$t$Pezzi per cartone: 12 da 1,2 kg, 1 da 7 kg, 1 da 13 kg.
Durata a catalogo: 90 giorni per tutti i formati.$t$,
$t$Dare una durata a memoria per il prodotto aperto.$t$,
$t$Catalogo Artigianquality 2026
Vinix, scheda Mortadella Classica | https://www.vinix.com/product/7069/mortadella-classica/$t$,
$t$1. I 90 giorni del catalogo si contano dalla produzione?
2. Quanto dura dopo l'apertura? Una scheda online senza data dice almeno 30 giorni in frigo per la Classica: è ancora valido?
3. I pezzi da 1,2 kg si possono ordinare sfusi o solo a cartoni da 12?
4. La Simona classica da 1,2 kg è nel listino ma non nel catalogo: si vende?$t$),

('obiezioni', 'I nitriti fanno male?',
$t$È una domanda giusta. Il nitrito è un conservante permesso, con limiti europei abbassati nell'ottobre 2025, e serve a proteggere dal botulino. Se un cliente preferisce evitarlo, abbiamo due mortadelle senza: la Classica e la Sette Chiese biologica. Poi resta un salume: si mangia con gusto e con misura.$t$,
$t$• Hanno nitrito di sodio: Mora Mora, Galliani, Simona, Salame Rosa.
• Limite europeo per i prodotti cotti non sterilizzati: 80 mg/kg aggiunti, espressi come ione nitrito, dal 9 ottobre 2025. Vale anche per gli IGP.
• L'Agenzia per la ricerca sul cancro dell'OMS mette tutte le carni lavorate nel gruppo 1. Il gruppo dice quanto sono solide le prove, non quanto è grande il rischio.$t$,
$t$"La nostra fa bene", "non è cancerogena", "le altre fanno venire il cancro": la valutazione dell'OMS riguarda tutte le carni lavorate e non distingue quelle senza nitriti.$t$,
$t$IARC, domande e risposte sulle carni lavorate | https://www.iarc.who.int/wp-content/uploads/2018/11/Monographs-QA_Vol114.pdf
Regolamento UE 2023/2108 | https://unionalimentari.com/wp-content/uploads/2024/09/Reg-2023_2108-additivi-Carne.pdf
CSQA, nuovi limiti anche per DOP e IGP | https://www.csqa.it/en-us/press/nitriti-e-nitrati-modifiche-dei-limiti-introdotte-dal-reg-(ue)-2023-2108
Catalogo Artigianquality 2026$t$,
$t$Dipende dalla risposta su spinaci ed estratti vegetali: vedi la nota nella scheda "Classica: che cosa la rende diversa". Vale anche per la Sette Chiese.$t$),

('obiezioni', 'Senza nitriti è sicura?',
$t$Sì, ed è giusto chiederlo. È un prodotto cotto, controllato dal laboratorio, da tenere in frigo e da consumare entro la data in etichetta. Se vuole i dettagli tecnici, la faccio chiamare da chi la produce.$t$,
$t$Prendi nome e telefono, e fissa un promemoria in Agenda: una risposta promessa e arrivata vale più di una spiegazione improvvisata.$t$,
$t$Improvvisare su botulino, acidità o analisi.$t$,
null,
$t$Scrivi qui che cosa può dire l'agente: quali controlli fate sulla Classica e sulla Sette Chiese, e chi risponde alle domande tecniche. Finché non c'è una risposta vostra, la scheda non va pubblicata.$t$),

('obiezioni', 'È meno rosa delle altre',
$t$Il rosa acceso dei salumi cotti dipende soprattutto dal nitrito. Senza, il colore è più vicino a quello della carne cotta. È un buon argomento al banco: si vede subito che è diversa.$t$,
$t$Vale solo per Classica e Sette Chiese.$t$,
$t$Usarlo per le altre, che hanno nitrito di sodio.$t$,
'Catalogo Artigianquality 2026',
$t$Confermi che Classica e Sette Chiese hanno davvero un colore meno rosa? Non ho trovato una fonte sul vostro prodotto. Se il colore è simile alle altre, togli questa scheda.$t$),

('obiezioni', 'La mortadella è grassa',
$t$È un salume, e il grasso di gola è quello che dà profumo e morbidezza. Una fetta sottile pesa poco: conta quanta se ne mangia. Meglio poca e buona.$t$,
$t$Le mortadelle si somigliano. Due esempi per 100 g: Felsineo La Blu 294 kcal e 26 g di grassi, Citterio IGP 298 kcal e 26 g di grassi.
Nel nostro catalogo "leggera" descrive il gusto, non le calorie.$t$,
$t$"È light", "ha meno grassi delle altre", "è dietetica": sono indicazioni regolate dalla legge e non abbiamo dati per dirlo.$t$,
$t$Felsineo, La Blu 500 g | https://www.felsineo.com/en/product/la-blu-500g/
Citterio, Mortadella Bologna IGP | https://citterio.com/en/product/mortadella-bologna-igp-698116988169821$t$, null),

('obiezioni', 'Il pistacchio è davvero di Bronte?',
$t$Sì, nella Galliani e nella Simona al pistacchio usiamo pistacchio di Bronte: è scritto tra gli ingredienti.$t$,
$t$Il pistacchio è un allergene: va detto sempre a chi serve al banco.$t$,
$t$Aggiungere "DOP" se non è scritto in etichetta.$t$,
'Catalogo Artigianquality 2026',
$t$1. Avete i documenti del fornitore che provano l'origine Bronte? È la domanda che arriva più facilmente a chi scrive "Bronte" in etichetta.
2. È pistacchio certificato DOP?$t$),

('obiezioni', 'Da dove viene il tartufo?',
$t$È tartufo nero, il 2,5% dell'impasto, ed è scritto tra gli ingredienti.$t$,
null, null,
'Catalogo Artigianquality 2026',
$t$Il catalogo si contraddice: la pagina della Galliani al Tartufo dice tartufo nero di Cagli (PU), quella della Galliani dice tartufo nero di Norcia. Qual è quello giusto? Scrivilo nella risposta.$t$),

('obiezioni', 'Ho clienti allergici o intolleranti',
$t$Tutte le nostre mortadelle e il salame rosa sono senza glutine e senza lattosio. Il pistacchio c'è solo nelle due versioni al pistacchio.$t$,
$t$Per un'allergia, conta sempre l'etichetta del pezzo che il cliente ha in mano.$t$,
$t$Garantire l'assenza di tracce.$t$,
'Catalogo Artigianquality 2026',
$t$Le mortadelle senza pistacchio possono contenere tracce di frutta a guscio, visto che si lavorano nello stesso laboratorio? Va scritto qui prima di pubblicare.$t$),

('obiezioni', 'Ci devo pensare',
$t$Certo. Per aiutarla a decidere, che cosa le manca: il prezzo, il gusto o capire se si vende? Intanto le lascio un assaggio e la richiamo giovedì: va bene la mattina?$t$,
$t$Dietro "ci penso" c'è quasi sempre un'altra obiezione: chiedila con garbo.
Esci con un giorno preciso e segnalo in Agenda come prossimo passo.$t$,
$t$"Allora mi faccia sapere": non richiama quasi nessuno.$t$,
null, null)

) v (sezione, titolo, risposta, approfondimento, evita, fonti, da_verificare)
where not exists (select 1 from public.prontuario);

commit;

-- Fa vedere subito le novità all'app.
notify pgrst, 'reload schema';
