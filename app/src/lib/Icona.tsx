/** Disegni al tratto dei pulsanti della home, tutti su una griglia 24×24. */
const TRATTI: Record<string, string> = {
  home: 'M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-6h4v6',
  agenda: 'M4 6h16v14H4zM4 10.5h16M8 3.5V8M16 3.5V8M8.5 15l2.3 2.3 4.7-4.6',
  cruscotto: 'M4 20h16M6.5 20v-6M12 20V5M17.5 20V10',
  opportunita: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9-5.3-2.9-5.3 2.9 1.1-5.9-4.3-4.1 5.9-.8z',
  trova: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.3 15.3 20.5 20.5',
  ordini: 'M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8zM9 8.5h6M9 12.5h6',
  clienti: 'M4.5 10.5V20h15v-9.5M3 8l2-4h14l2 4c0 3.3-4.5 3.3-4.5 0 0 3.3-4.5 3.3-4.5 0 0 3.3-4.5 3.3-4.5 0C7.5 11.3 3 11.3 3 8zM10 20v-5h4v5',
  prontuario: 'M12 6.5C10 5 7 4.5 3.5 4.5v14C7 18.5 10 19 12 20.5c2-1.5 5-2 8.5-2v-14C17 4.5 14 5 12 6.5zM12 6.5v14',
  vendite: 'M3.5 17.5 9.5 11.5l4 4 7-8M15.5 7.5h5v5',
  richieste: 'M4 5h16v11.5h-8.5L7 20.5v-4H4zM8 9h8M8 12.5h5',
  agenti: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-4 2.9-6 6.5-6s6.5 2 6.5 6M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6c2.2.8 3.5 2.6 3.5 5.4',
  zone: 'M12 21c4.5-5 7-8.3 7-11.5a7 7 0 1 0-14 0C5 12.7 7.5 16 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  account: 'M4 7h8M18 7h2M4 17h2M12 17h8M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
};
TRATTI.miezone = TRATTI.zone;

export function Icona({ nome }: { nome: string }) {
  return (
    <svg className="icona" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={TRATTI[nome]} />
    </svg>
  );
}
