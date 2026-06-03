import { smartSync } from '../../modules/ledger/backup.js';

export class LedgerBackupTask {
  constructor(schedule) { this._schedule = schedule; }
  name()     { return '收支数据备份'; }
  schedule() { return this._schedule; }

  async run() {
    const result = await smartSync();
    if (result.action === 'upload')
      console.log(`[备份] 本地较新，已上传：${result.tag}`);
    else if (result.action === 'import')
      console.log(`[备份] GDrive 较新，已导入：收入 +${result.income} 条，支出 +${result.expense} 条`);
    else
      console.log(`[备份] ${result.reason}`);
  }
}
