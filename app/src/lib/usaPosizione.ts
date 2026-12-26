import { useCallback, useEffect, useRef, useState } from 'react';
import type { Posizione } from './candidati';

/**
 * Dove si trova chi usa l'app. Resta sul dispositivo: serve solo a ordinare per distanza.
 * Si chiede quando la persona la accende; se l'ha già permessa, si accende da sola.
 */
export function usaPosizione() {
  const [qui, setQui] = useState<Posizione | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const [errore, setErrore] = useState('');
  const giro = useRef(0);

  const cerca = useCallback(() => {
    if (!navigator.geolocation) return void setErrore('Questo dispositivo non dà la posizione.');
    const mio = ++giro.current;
    setErrore('');
    setInCorso(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (mio !== giro.current) return; // spenta nel frattempo
        setQui([coords.latitude, coords.longitude]);
        setInCorso(false);
      },
      (e) => {
        if (mio !== giro.current) return;
        setInCorso(false);
        setErrore(e.code === e.PERMISSION_DENIED
          ? 'Posizione non permessa: attivala per il CRM nelle impostazioni del dispositivo.'
          : 'Posizione non trovata: riprova tra poco.');
      },
      { timeout: 15_000, maximumAge: 60_000 },
    );
  }, []);

  const spegni = useCallback(() => {
    giro.current++;
    setQui(null);
    setInCorso(false);
    setErrore('');
  }, []);

  useEffect(() => {
    // Dove il browser non sa dirlo, si accende a mano.
    navigator.permissions?.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') cerca(); }, () => {});
    return () => { giro.current++; };
  }, [cerca]);

  return { qui, cerca, spegni, inCorso, errore };
}
