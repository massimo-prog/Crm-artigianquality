export type Ruolo = 'amministratore' | 'agente';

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
  p.ruolo === 'agente' ? 'Agente' : vende(p) ? 'Amministratore e agente' : 'Amministratore';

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
  tetto_sconto: number;
  mfa_amministratore: boolean;
}

export interface Messaggio {
  e?: boolean;
  t: string;
}

export type StatoOpportunita = 'nuova' | 'assegnata' | 'vinta' | 'persa';
export type TipoAzione = 'telefonata' | 'email' | 'visita' | 'altro';

export const TIPOLOGIE = ['macelleria', 'salumeria', 'bottega', 'enoteca', 'altro'] as const;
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
  valore_stimato: string;
}

/** Riga della vista opportunita_elenco. */
export interface Opportunita {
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
  valore_stimato: number | null;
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
  sedi_cliente: Sede[];
}

export interface Richiesta {
  id: number;
  tipo: 'opportunita' | 'cap' | 'cambio_agente';
  richiedente_id: string;
  dati: Partial<DatiAttivita> & { perche?: string; azione?: { tipo: TipoAzione; note: string; quando?: string } | null };
  motivo: string;
  stato: 'in_attesa' | 'approvata' | 'rifiutata';
  nota_decisione: string | null;
  decisa_il: string | null;
  creata_il: string;
  richiedente: { nome: string } | null;
  cliente: { ragione_sociale: string } | null;
}
