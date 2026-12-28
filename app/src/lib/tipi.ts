/** La logistica vede solo gli ordini inviati, li corregge e li segna spediti. */
export type Ruolo = 'amministratore' | 'agente' | 'logistica';

export interface Profilo {
  id: string;
  nome: string;
  email: string;
  ruolo: Ruolo;
  /** Solo per gli amministratori: vende anche come agente. */
  anche_agente: boolean;
  attivo: boolean;
  capo_agente_id: string | null;
  creato_il: string;
}

/** Vero per chi vende: gli agenti e gli amministratori che sono anche agenti. */
export const vende = (p: Pick<Profilo, 'ruolo' | 'anche_agente'>): boolean => p.ruolo === 'agente' || p.anche_agente === true;

export const nomeRuolo = (p: Pick<Profilo, 'ruolo' | 'anche_agente'>): string =>
  p.ruolo === 'agente' ? 'Agente' : p.ruolo === 'logistica' ? 'Logistica' : vende(p) ? 'Amministratore e agente' : 'Amministratore';

export interface Aliquota {
  id: number;
  agente_id: string;
  provvigione_diretta: number;
  provvigione_sub: number;
  valida_dal: string;
}

export interface ZonaCap {
  cap: string;
  agente_id: string;
  assegnato_il: string;
}

export interface ZonaStorico {
  id: number;
  cap: string;
  agente_id: string;
  dal: string;
  al: string | null;
  assegnato_da: string | null;
}

export interface Config {
  email_ufficio_ordini: string | null;
  /** Da dove partono gli ordini: un mittente verificato in Brevo. */
  email_mittente: string | null;
  tetto_sconto: number;
  mfa_amministratore: boolean;
  /** Se gli agenti possono cercare nuovi clienti. */
  ricerca_clienti: boolean;
}

export interface Messaggio {
  e?: boolean;
  t: string;
}

export type StatoOpportunita = 'nuova' | 'assegnata' | 'vinta' | 'persa';
export type TipoAzione = 'telefonata' | 'email' | 'visita' | 'altro';

/** Categorie di partenza. L'elenco vero è nella tabella tipologie (lib/usaTipologie.ts). */
export const TIPOLOGIE: string[] = ['macelleria', 'salumeria', 'bottega', 'enoteca', 'altro'];
export const NOMI_AZIONE: Record<TipoAzione | 'evento', string> = {
  telefonata: 'Telefonata',
  visita: 'Visita',
  email: 'Email',
  altro: 'Altro',
  evento: '',
};
export const NOMI_STATO: Record<StatoOpportunita, string> = {
  nuova: 'Nuova',
  assegnata: 'Assegnata',
  vinta: 'Vinta',
  persa: 'Persa',
};

/** I dati di un'attività come li scrive chi usa l'app: li controlla il database (_leggi_dati). */
export interface DatiAttivita {
  nome: string;
  tipologia: string;
  cap: string;
  indirizzo: string;
  comune: string;
  provincia: string;
  partita_iva: string;
  referente: string;
  telefono: string;
  email: string;
  note: string;
  volume_stimato_kg: string;
}

/** Il prossimo passo di un'opportunità o di un cliente, se c'è. */
export interface Passo {
  promemoria_id: number | null;
  /** Giorno senza ora (AAAA-MM-GG). */
  passo_il: string | null;
  passo: string | null;
}

/** Riga della vista promemoria_elenco: è di un'opportunità o di un cliente, mai di entrambi. */
export interface Promemoria {
  id: number;
  opportunita_id: number | null;
  cliente_id: number | null;
  quando: string;
  testo: string;
  nome: string;
  agente_id: string;
  agente_nome: string | null;
  telefono: string | null;
  referente: string | null;
  cap: string | null;
  comune: string | null;
  provincia: string | null;
}

/** Riga della vista opportunita_elenco. */
export interface Opportunita extends Passo {
  id: number;
  nome: string;
  tipologia: string;
  cap: string;
  indirizzo: string | null;
  comune: string | null;
  provincia: string | null;
  partita_iva: string | null;
  referente: string | null;
  telefono: string | null;
  email: string | null;
  note: string | null;
  volume_stimato_kg: number | null;
  stato: StatoOpportunita;
  agente_id: string | null;
  agente_nome: string | null;
  cliente_id: number | null;
  motivo_persa: string | null;
  provenienza: string | null;
  creata_il: string;
  zona_coperta: boolean;
  n_azioni: number;
  ultima_azione: string | null;
  /** Il giorno dell'ultima azione o dell'ultimo passaggio (AAAA-MM-GG). */
  ferma_dal: string;
}

export interface Azione {
  id: number;
  tipo: TipoAzione | 'evento';
  quando: string;
  note: string;
  autore_nome: string | null;
}

export interface Sede {
  id: number;
  nome: string;
  indirizzo: string | null;
  comune: string | null;
  provincia: string | null;
  cap: string;
  principale: boolean;
}

export interface Cliente {
  id: number;
  partita_iva: string;
  ragione_sociale: string;
  agente_id: string;
  acquisito_il: string;
  /** Sconto approvato oltre il tetto, se c'è. */
  sconto_max: number | null;
  sedi_cliente: Sede[];
}

/** Dati calcolati sugli ordini inviati di un cliente (vista clienti_elenco). */
export interface DatiOrdini {
  n_ordini: number;
  ultimo_ordine: string | null;
  /** Imponibile stimato, senza IVA. */
  ordine_medio: number | null;
  /** Giorni medi tra un ordine e il successivo: c'è dal secondo ordine. */
  giorni_riacquisto: number | null;
}

/** Riga della vista clienti_elenco. */
export type ClienteElenco = Cliente & DatiOrdini & Passo & {
  agente_nome: string | null;
  telefono: string | null;
  referente: string | null;
  /** Quando dovrebbe riordinare, dal suo tempo medio di riacquisto. */
  atteso_il: string | null;
  /** Azioni registrate da quando è cliente. */
  n_azioni: number;
  ultima_azione: string | null;
  /** In ritardo oltre il margine, senza un promemoria e non sentito negli ultimi 7 giorni. */
  da_risentire: boolean;
};

/** Riga della funzione lavoro_agenti. */
export interface LavoroAgente {
  agente_id: string;
  nome: string;
  attivo: boolean;
  opportunita_in_corso: number;
  volume_kg: number;
  ultima_azione: string | null;
  azioni: number;
  vinte: number;
  clienti: number;
  ordini: number;
  totale: number;
  ordine_medio: number | null;
  ultimo_ordine: string | null;
}

/** Riga della funzione ordini_inviati_agente. */
export interface OrdineInviato {
  id: number;
  ragione_sociale: string;
  stato: StatoOrdine;
  data_ordine: string;
  kg: number;
  totale: number;
}

/** Riga della funzione fatturato_agenti: importi senza IVA. */
export interface FatturatoAgente {
  agente_id: string;
  nome: string;
  attivo: boolean;
  mese: number;
  /** Da gennaio alla fine del mese scelto. */
  anno: number;
  obiettivo_mese: number | null;
  obiettivo_anno: number | null;
}

/** Riga della funzione provvigioni_agenti: importi del mese, senza IVA. */
export interface ProvvigioneAgente {
  agente_id: string;
  nome: string;
  attivo: boolean;
  fatturato: number;
  diretta: number;
  fatturato_sub: number;
  da_sub: number;
  totale: number;
}

/** Riga della funzione provvigioni_dettaglio: una fattura, o il totale di un sub-agente. */
export interface RigaProvvigione {
  diretta: boolean;
  /** Nullo per i sub-agenti: "nome" è il loro, sennò è il cliente. */
  ordine_id: number | null;
  nome: string;
  data: string | null;
  imponibile: number;
  aliquota: number;
  provvigione: number;
}

/** Una fattura registrata, corretta o annullata dopo la fine del suo mese. */
export interface VariazioneFattura {
  id: number;
  quando: string;
  ordine_id: number | null;
  nome: string;
  prima_data: string | null;
  prima_imponibile: number | null;
  dopo_data: string | null;
  dopo_imponibile: number | null;
}

export interface Obiettivo {
  agente_id: string;
  anno: number;
  mensile: number | null;
  annuale: number | null;
}

export interface Richiesta {
  id: number;
  tipo: 'opportunita' | 'cap' | 'cambio_agente' | 'sconto' | 'modifica_ordine' | 'categoria' | 'sconto_cliente' | 'altro';
  richiedente_id: string;
  ordine_id: number | null;
  dati: Partial<DatiAttivita> & {
    /** Per gli ordini: il cliente e le righe con lo sconto da approvare. */
    cliente?: string;
    righe?: Pick<RigaOrdine, 'nome' | 'peso_kg' | 'pezzi' | 'sconto' | 'imponibile'>[];
    perche?: string;
    /** Sconto per un cliente: la percentuale chiesta. */
    sconto?: number;
    /** Richiesta libera. */
    oggetto?: string;
    azione?: { tipo: TipoAzione; note: string; quando?: string } | null;
  };
  motivo: string;
  stato: 'in_attesa' | 'approvata' | 'rifiutata';
  nota_decisione: string | null;
  decisa_il: string | null;
  creata_il: string;
  richiedente: { nome: string } | null;
  cliente: { ragione_sociale: string } | null;
}

export interface Prodotto {
  id: number;
  nome: string;
  peso_kg: number;
  prezzo_kg: number;
  attivo: boolean;
}

export type StatoOrdine = 'bozza' | 'inviato' | 'spedito' | 'fatturato';
export const NOMI_STATO_ORDINE: Record<StatoOrdine, string> = {
  bozza: 'Bozza',
  inviato: 'Inviato',
  spedito: 'Spedito',
  fatturato: 'Fatturato',
};

/** Riga della vista ordini_elenco. */
export interface Ordine {
  id: number;
  cliente_id: number;
  agente_id: string;
  agente_nome: string | null;
  sede_id: number | null;
  ragione_sociale: string;
  partita_iva: string;
  consegna: string | null;
  note: string | null;
  stato: StatoOrdine;
  n_invii: number;
  creato_il: string;
  inviato_il: string | null;
  spedito_il: string | null;
  /** Valore della fattura senza IVA: conta nel fatturato dell'agente. */
  fattura_imponibile: number | null;
  /** Totale della fattura con IVA. */
  fattura_totale: number | null;
  fattura_data: string | null;
  n_righe: number;
  kg: number;
  totale: number;
  sconti_da_approvare: number;
  /** L'agente ha chiesto una modifica e nessuno ha ancora deciso. */
  modifica_chiesta: boolean;
}

export interface RigaOrdine {
  id: number;
  prodotto_id: number;
  nome: string;
  peso_kg: number;
  prezzo_kg: number;
  pezzi: number;
  sconto: number;
  sconto_approvato: number | null;
  /** Indicazioni per la preparazione. */
  nota: string | null;
  imponibile: number;
}

/** Riga della funzione campioni_elenco: è di un'opportunità o di un cliente, mai di entrambi. */
export interface Campione {
  id: number;
  opportunita_id: number | null;
  cliente_id: number | null;
  nome: string;
  comune: string | null;
  provincia: string | null;
  agente_nome: string | null;
  consegnato_il: string;
  prodotti: string[];
  note: string | null;
  autore_nome: string | null;
  /** L'opportunità è stata persa. */
  persa: boolean;
  /** Il primo ordine arrivato grazie ai campioni, se c'è. */
  ordine_id: number | null;
  ordine_il: string | null;
  /** Quantità data in tutto, 0,3 kg per prodotto. */
  kg: number;
}

/** Funzione campioni_riepilogo: conta le attività, non le consegne. */
export interface RiepilogoCampioni {
  consegne: number;
  /** Uno per ogni prodotto di ogni consegna. */
  campioni: number;
  kg: number;
  attivita: number;
  ordinato: number;
  prodotti: { nome: string; attivita: number; comprato: number; kg: number }[];
}

/** Una provincia o un comune; vuoto se la sede non ce l'ha. */
export interface ZonaVendite {
  zona: string;
  kg: number;
  importo: number;
  clienti: number;
  migliori: { nome: string; kg: number }[];
}

/** Funzione vendite_prodotti: ordini inviati, stimati e senza IVA. */
export interface VenditeProdotti {
  prodotti: { nome: string; kg: number; importo: number; clienti: number; formati: { peso_kg: number; pezzi: number; kg: number }[] }[];
  province: ZonaVendite[];
  comuni: ZonaVendite[];
  non_venduti: string[];
}

/** Riga della funzione prodotti_cliente: ogni prodotto del listino visto dal cliente. */
export interface ProdottoCliente {
  nome: string;
  kg: number;
  ordini: number;
  ultimo: string | null;
  assaggiato_il: string | null;
}

export interface OpportunitaChiusa {
  id: number;
  nome: string;
  agente: string | null;
  motivo: string | null;
  volume_kg: number | null;
}

/** Funzione cruscotto: opportunità chiuse e clienti acquisiti nel mese. */
export interface DatiCruscotto {
  /** Oggi, non alla fine del mese scelto. */
  in_corso: number;
  vinte: OpportunitaChiusa[];
  perse: OpportunitaChiusa[];
  nuovi: { id: number; nome: string; agente: string | null; acquisito_il: string; ordini: number }[];
}

export type SezioneProntuario = 'punti_forti' | 'confronti' | 'obiezioni';

/** Scheda del prontuario (funzione prontuario_elenco). Gli agenti ricevono solo quelle pubblicate. */
export interface SchedaProntuario {
  id: number;
  sezione: SezioneProntuario;
  titolo: string;
  /** La frase da dire al cliente. */
  risposta: string;
  approfondimento: string | null;
  evita: string | null;
  /** Una per riga: "nome" oppure "nome | https://indirizzo". */
  fonti: string | null;
  /** Cosa resta da confermare: finché c'è, la scheda non si pubblica. */
  da_verificare: string | null;
  pubblicata: boolean;
}
