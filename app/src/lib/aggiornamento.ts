/** Dopo quanto tempo senza tocchi né tasti si può ricaricare la pagina. */
export const PAUSA_MS = 5 * 60_000;

/** Si ricarica solo se non si sta usando l'app: così non si perde ciò che si sta scrivendo. */
export const puoRicaricare = (ultimoUso: number | null, adesso: number): boolean =>
  ultimoUso === null || adesso - ultimoUso >= PAUSA_MS;

/**
 * Tiene l'app alla versione più recente senza doverla chiudere e riaprire.
 * Il service worker nuovo si attiva da solo (registerType 'autoUpdate');
 * qui si cercano le versioni nuove e si ricarica la pagina al momento giusto.
 */
export function attivaAggiornamenti() {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  let ultimoUso: number | null = null;
  let pronta = false;
  // Alla prima visita non c'è nessuna versione vecchia da sostituire.
  let giaInstallata = sw.controller !== null;

  const ricarica = () => {
    if (pronta && puoRicaricare(ultimoUso, Date.now())) {
      pronta = false;
      window.location.reload();
    }
  };
  for (const evento of ['pointerdown', 'keydown', 'input']) {
    window.addEventListener(evento, () => (ultimoUso = Date.now()), { capture: true, passive: true });
  }
  sw.addEventListener('controllerchange', () => {
    if (giaInstallata) pronta = true;
    giaInstallata = true;
    ricarica();
  });

  sw.register('/sw.js', { scope: '/' })
    .then((reg) => {
      const cerca = () => {
        ricarica();
        reg.update().catch(() => {}); // senza connessione si riprova più tardi
      };
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && cerca());
      setInterval(cerca, 15 * 60_000);
      setInterval(ricarica, 30_000);
    })
    .catch(() => {}); // l'app funziona anche senza service worker
}
