/**
 * Conta i CAP indicati come "20121-20125, 20131" per mostrare un'anteprima.
 * Il controllo vero lo fa il database (funzione espandi_cap).
 */
export function espandiCap(testo: string): { caps: string[]; errati: string[] } {
  const caps = new Set<string>();
  const errati: string[] = [];
  testo
    .replace(/\s*-\s*/g, '-')
    .split(/[,;\s]+/)
    .filter(Boolean)
    .forEach((tok) => {
      const m = tok.match(/^(\d{5})(?:-(\d{5}))?$/);
      if (!m) return void errati.push(tok);
      const da = parseInt(m[1], 10);
      const a = m[2] ? parseInt(m[2], 10) : da;
      if (a < da || a - da >= 500) return void errati.push(tok);
      for (let i = da; i <= a; i++) caps.add(String(i).padStart(5, '0'));
    });
  return { caps: [...caps].sort(), errati };
}

export const MAX_CAP = 500;
