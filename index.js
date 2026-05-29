import { scheduler, terminate } from './tasks/scheduler.js';
import { startBot, bot } from './bot/index.js';
import { setBot } from './services.js';
import { startApiServer } from './api/index.js';
import config from './config.js';

const PORT = config.API_PORT ?? 3000;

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
