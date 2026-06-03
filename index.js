const _log = console.log.bind(console);
console.log = (...args) => _log(`[${new Date().toLocaleString('ja-JP', { hour12: false })}]`, ...args);

import { scheduler, terminate } from './tasks/scheduler.js';
import { startBot, bot } from './bot/index.js';
import { setBot } from './services.js';
import { startApiServer } from './api/index.js';
import { smartSync } from './modules/ledger/backup.js';
import config from './config.js';

const PORT = config.API_PORT ?? 3000;

// 启动前智能同步：谁新用谁
try {
  console.log('[备份] 检查数据同步状态...');
  const r = await smartSync();
  if (r.action === 'upload')
    console.log(`[备份] 本地较新，已上传：${r.tag}`);
  else if (r.action === 'import')
    console.log(`[备份] GDrive 较新，已导入：收入 +${r.income} 条，支出 +${r.expense} 条`);
  else
    console.log(`[备份] ${r.reason}`);
} catch (e) {
  console.warn('[备份] 同步跳过（rclone 未配置或网络错误）:', e.message);
}

await scheduler();

setBot(bot);
startBot();

startApiServer(PORT);

function gracefulShutdown() {
  console.log('[系统] 正在停止服务...');
  terminate();
  bot.stop();
  console.log('[系统] 服务已安全退出');
  process.exit(0);
}

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
