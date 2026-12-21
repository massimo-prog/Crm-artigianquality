export type Tema = 'auto' | 'light' | 'dark';
const KEY = 'crm-tema';

export function temaSalvato(): Tema {
  const t = localStorage.getItem(KEY);
  return t === 'light' || t === 'dark' ? t : 'auto';
}

export function applicaTema(t: Tema = temaSalvato()) {
  if (t === 'auto') {
    localStorage.removeItem(KEY);
    document.documentElement.removeAttribute('data-theme');
  } else {
    localStorage.setItem(KEY, t);
    document.documentElement.setAttribute('data-theme', t);
  }
}
