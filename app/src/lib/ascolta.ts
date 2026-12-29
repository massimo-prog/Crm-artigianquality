/** Riconoscimento vocale del browser: TypeScript non ne conosce ancora i tipi. */
interface Riconoscimento {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type Costruttore = new () => Riconoscimento;

function costruttore(): Costruttore | null {
  // Su iPhone e iPad l'app aperta dalla schermata Home non può usarlo: c'è, ma resta muto.
  if ((navigator as { standalone?: boolean }).standalone) return null;
  const w = window as { SpeechRecognition?: Costruttore; webkitSpeechRecognition?: Costruttore };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
export const puoAscoltare = () => costruttore() !== null;

const TASTIERA = 'Puoi dettare lo stesso: tocca il riquadro e usa il microfono della tastiera.';
const ERRORI: Record<string, string> = {
  'not-allowed': `Il microfono non è permesso per questo sito. ${TASTIERA}`,
  'service-not-allowed': `Qui il riconoscimento vocale non è disponibile. ${TASTIERA}`,
  'audio-capture': 'Non trovo il microfono del dispositivo.',
  network: 'Per riconoscere la voce serve la connessione: riprova tra poco.',
};
const SILENZIO = 5000;
const ATTESA_INIZIO = 15000;

/**
 * Ascolta finché si parla, e smette da solo dopo qualche secondo di silenzio. "fine" arriva una volta
 * sola, con il testo sentito (anche vuoto) e l'eventuale errore. Restituisce come fermarsi e come annullare.
 */
export function ascolta(onTesto: (t: string) => void, fine: (testo: string, errore: string | null) => void): { ferma: () => void; annulla: () => void } {
  const r = new (costruttore()!)();
  let testo = '';
  let errore: string | null = null;
  let finito = false;
  let timer: ReturnType<typeof setTimeout>;
  const chiudi = () => {
    if (finito) return;
    finito = true;
    clearTimeout(timer);
    fine(testo, errore ?? (testo ? null : `Non ho sentito niente. Riprova. ${TASTIERA}`));
  };
  const ferma = () => {
    clearTimeout(timer);
    try { r.stop(); } catch { /* già fermo */ }
    timer = setTimeout(chiudi, 1500); // Safari non sempre avvisa di aver finito
  };
  r.lang = 'it-IT';
  r.continuous = true;
  r.interimResults = true;
  r.onresult = (e) => {
    if (finito) return;
    testo = unisciRisultati(Array.from(e.results, (x) => x[0].transcript));
    onTesto(testo);
    clearTimeout(timer);
    timer = setTimeout(ferma, SILENZIO);
  };
  r.onerror = (e) => {
    if (e.error !== 'no-speech' && e.error !== 'aborted') errore = ERRORI[e.error] ?? `Riconoscimento vocale interrotto. ${TASTIERA}`;
  };
  r.onend = chiudi;
  timer = setTimeout(ferma, ATTESA_INIZIO); // comprende il tempo per dare il permesso
  r.start();
  return {
    ferma,
    annulla: () => {
      finito = true;
      clearTimeout(timer);
      r.abort();
    },
  };
}

/**
 * Unisce i risultati del riconoscimento vocale. Alcuni telefoni ripetono in ogni
 * risultato anche le parole di prima: "bottega", "bottega da", "bottega da Ada".
 */
export function unisciRisultati(pezzi: string[]): string {
  const out: string[] = [];
  for (const p of pezzi.map((x) => x.trim()).filter(Boolean)) {
    const ultimo = out.at(-1);
    if (ultimo && p.toLowerCase().startsWith(ultimo.toLowerCase())) out[out.length - 1] = p;
    else out.push(p);
  }
  return out.join(' ');
}
