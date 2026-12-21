export type Ruolo = 'amministratore' | 'agente';

export interface Profilo {
  id: string;
  nome: string;
  email: string;
  ruolo: Ruolo;
  attivo: boolean;
  capo_agente_id: string | null;
  creato_il: string;
}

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
