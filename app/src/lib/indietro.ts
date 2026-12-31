import { useEffect, useRef } from 'react';

/*
 * Il tasto Indietro è uno solo, nella testata. Ogni scheda aperta sopra un elenco dice qui come chiudersi:
 * si chiude per prima l'ultima aperta. Quando non ne resta nessuna, si torna alla home.
 */
type Azione = { current: () => void };
const aperte: Azione[] = [];
const inAscolto = new Set<Azione>();

/** Finché il componente è aperto, Indietro chiama `f`. */
export function usaIndietro(f: () => void) {
  const ultima = useRef(f);
  ultima.current = f;
  useEffect(() => {
    aperte.push(ultima);
    return () => { aperte.splice(aperte.indexOf(ultima), 1); };
  }, []);
}

/** Chiude l'ultima scheda aperta; false se non ce n'è nessuna. */
export function chiudiUltima(): boolean {
  const u = aperte.at(-1);
  u?.current();
  return u !== undefined;
}

/** Chiama `f` quando si torna qui da un ordine aperto sopra: nel frattempo i dati possono essere cambiati. */
export function usaRitorno(f: () => void) {
  const ultima = useRef(f);
  ultima.current = f;
  useEffect(() => {
    inAscolto.add(ultima);
    return () => { inAscolto.delete(ultima); };
  }, []);
}
export const avvisaRitorno = () => inAscolto.forEach((a) => a.current());
