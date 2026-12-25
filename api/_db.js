// api/_db.js — accounts and orders in Postgres (Neon, resource "amberra-accounts").
// Underscore = not deployed as a function. Previews write to their own schema, never to live data.
import { neon } from '@neondatabase/serverless';

const S = process.env.VERCEL_ENV === 'production' ? 'live' : 'preview';
const SAVE_TIMEOUT_MS = 5000;
const NO_TABLE = new Set(['42P01', '3F000']);

const SCHEMA = [
  `CREATE SCHEMA IF NOT EXISTS ${S}`,
  `CREATE TABLE IF NOT EXISTS ${S}.orders (
    id text PRIMARY KEY, email text, status text NOT NULL DEFAULT 'received',
    created_at timestamptz NOT NULL DEFAULT now(), data jsonb NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS orders_email ON ${S}.orders (email, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ${S}.customers (
    email text PRIMARY KEY, name text NOT NULL DEFAULT '', phone text NOT NULL DEFAULT '',
    address text NOT NULL DEFAULT '', wishlist int[] NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS ${S}.codes (
    id text PRIMARY KEY, email text NOT NULL, hash text NOT NULL, attempts int NOT NULL DEFAULT 0,
    used boolean NOT NULL DEFAULT false, sent_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS ${S}.sessions (
    hash text PRIMARY KEY, email text NOT NULL, expires_at timestamptz NOT NULL)`,
];

let run;
// Tests pass their own runner: async (text, params) => rows.
export function setRunner(fn) { run = fn; }
function runner() {
  if (!run) {
    const sql = neon(process.env.DATABASE_URL);
    run = (text, params) => sql.query(text, params);
  }
  return run;
}

// Runs one statement; "@name" is a table of the current schema. Tables are created on first use.
export async function q(text, params = []) {
  const sql = text.replace(/@([a-z]+)/g, `${S}.$1`);
  try { return await runner()(sql, params); } catch (e) {
    if (!NO_TABLE.has(e.code)) throw e;
    for (const s of SCHEMA) {
      // Two first requests may create the same table at once: the retry below settles it.
      try { await runner()(s, []); } catch (err) { console.error('db schema', err.code); }
    }
    return runner()(sql, params);
  }
}

export const normEmail = v => String(v ?? '').trim().toLowerCase();

// Never throws and never holds the buyer: the order is already emailed to the owner.
export async function saveOrder({ orderId, cart, customer, lang }) {
  let timer;
  try {
    const { total, subtotal, promo } = cart;
    const lines = cart.lines.map(({ name, size, qty, price }) => ({ name, size, qty, price }));
    await Promise.race([
      q('INSERT INTO @orders (id, email, data) VALUES ($1, $2, $3::jsonb) ON CONFLICT (id) DO NOTHING',
        [orderId, normEmail(customer.email), JSON.stringify({ lines, total, subtotal, promo, customer, lang })]),
      new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), SAVE_TIMEOUT_MS); }),
    ]);
    return true;
  } catch (e) {
    console.error('order not saved', orderId, e.code || e.message);
    return false;
  } finally { clearTimeout(timer); }
}
