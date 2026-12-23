/** Fascetta e foto di ogni linea, dal catalogo Artigianquality 2026. Vale la prima riga che corrisponde al nome. */
const LINEE: [RegExp, string, string][] = [
  [/mora mora/i, '#5b5645', 'mora-mora'],
  [/sette chiese/i, '#5b2a3c', 'sette-chiese'],
  [/galliani.*pistacchio/i, '#e0503f', 'galliani-pistacchio'],
  [/galliani.*tartufo/i, '#e0503f', 'galliani-tartufo'],
  [/galliani/i, '#e0503f', 'galliani'],
  [/simona.*pistacchio/i, '#df7593', 'simona-pistacchio'],
  [/simona/i, '#df7593', 'simona'],
  [/salame rosa/i, '#aeb13a', 'salame-rosa'],
  [/classica/i, '#36454a', 'classica'], // dopo Simona, che ha la "Ricetta Classica"
];

/** Null per un prodotto fuori dalle linee conosciute: si mostra senza fascetta e senza foto. */
export function lineaDi(nome: string): { colore: string; foto: string } | null {
  const l = LINEE.find(([r]) => r.test(nome));
  return l ? { colore: l[1], foto: l[2] } : null;
}

/** "Mortadella Mora Mora" diventa "Mora Mora", dove lo spazio è poco. */
export const nomeBreve = (nome: string) => nome.replace(/^Mortadella /i, '');
