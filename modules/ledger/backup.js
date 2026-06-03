import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFileSync, readFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../../config.js';
import { getAllIncomes, getAllExpenses, importIncomeRow, importExpenseRow, getLatestRecordTime } from './db.js';

const execAsync = promisify(exec);

const __dirname = dirname(fileURLToPath(import.meta.url));
const BACKUP_DIR = join(__dirname, '../../data/backup');
const GDRIVE_REMOTE = config.GDRIVE_REMOTE ?? 'gdrive:bot-backup/ledger';

// 日本时间时间戳，格式 YYYY-MM-DD_HHmmss
function nowTag() {
  const jst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return jst.toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '');
}

function toCsv(rows, cols) {
  const esc = v => {
    const s = v == null ? '' : String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n');
}

function parseCsv(text) {
  const lines = text.trim().split('\n');
  const headers = lines[0].split(',');
  return lines.slice(1).filter(Boolean).map(line => {
    const vals = line.split(',');
    return Object.fromEntries(headers.map((h, i) => [h, vals[i]?.replace(/^"|"$/g, '') ?? '']));
  });
}

// ── 导出 CSV ─────────────────────────────────────────────────────────────

export function exportCsv(chatId = null) {
  mkdirSync(BACKUP_DIR, { recursive: true });
  const tag = nowTag();

  const incomeFile  = join(BACKUP_DIR, `income_${tag}.csv`);
  const expenseFile = join(BACKUP_DIR, `expense_${tag}.csv`);

  writeFileSync(incomeFile, toCsv(
    getAllIncomes(chatId),
    ['id', 'chat_id', 'year_month', 'currency', 'amount', 'note', 'created_at']
  ));
  writeFileSync(expenseFile, toCsv(
    getAllExpenses(chatId),
    ['id', 'chat_id', 'date', 'year_month', 'category', 'frequency', 'amount', 'note', 'created_at']
  ));

  return { incomeFile, expenseFile, tag };
}

// ── Google Drive 上传 ──────────────────────────────────────────────────────

export async function uploadToGdrive(incomeFile, expenseFile) {
  await execAsync(`rclone copy "${incomeFile}" "${GDRIVE_REMOTE}/"`);
  await execAsync(`rclone copy "${expenseFile}" "${GDRIVE_REMOTE}/"`);
}

// ── Google Drive 下载 ──────────────────────────────────────────────────────

export async function syncFromGdrive() {
  mkdirSync(BACKUP_DIR, { recursive: true });
  await execAsync(`rclone copy "${GDRIVE_REMOTE}/" "${BACKUP_DIR}/"`);
}

// ── 导入最新备份 ───────────────────────────────────────────────────────────
// 找 backup 目录里时间戳最新的文件，INSERT OR IGNORE 写入 DB（幂等）

export function importLatestBackup() {
  if (!existsSync(BACKUP_DIR)) return { income: 0, expense: 0 };

  const files = readdirSync(BACKUP_DIR);
  const latest = prefix => files.filter(f => f.startsWith(prefix) && f.endsWith('.csv')).sort().at(-1);

  let income = 0, expense = 0;

  const incomeFile = latest('income_');
  if (incomeFile) {
    for (const row of parseCsv(readFileSync(join(BACKUP_DIR, incomeFile), 'utf-8')))
      income += importIncomeRow(row).changes;
  }

  const expenseFile = latest('expense_');
  if (expenseFile) {
    for (const row of parseCsv(readFileSync(join(BACKUP_DIR, expenseFile), 'utf-8')))
      expense += importExpenseRow(row).changes;
  }

  return { income, expense, incomeFile, expenseFile };
}

// ── 双向智能同步 ────────────────────────────────────────────────────────────
// 比较 GDrive 最新 CSV 时间戳 vs 本地 DB 最新记录时间，谁新谁赢

async function getLatestGdriveTag() {
  const { stdout } = await execAsync(`rclone lsf "${GDRIVE_REMOTE}/"`);
  const files = stdout.trim().split('\n').filter(f => f.startsWith('income_') && f.endsWith('.csv'));
  if (!files.length) return null;
  return files.sort().at(-1).match(/income_(.+)\.csv/)?.[1] ?? null; // "2026-05-30_063000"
}

// 统一按 JST 解析，保证两端比较一致
function toDate(str) {
  if (!str) return null;
  // GDrive tag: "2026-05-30_063000" → "2026-05-30T06:30:00+09:00"
  // DB time:    "2026-05-30 06:30:00" → "2026-05-30T06:30:00+09:00"
  const s = str.includes('_')
    ? str.replace(/_(\d{2})(\d{2})(\d{2})$/, 'T$1:$2:$3')
    : str.replace(' ', 'T');
  return new Date(s + '+09:00');
}

export async function smartSync() {
  let gdriveTag = null;
  try { gdriveTag = await getLatestGdriveTag(); } catch { /* rclone 未配置或无网络 */ }

  const dbTimeStr  = getLatestRecordTime();
  const gdriveDate = toDate(gdriveTag);
  const dbDate     = toDate(dbTimeStr);

  // 两端无数据
  if (!gdriveDate && !dbDate)
    return { action: 'nothing', reason: '两端均无数据' };

  // 只有 GDrive 有数据 → 导入
  if (gdriveDate && !dbDate) {
    console.log('[备份] 开始从 GDrive 下载...');
    await syncFromGdrive();
    console.log('[备份] 下载完成，开始导入...');
    return { action: 'import', ...importLatestBackup() };
  }

  // 只有本地有数据 → 上传
  if (dbDate && !gdriveDate) {
    const { incomeFile, expenseFile, tag } = exportCsv();
    console.log('[备份] 开始上传至 GDrive...');
    await uploadToGdrive(incomeFile, expenseFile);
    console.log('[备份] 上传完成');
    return { action: 'upload', tag };
  }

  // 两端都有数据：比较时间
  if (gdriveDate > dbDate) {
    console.log('[备份] 开始从 GDrive 下载...');
    await syncFromGdrive();
    console.log('[备份] 下载完成，开始导入...');
    return { action: 'import', ...importLatestBackup() };
  }

  if (dbDate > gdriveDate) {
    const { incomeFile, expenseFile, tag } = exportCsv();
    console.log('[备份] 开始上传至 GDrive...');
    await uploadToGdrive(incomeFile, expenseFile);
    console.log('[备份] 上传完成');
    return { action: 'upload', tag };
  }

  return { action: 'nothing', reason: '数据已是最新' };
}
