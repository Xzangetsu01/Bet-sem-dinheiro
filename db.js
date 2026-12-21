const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 22 || (maj === 22 && min < 13)) {
  console.error('\nERRO: este site precisa do Node.js 22.13 ou mais novo (você tem ' + process.versions.node + ').\nBaixe a versão LTS em https://nodejs.org e tente de novo.\n');
  process.exit(1);
}
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const file = process.env.DB_PATH || path.join(__dirname, 'data', 'teyvat.db');
fs.mkdirSync(path.dirname(file), { recursive: true });

const db = new DatabaseSync(file);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
// Transação simples (BEGIN/COMMIT), no lugar da que o better-sqlite3 oferecia
db.transaction = (fn) => () => {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
};

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  hash TEXT NOT NULL,
  bal INTEGER NOT NULL DEFAULT 1000,
  wag INTEGER NOT NULL DEFAULT 0,
  best INTEGER NOT NULL DEFAULT 0,
  pity INTEGER NOT NULL DEFAULT 0,
  last_top INTEGER NOT NULL DEFAULT 0,
  played TEXT NOT NULL DEFAULT '{}',
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tx (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game TEXT NOT NULL,
  bet INTEGER NOT NULL,
  payout INTEGER NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tx_uid ON tx(uid, id DESC);
CREATE TABLE IF NOT EXISTS rounds (
  uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game TEXT NOT NULL,
  state TEXT NOT NULL,
  PRIMARY KEY (uid, game)
);
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
`);

// Migração: contas antigas continuam funcionando
const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!cols.includes('streak')) db.exec('ALTER TABLE users ADD COLUMN streak INTEGER NOT NULL DEFAULT 0');
if (!cols.includes('last_daily')) db.exec("ALTER TABLE users ADD COLUMN last_daily TEXT NOT NULL DEFAULT ''");
db.exec(`CREATE TABLE IF NOT EXISTS claims (
  uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL, k TEXT NOT NULL, PRIMARY KEY (uid, day, k));`);

db.meta = (k, init) => {
  const r = db.prepare('SELECT v FROM meta WHERE k=?').get(k);
  if (r) return r.v;
  if (init === undefined) return null;
  db.prepare('INSERT INTO meta(k,v) VALUES(?,?)').run(k, String(init));
  return String(init);
};
// Cofre global fictício (1 trilhão de Mora) e segredo de sessão gerado uma única vez
db.meta('pool', '1000000000000');
db.meta('secret', process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex'));

module.exports = db;
