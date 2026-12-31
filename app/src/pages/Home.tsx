import { Icona } from '../lib/Icona';

/** Una scheda dell'app: chiave, nome e, se c'è, quante cose aspettano. */
export type Voce = { k: string; nome: string; numero?: number };

/** Prima schermata dopo l'accesso: tutte le schede come pulsanti grandi, impostazioni nella fascia in basso. */
export function Home({ voci, onApri }: { voci: Voce[]; onApri: (k: string) => void }) {
  return (
    <>
      <main className="w pulsanti">
        {voci.filter((v) => v.k !== 'account').map((v) => (
          <button key={v.k} onClick={() => onApri(v.k)}>
            <span className="tessera"><Icona nome={v.k} /></span>
            <span>{v.nome}</span>
            {!!v.numero && <span className="numero">{v.numero}</span>}
          </button>
        ))}
      </main>
      <footer>
        <button onClick={() => onApri('account')}><Icona nome="account" />Impostazioni</button>
      </footer>
    </>
  );
}
