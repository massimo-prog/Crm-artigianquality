// Rigenera app/src/dati/comuni.txt, l'elenco dei comuni italiani con i loro CAP.
// Fonte: pacchetto npm "italian-cap-comuni-province" (licenza MIT, dati Garda Informatica).
// Uso: node scripts/aggiorna-comuni.mjs <percorso di gi_comuni_cap.json del pacchetto>
// Una riga per comune: nome|provincia|CAP separati da virgola|altro nome (Alto Adige e simili).
import { readFileSync, writeFileSync } from 'node:fs';

const { columns, rows } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const [istat, nome, altro, cap, prov] = ['codice_istat', 'denominazione_ita', 'denominazione_altra', 'cap', 'sigla_provincia']
  .map((c) => columns.indexOf(c));

const comuni = new Map();
for (const r of rows) {
  const c = comuni.get(r[istat]) ?? { nome: r[nome], prov: r[prov], altro: r[altro], caps: new Set() };
  c.caps.add(r[cap]);
  comuni.set(r[istat], c);
}
const righe = [...comuni.values()]
  .sort((a, b) => a.nome.localeCompare(b.nome, 'it') || a.prov.localeCompare(b.prov))
  .map((c) => [c.nome, c.prov, [...c.caps].sort().join(','), c.altro].join('|').replace(/\|$/, ''));
writeFileSync(new URL('../app/src/dati/comuni.txt', import.meta.url), righe.join('\n') + '\n');
console.log(`${righe.length} comuni`);
