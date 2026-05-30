import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_DIR = join(__dirname, '../../data');
const DB_PATH = join(DB_DIR, 'ledger.db');

let db;

function getDb() {
  if (db) return db;
  mkdirSync(DB_DIR, { recursive: true });
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS income (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id     TEXT    NOT NULL,
      year_month  TEXT    NOT NULL,
      currency    TEXT    NOT NULL CHECK(currency IN ('CNY','JPY')),
      amount      REAL    NOT NULL,
      note        TEXT,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
    );
    CREATE TABLE IF NOT EXISTS expense (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id     TEXT    NOT NULL,
      date        TEXT    NOT NULL,
      year_month  TEXT    NOT NULL,
      category    TEXT    NOT NULL,
      frequency   TEXT    NOT NULL CHECK(frequency IN ('monthly','daily')),
      amount      REAL    NOT NULL,
      note        TEXT,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
    );
  `);
  return db;
}

export function addIncome(chatId, yearMonth, currency, amount, note = null) {
  return getDb()
    .prepare('INSERT INTO income (chat_id,year_month,currency,amount,note) VALUES (?,?,?,?,?)')
    .run(chatId, yearMonth, currency, amount, note);
}

export function addExpense(chatId, date, category, frequency, amount, note = null) {
  const yearMonth = date.slice(0, 7);
  return getDb()
    .prepare('INSERT INTO expense (chat_id,date,year_month,category,frequency,amount,note) VALUES (?,?,?,?,?,?,?)')
    .run(chatId, date, yearMonth, category, frequency, amount, note);
}

export function getMonthlyReport(chatId, yearMonth) {
  const db = getDb();
  return {
    incomes: db
      .prepare('SELECT currency, SUM(amount) AS total FROM income WHERE chat_id=? AND year_month=? GROUP BY currency')
      .all(chatId, yearMonth),
    monthlyExpenses: db
      .prepare(`SELECT category, SUM(amount) AS total FROM expense
                WHERE chat_id=? AND year_month=? AND frequency='monthly' GROUP BY category`)
      .all(chatId, yearMonth),
    dailyExpenses: db
      .prepare(`SELECT category, SUM(amount) AS total FROM expense
                WHERE chat_id=? AND year_month=? AND frequency='daily' GROUP BY category`)
      .all(chatId, yearMonth),
  };
}

export function getRecentIncomes(chatId, yearMonth, limit = 10) {
  return getDb()
    .prepare('SELECT * FROM income WHERE chat_id=? AND year_month=? ORDER BY created_at DESC LIMIT ?')
    .all(chatId, yearMonth, limit);
}

export function getRecentExpenses(chatId, yearMonth, limit = 20) {
  return getDb()
    .prepare('SELECT * FROM expense WHERE chat_id=? AND year_month=? ORDER BY date DESC,created_at DESC LIMIT ?')
    .all(chatId, yearMonth, limit);
}

export function deleteIncome(chatId, id) {
  return getDb().prepare('DELETE FROM income WHERE id=? AND chat_id=?').run(id, chatId);
}

export function deleteExpense(chatId, id) {
  return getDb().prepare('DELETE FROM expense WHERE id=? AND chat_id=?').run(id, chatId);
}

// 数据库中最新一条记录的时间（用于与 GDrive 备份时间比较）
export function getLatestRecordTime() {
  const row = getDb().prepare(`
    SELECT MAX(ts) AS ts FROM (
      SELECT created_at AS ts FROM income
      UNION ALL
      SELECT created_at AS ts FROM expense
    )
  `).get();
  return row?.ts ?? null; // "YYYY-MM-DD HH:MM:SS" localtime，无数据时 null
}

// 全量查询（备份用，chatId=null 时返回所有用户数据）
export function getAllIncomes(chatId = null) {
  const db = getDb();
  return chatId
    ? db.prepare('SELECT * FROM income WHERE chat_id=? ORDER BY year_month,created_at').all(chatId)
    : db.prepare('SELECT * FROM income ORDER BY year_month,created_at').all();
}

export function getAllExpenses(chatId = null) {
  const db = getDb();
  return chatId
    ? db.prepare('SELECT * FROM expense WHERE chat_id=? ORDER BY date,created_at').all(chatId)
    : db.prepare('SELECT * FROM expense ORDER BY date,created_at').all();
}

// 导入（INSERT OR IGNORE 保证幂等，不覆盖已有数据）
export function importIncomeRow(row) {
  return getDb()
    .prepare('INSERT OR IGNORE INTO income (id,chat_id,year_month,currency,amount,note,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(row.id, row.chat_id, row.year_month, row.currency, Number(row.amount), row.note || null, row.created_at);
}

export function importExpenseRow(row) {
  return getDb()
    .prepare('INSERT OR IGNORE INTO expense (id,chat_id,date,year_month,category,frequency,amount,note,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(row.id, row.chat_id, row.date, row.year_month, row.category, row.frequency, Number(row.amount), row.note || null, row.created_at);
}
