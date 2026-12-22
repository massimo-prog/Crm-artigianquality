// Strumenti per i test del database.
// Crea un database Postgres nuovo, applica lo "shim" di Supabase e le
// migrazioni, poi permette di eseguire query come un utente collegato
// (ruolo authenticated con le sue claims JWT), come visitatore anonimo
// o come amministratore del database.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');

const base = {
  host: process.env.PGHOST ?? 'localhost',
  port: Number(process.env.PGPORT ?? 5432),
  user: process.env.PGUSER ?? 'postgres',
  password: process.env.PGPASSWORD ?? 'postgres',
};

export async function creaDatabase() {
  const nome = `crm_test_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const admin = new pg.Client({ ...base, database: 'postgres' });
  await admin.connect();
  await admin.query(`create database ${nome}`);
  await admin.end();

  const db = new pg.Client({ ...base, database: nome });
  await db.connect();
  await db.query(readFileSync(join(here, 'supabase_shim.sql'), 'utf8'));
  const dir = join(root, 'supabase', 'migrations');
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.query(readFileSync(join(dir, f), 'utf8'));
  }

  const ctx = {
    db,
    /** Query come proprietario del database (come l'editor SQL di Supabase). */
    sql: (text, params) => db.query(text, params),

    /** Query come utente collegato. aal2 = verifica in due passaggi completata. */
    async come(utente, text, params, { aal = 'aal2' } = {}) {
      const claims = JSON.stringify({ sub: utente, role: 'authenticated', aal });
      return inTransazione(db, async () => {
        await db.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
        await db.query('set local role authenticated');
        return db.query(text, params);
      });
    },

    /** Query come visitatore non collegato. */
    async anonimo(text, params) {
      return inTransazione(db, async () => {
        await db.query(`select set_config('request.jwt.claims', '{"role":"anon"}', true)`);
        await db.query('set local role anon');
        return db.query(text, params);
      });
    },

    /** Crea un utente in auth.users e il suo profilo. */
    async creaUtente({ nome, ruolo = 'agente', capo = null, attivo = true }) {
      const email = `${nome.toLowerCase().replace(/\W+/g, '.')}@esempio.it`;
      const { rows } = await db.query('insert into auth.users (email) values ($1) returning id', [email]);
      const id = rows[0].id;
      await db.query(
        'insert into public.profili (id, nome, email, ruolo, capo_agente_id, attivo) values ($1, $2, $3, $4, $5, $6)',
        [id, nome, email, ruolo, capo, attivo],
      );
      return id;
    },

    /** Una seconda connessione allo stesso database, per provare due utenti nello stesso istante. */
    async altraConnessione() {
      const c = new pg.Client({ ...base, database: nome });
      await c.connect();
      return c;
    },

    async chiudi() {
      await db.end();
      const a = new pg.Client({ ...base, database: 'postgres' });
      await a.connect();
      await a.query(`drop database if exists ${nome} with (force)`);
      await a.end();
    },
  };
  return ctx;
}

async function inTransazione(db, fn) {
  await db.query('begin');
  try {
    const r = await fn();
    await db.query('commit');
    return r;
  } catch (e) {
    await db.query('rollback');
    throw e;
  }
}
