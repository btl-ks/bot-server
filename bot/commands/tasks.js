import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';
import { InlineKeyboard } from 'grammy';
import { reload } from '../../tasks/scheduler.js';
import { loadTask } from '../../tasks/loader.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = join(__dirname, '../../config/tasks.config.json');

function readConfig() {
  return JSON.parse(readFileSync(CONFIG_PATH, 'utf-8'));
}

function writeConfig(cfg) {
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf-8');
}

export function registerTaskCommands(bot) {
  bot.command('tasks', (ctx) => {
    try {
      const { tasks } = readConfig();
      if (!tasks.length) return ctx.reply('📭 暂无任务配置');
      const lines = ['📋 定时任务列表\n'];
      for (const t of tasks) {
        const status = t.enabled === false ? '🔴 禁用' : '🟢 启用';
        lines.push(`${status} [${t.id}]\n   ⏰ ${t.schedule}`);
      }
      ctx.reply(lines.join('\n'));
    } catch {
      ctx.reply('❌ 读取任务配置失败');
    }
  });

  bot.command('taskon', async (ctx) => {
    const id = ctx.match?.trim();
    if (!id) return ctx.reply('用法：/taskon <任务ID>');
    try {
      const cfg = readConfig();
      const task = cfg.tasks.find(t => t.id === id);
      if (!task) return ctx.reply(`⚠️ 未找到任务 "${id}"`);
      task.enabled = true;
      writeConfig(cfg);
      await reload();
      await ctx.reply(`✅ 任务 "${id}" 已启用`);
    } catch {
      await ctx.reply('❌ 操作失败');
    }
  });

  bot.command('taskoff', async (ctx) => {
    const id = ctx.match?.trim();
    if (!id) return ctx.reply('用法：/taskoff <任务ID>');
    try {
      const cfg = readConfig();
      const task = cfg.tasks.find(t => t.id === id);
      if (!task) return ctx.reply(`⚠️ 未找到任务 "${id}"`);
      task.enabled = false;
      writeConfig(cfg);
      await reload();
      await ctx.reply(`✅ 任务 "${id}" 已禁用`);
    } catch {
      await ctx.reply('❌ 操作失败');
    }
  });

  bot.command('taskrun', async (ctx) => {
    const id = ctx.match?.trim();

    // No argument — show inline keyboard to pick a task
    if (!id) {
      const { tasks } = readConfig();
      if (!tasks.length) return ctx.reply('📭 暂无任务配置');

      const keyboard = new InlineKeyboard();
      for (const t of tasks) {
        const icon = t.enabled === false ? '🔴' : '🟢';
        keyboard.text(`${icon} ${t.id}`, `taskrun:${t.id}`).row();
      }
      return ctx.reply('选择要立即运行的任务：', { reply_markup: keyboard });
    }

    await runTask(ctx, id);
  });

  // Handle inline button callback
  bot.callbackQuery(/^taskrun:(.+)$/, async (ctx) => {
    const id = ctx.match[1];
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(`▶️ 正在运行任务 "${id}"...`);
    try {
      const { tasks } = readConfig();
      const taskCfg = tasks.find(t => t.id === id);
      if (!taskCfg) { await ctx.editMessageText(`⚠️ 未找到任务 "${id}"`); return; }

      const taskInstance = await loadTask(id, taskCfg.schedule);
      await taskInstance.run();
      await ctx.editMessageText(`✅ 任务 "${id}" 执行完成`);
    } catch (e) {
      console.error('taskrun error:', e);
      await ctx.editMessageText(`❌ 任务执行失败: ${e.message}`);
    }
  });
}

async function runTask(ctx, id) {
  try {
    const { tasks } = readConfig();
    const taskCfg = tasks.find(t => t.id === id);
    if (!taskCfg) return ctx.reply(`⚠️ 未找到任务 "${id}"`);

    const taskInstance = await loadTask(id, taskCfg.schedule);
    await ctx.reply(`▶️ 正在运行任务 "${id}"...`);
    await taskInstance.run();
    await ctx.reply(`✅ 任务 "${id}" 执行完成`);
  } catch (e) {
    console.error('taskrun error:', e);
    await ctx.reply(`❌ 任务执行失败: ${e.message}`);
  }
}
