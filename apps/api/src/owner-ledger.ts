import {initializeDaily, createDailyRouter} from './ana-daily.js';
import express from 'express';
import multer from 'multer';
import { createHash, randomUUID } from 'node:crypto';
import type { AppUser } from '@aapoorti-b2b/domain';
import { parseStatement, type BankRow } from './owner-statement.js';

type Db = { query: (sql: string, args?: any[]) => Promise<{ rows: any[] }> };
type Deps = {
  getUser: (token: string) => Promise<AppUser | null>;
  transaction: <T>(run: (db: Db) => Promise<T>) => Promise<T>;
};
type Party = { id: string; name: string; vertical: string; aliases: string[] };
type Entry = BankRow & { id: string; partyId: string; batch: string; product?: string; statutory?: string };
type Ledger = {
  parties: Party[];
  entries: Entry[];
  imports: { id: string; account: string; file: string; at: string; count: number }[];
};
class Invalid extends Error {}
export async function initializeOwnerLedger(db: Db) {
  await initializeDaily(db);
  await db.query(
    'CREATE TABLE IF NOT EXISTS ana_bank_ledgers (owner_id bigint PRIMARY KEY, revision bigint NOT NULL DEFAULT 0, ledger jsonb NOT NULL)',
  );
}
const norm = (v: string) =>
  v
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
function label(v: unknown) {
  if (typeof v !== 'string' || !norm(v) || v.trim().length > 100)
    throw new Invalid('Use a name between 1 and 100 characters.');
  return v.trim();
}
export function matchParty(narration: string, parties: Party[]) {
  const text = ' ' + norm(narration) + ' ';
  const matches = parties.filter((p) =>
    [p.name, ...p.aliases].some((s) => norm(s).length >= 3 && text.includes(' ' + norm(s) + ' ')),
  );
  return matches.length === 1 ? matches[0].id : '';
}
function prepare(state: Ledger, account: string, rows: BankRow[]) {
  const seen = new Set(state.entries.map((e) => e.id)),
    occurrences = new Map<string, number>();
  const entries: Entry[] = [];
  for (const row of rows) {
    const key = JSON.stringify([
      norm(account),
      row.date,
      row.paise,
      norm(row.reference) || norm(row.narration),
    ]);
    const count = (occurrences.get(key) || 0) + 1;
    occurrences.set(key, count);
    const id = createHash('sha256')
      .update(key + ':' + count)
      .digest('hex');
    if (!seen.has(id))
      entries.push({ ...row, id, partyId: matchParty(row.narration, state.parties), batch: '' });
  }
  return { entries, duplicates: rows.length - entries.length };
}
function change(state: Ledger, body: any) {
  switch (body.action) {
    case 'party': {
      const name = label(body.name),
        vertical = label(body.vertical);
      const aliases = String(body.aliases || '')
        .split(',')
        .filter((a) => a.trim())
        .map(label);
      if (aliases.length > 20) throw new Invalid('Use up to 20 aliases.');
      const existing = state.parties.find((p) => p.id === body.id);
      if (body.id && !existing) throw new Invalid('Party not found.');
      if (
        state.parties.some(
          (p) => p !== existing && norm(p.name) === norm(name) && norm(p.vertical) === norm(vertical),
        )
      )
        throw new Invalid('Party already exists in this vertical.');
      const party = {
        id: existing?.id || randomUUID(),
        name,
        vertical: state.parties.find((p) => norm(p.vertical) === norm(vertical))?.vertical || vertical,
        aliases,
      };
      if (existing) Object.assign(existing, party);
      else state.parties.push(party);
      break;
    }
    case 'classify': {
      const entry = state.entries.find((e) => e.id === body.id);
      if (!entry) throw new Invalid('Transaction not found.');
      const category = body.statutory === '' ? '' : label(body.statutory);
      const product = body.product === '' ? '' : label(body.product);
      if(body.quantity!==undefined){
         const quantity=body.quantity===''?undefined:Number(body.quantity);
         if(quantity!==undefined&&(!Number.isFinite(quantity)||quantity<=0))throw new Invalid('Enter a positive quantity or leave it blank.');
         entry.quantity=quantity;
       }
       entry.statutory = category;
      entry.product = product
        ? state.entries.find((e) => e.product && norm(e.product) === norm(product))?.product || product
        : '';
      break;
    }
    case 'assign': {
      if (body.partyId !== '' && !state.parties.some((p) => p.id === body.partyId))
        throw new Invalid('Choose a listed party.');
      const entry = state.entries.find((e) => e.id === body.id);
      if (!entry) throw new Invalid('Transaction not found.');
      entry.partyId = body.partyId;
      break;
    }
    case 'match': {
      for (const e of state.entries) if (!e.partyId) e.partyId = matchParty(e.narration, state.parties);
      break;
    }
    case 'removeImport': {
      if (!state.imports.some((b) => b.id === body.id)) throw new Invalid('Statement not found.');
      state.entries = state.entries.filter((e) => e.batch !== body.id);
      state.imports = state.imports.filter((b) => b.id !== body.id);
      break;
    }
    default:
      throw new Invalid('Unknown ledger action.');
  }
}
export function createOwnerLedgerRouter(deps: Deps) {
  const router = express.Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { files: 1, fileSize: 10 * 1024 * 1024, fields: 5, fieldSize: 256 },
  }).single('statement');
  router.use(async (req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
      const user = token ? await deps.getUser(token) : null;
      if (
        !user ||
        user.username.toLowerCase() !== 'ana' ||
        ![user.role, ...(user.roles || [])].includes('Data Analyst')
      ) {
        res.status(403).json({ message: 'Owner access required.' });
        return;
      }
      res.locals.owner = user.id;
      next();
    } catch {
      res.status(503).json({ message: 'Cannot verify access.' });
    }
  });
  router.use('/daily',createDailyRouter(deps));
  const handle: express.RequestHandler = async (req, res) => {
    try {
      const owner = res.locals.owner,
        write = req.method === 'POST',
        body = req.body || {};
      let parsed: BankRow[] = [];
      if (req.path === '/statement') {
        if (!req.file) throw new Invalid('Choose a statement up to 10 MB.');
        try {
          parsed = await parseStatement(req.file);
        } catch (e) {
          throw new Invalid((e as Error).message);
        }
      }
      const result = await deps.transaction(async (db) => {
        const empty: Ledger = { parties: [], entries: [], imports: [] };
        if (write)
          await db.query(
            'INSERT INTO ana_bank_ledgers(owner_id,ledger) VALUES($1,$2) ON CONFLICT DO NOTHING',
            [owner, empty],
          );
        const row = (
          await db.query(
            'SELECT ledger,revision FROM ana_bank_ledgers WHERE owner_id=$1' + (write ? ' FOR UPDATE' : ''),
            [owner],
          )
        ).rows[0];
        const state: Ledger = row?.ledger || empty,
          revision = Number(row?.revision || 0);
        if (!write) return { ...state, revision };
        if (String(revision) !== String(body.revision))
          throw new Invalid('Ledger changed. Refresh and review again.');
        if (req.file) {
          const account = label(body.account);
          const preview = prepare(state, account, parsed);
          if (body.statutory) {
            const category = label(body.statutory);
            for (const e of preview.entries) e.statutory = category;
          }
          if (body.action === 'preview') return preview;
          if (body.action !== 'import' || !preview.entries.length)
            throw new Invalid('No new entries to import.');
          const id = randomUUID();
          state.imports.unshift({
            id,
            account,
            file: req.file.originalname.slice(0, 150),
            at: new Date().toISOString(),
            count: preview.entries.length,
          });
          state.entries = state.entries.concat(preview.entries.map((e) => ({ ...e, batch: id })));
        } else change(state, body);
        await db.query('UPDATE ana_bank_ledgers SET ledger=$1,revision=revision+1 WHERE owner_id=$2', [
          state,
          owner,
        ]);
        return { ...state, revision: revision + 1 };
      });
      res.json(result);
    } catch (e) {
      res
        .status(e instanceof Invalid ? 400 : 500)
        .json({ message: e instanceof Invalid ? e.message : 'Ledger unavailable. Please retry.' });
    }
  };
  router.get('/', handle);
  router.post('/', handle);
  router.post(
    '/statement',
    (req, res, next) =>
      upload(req, res, (err) => {
        if (err) res.status(400).json({ message: 'Choose one file up to 10 MB.' });
        else next();
      }),
    handle,
  );
  return router;
}
