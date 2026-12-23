// Funzione server "invia-ordine" (Supabase Edge Function).
// Manda l'ordine per email all'ufficio ordini, con l'agente in copia, usando
// Brevo. L'ordine diventa "inviato" solo se Brevo accetta l'email.
//
// Segreto da impostare in Edge Functions > Secrets: BREVO_API_KEY.
// I controlli (di chi è l'ordine, righe, sconti) li fa il database con i
// permessi di chi chiama: prepara_invio. L'esito lo scrive concludi_invio,
// riservata alla chiave di servizio, che resta solo qui sul server.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const risposta = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

interface Riga {
  nome: string;
  peso_kg: number;
  pezzi: number;
  prezzo_kg: number;
  sconto: number;
  imponibile: number;
  /** Indicazioni per la preparazione. Manca se il database non è ancora aggiornato. */
  nota?: string | null;
}

interface Contenuto {
  numero: number;
  modificato: boolean;
  cliente: string;
  partita_iva: string;
  consegna: string | null;
  agente: string;
  note: string | null;
  data: string;
  righe: Riga[];
  kg: number;
  totale: number;
}

interface Invio {
  invio: number;
  mittente: string;
  destinatario: string;
  copia: string | null;
  oggetto: string;
  contenuto: Contenuto;
}

const numero = (n: number, min = 0, max = 3) =>
  Number(n).toLocaleString('it-IT', { minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: 'always' } as Intl.NumberFormatOptions);
const euro = (n: number) => `${numero(n, 2, 2)} €`;
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const AVVISO_PESO = 'Peso e imponibile sono stimati sul peso nominale dei formati. Prezzi IVA esclusa.';

function dati(c: Contenuto): [string, string][] {
  const d: [string, string | null][] = [
    ['Ordine', `n. ${c.numero}`],
    ['Data', c.data],
    ['Cliente', c.cliente],
    ['Partita IVA', c.partita_iva],
    ['Consegna', c.consegna],
    ['Agente', c.agente],
    ['Note', c.note],
  ];
  return d.filter((x): x is [string, string] => !!x[1]);
}

function testo(c: Contenuto): string {
  return [
    c.modificato ? 'ORDINE MODIFICATO: sostituisce il precedente con lo stesso numero.' : 'Nuovo ordine',
    '',
    ...dati(c).map(([k, v]) => `${k}: ${v}`),
    '',
    ...c.righe.map((r) =>
      `- ${r.nome} ${numero(r.peso_kg)} kg | ${r.pezzi} pz (${numero(r.pezzi * r.peso_kg)} kg) | listino ${euro(r.prezzo_kg)}/kg | sconto ${numero(r.sconto)}% | imponibile ${euro(r.imponibile)}${r.nota ? `\n  Preparazione: ${r.nota}` : ''}`),
    '',
    `Peso totale stimato: ${numero(c.kg)} kg`,
    `Imponibile totale stimato: ${euro(c.totale)}`,
    '',
    AVVISO_PESO,
  ].join('\n');
}

function html(c: Contenuto): string {
  const cella = 'padding:8px 6px;border-bottom:1px solid #e2e2dc;text-align:right;white-space:nowrap';
  const prima = 'padding:8px 6px;border-bottom:1px solid #e2e2dc;text-align:left';
  return `<!doctype html><html lang="it"><body style="margin:0;padding:16px;font:15px/1.4 Arial,sans-serif;color:#1d1d1b">
<h2 style="margin:0 0 12px;font-size:19px">${c.modificato ? 'Ordine modificato' : 'Nuovo ordine'}</h2>
${c.modificato ? '<p style="padding:10px;background:#fbe9e7;color:#b3261e"><b>Sostituisce il precedente ordine con lo stesso numero.</b></p>' : ''}
<table style="border-collapse:collapse;margin-bottom:16px">${dati(c).map(([k, v]) =>
    `<tr><td style="padding:2px 12px 2px 0;color:#6b6b66;vertical-align:top">${k}</td><td style="padding:2px 0;white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}</table>
<table style="border-collapse:collapse;width:100%;max-width:760px"><tr>
<th style="${prima}">Prodotto</th><th style="${cella}">Pezzi</th><th style="${cella}">Kg</th><th style="${cella}">Listino/kg</th><th style="${cella}">Sconto</th><th style="${cella}">Imponibile</th></tr>
${c.righe.map((r) => `<tr><td style="${prima}">${esc(r.nome)} ${numero(r.peso_kg)} kg${r.nota ? `<div style="margin-top:4px;white-space:pre-wrap"><b>Preparazione:</b> ${esc(r.nota)}</div>` : ''}</td><td style="${cella}"><b>${r.pezzi}</b></td><td style="${cella}">${numero(r.pezzi * r.peso_kg)}</td><td style="${cella}">${euro(r.prezzo_kg)}</td><td style="${cella}">${numero(r.sconto)}%</td><td style="${cella}">${euro(r.imponibile)}</td></tr>`).join('\n')}
<tr><td style="${prima}"><b>Totale stimato</b></td><td style="${cella}"></td><td style="${cella}"><b>${numero(c.kg)}</b></td><td style="${cella}"></td><td style="${cella}"></td><td style="${cella}"><b>${euro(c.totale)}</b></td></tr></table>
<p style="color:#6b6b66;font-size:13px">${AVVISO_PESO}</p></body></html>`;
}

interface Esito {
  esito: 'inviato' | 'fallito' | 'incerto';
  messaggio_id?: string;
  /** Dettaglio tecnico, per l'amministratore. */
  errore?: string;
  /** Cosa dire a chi ha premuto "Invia ordine". */
  avviso?: string;
}

async function spedisci(chiave: string, i: Invio): Promise<Esito> {
  let r: Response;
  try {
    r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': chiave, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'Artigianquality', email: i.mittente },
        to: [{ email: i.destinatario }],
        ...(i.copia ? { cc: [{ email: i.copia }], replyTo: { email: i.copia } } : {}),
        subject: i.oggetto,
        textContent: testo(i.contenuto),
        htmlContent: html(i.contenuto),
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    return {
      esito: 'incerto',
      errore: String(e),
      avviso: 'Il servizio email non ha risposto: l’ordine potrebbe essere partito. Chiedi all’ufficio ordini prima di inviarlo di nuovo.',
    };
  }
  const corpo = await r.text().catch(() => '');
  if (r.ok) {
    let id: string | undefined;
    try {
      id = JSON.parse(corpo).messageId;
    } catch { /* l'email è comunque accettata */ }
    return { esito: 'inviato', messaggio_id: id };
  }
  const errore = `Brevo ${r.status}: ${corpo.slice(0, 500)}`;
  if (r.status >= 500) {
    return {
      esito: 'incerto', errore,
      avviso: 'Il servizio email ha avuto un problema: l’ordine potrebbe essere partito. Chiedi all’ufficio ordini prima di inviarlo di nuovo.',
    };
  }
  return {
    esito: 'fallito', errore,
    avviso: r.status === 401 || r.status === 403
      ? 'Brevo ha rifiutato l’accesso: l’amministratore deve controllare la chiave e il blocco degli indirizzi IP. L’ordine non è partito.'
      : r.status === 429 || r.status === 402
        ? 'Raggiunto il limite di email di Brevo: riprova più tardi. L’ordine non è partito.'
        : 'Il servizio email ha rifiutato l’invio: l’amministratore controlli gli indirizzi in Impostazioni. L’ordine non è partito.',
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return risposta(405, { errore: 'Metodo non permesso.' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const servizio = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const chiave = Deno.env.get('BREVO_API_KEY')?.trim();

  const rpc = (nome: string, args: unknown, apikey: string, autorizzazione: string) =>
    fetch(`${url}/rest/v1/rpc/${nome}`, {
      method: 'POST',
      headers: { apikey, Authorization: autorizzazione, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });

  const autorizzazione = req.headers.get('Authorization');
  if (!autorizzazione) return risposta(401, { errore: 'Accesso scaduto: esci e rientra nell’app.' });
  const body = await req.json().catch(() => null);
  const ordine = Number(body?.ordine);
  if (!Number.isSafeInteger(ordine) || ordine <= 0) return risposta(400, { errore: 'Richiesta non valida.' });
  if (!chiave) {
    return risposta(503, { errore: 'L’invio delle email non è ancora attivo: manca la chiave di Brevo su Supabase.' });
  }

  const p = await rpc('prepara_invio', { p_ordine: ordine }, anon, autorizzazione);
  const preparato = await p.json().catch(() => null);
  if (!p.ok) {
    return risposta(p.status === 401 ? 401 : 400, {
      errore: p.status === 401 ? 'Accesso scaduto: esci e rientra nell’app.' : preparato?.message ?? 'Ordine non inviato: riprova.',
    });
  }

  const invio = preparato as Invio;
  const e = await spedisci(chiave, invio);

  // L'email è già partita: si insiste un po' prima di rinunciare a registrarlo.
  let registrato = false;
  for (let n = 0; n < 3 && !registrato; n++) {
    if (n) await new Promise((ok) => setTimeout(ok, 500 * n));
    const r = await rpc('concludi_invio', {
      p_invio: invio.invio, p_esito: e.esito, p_messaggio_id: e.messaggio_id ?? null, p_errore: e.errore ?? null,
    }, servizio, `Bearer ${servizio}`).catch(() => null);
    registrato = r?.ok ?? false;
    if (!registrato) console.error('concludi_invio non riuscita', invio.invio, e.esito, r?.status);
  }

  if (e.esito !== 'inviato') {
    console.error('Invio ordine', ordine, e.esito, e.errore);
    return risposta(502, { errore: e.avviso });
  }
  if (!registrato) {
    return risposta(500, { errore: 'L’email è partita ma il CRM non è riuscito a segnare l’ordine come inviato. Non inviarlo di nuovo: avvisa l’amministratore.' });
  }
  return risposta(200, { destinatario: invio.destinatario, copia: invio.copia });
});
