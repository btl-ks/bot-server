import { Bot } from 'grammy';
import https from 'node:https';
import config from '../config.js';
import { registerFundCommands } from './commands/fund.js';
import { registerTaskCommands } from './commands/tasks.js';
import { registerLedgerCommands } from './commands/ledger.js';
import { loadState } from './state.js';

const BOT_TOKEN = process.env.BOT_TOKEN ?? config.BOT_TOKEN;
if (!BOT_TOKEN) throw new Error('BOT_TOKEN not found in config');

// Force IPv4 — local IPv6 routing may not reach Telegram
const ipv4Agent = new https.Agent({ family: 4 });

export const bot = new Bot(BOT_TOKEN, {
  client: { baseFetchConfig: { agent: ipv4Agent } },
});

const HELP_TEXT = `🤖 Bot Server

📊 基金监控命令：
/add <代码>        添加基金监控
/addall <代码...>  批量添加基金
/remove <代码>     移除基金监控
/list              查看监控列表

⏰ 定时任务命令：
/tasks             查看所有任务
/taskon <id>       启用任务
/taskoff <id>      禁用任务
/taskrun <id>      立即运行任务

💰 收支记账命令：
/income            记录收入（人民币/日元）
/expense           记录支出（房租/水电/交通等）
/report [YYYY-MM]  月度收支报告
/ledger [YYYY-MM]  查看明细记录
/sync              与 Google Drive 双向同步
/del_income <id>   删除收入记录
/del_expense <id>  删除支出记录

/help              显示此帮助`;

bot.command(['start', 'help'], (ctx) => ctx.reply(HELP_TEXT));

registerFundCommands(bot);
registerTaskCommands(bot);
registerLedgerCommands(bot);

export function startBot() {
  loadState();
  bot.start();
  console.log('[Bot] 已启动');
  return bot;
}
