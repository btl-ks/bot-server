import { fetchFundInfo, fmtLimit, nowStr } from '../../modules/fund/index.js';
import { getUserFunds, saveState } from '../state.js';

export function registerFundCommands(bot) {
  bot.command('add', async (ctx) => {
    const code = ctx.match?.trim();
    if (!code) return ctx.reply('用法：/add 018147');

    const chatId = String(ctx.chat.id);
    try {
      const { name, limit } = await fetchFundInfo(code);
      const funds = getUserFunds(chatId);
      funds[code] = { name, limit, updated: nowStr() };
      await saveState();

      const icon = limit === Infinity ? '🟢' : limit === 0 ? '🔴' : '🟡';
      await ctx.reply(`✅ 已加入监控\n\n📌 名称：${name}\n🆔 代码：${code}\n${icon} 当前额度：${fmtLimit(limit)}`);
    } catch (e) {
      console.error(`add error ${code}:`, e);
      await ctx.reply(`❌ 获取基金信息失败：${code}`);
    }
  });

  bot.command('addall', async (ctx) => {
    const raw = ctx.match ?? '';
    const codes = [...new Set(raw.match(/\d{6}/g) ?? [])];
    if (!codes.length) return ctx.reply('未识别到基金代码');

    const chatId = String(ctx.chat.id);
    const funds = getUserFunds(chatId);
    const timestamp = nowStr();

    const lines = await Promise.all(
      codes.map(async (code) => {
        try {
          const { name, limit } = await fetchFundInfo(code);
          funds[code] = { name, limit, updated: timestamp };
          return `✔ ${name} 🆔: ${code}`;
        } catch (e) {
          console.error(`addall error ${code}:`, e);
          return `✗ ${code} 获取失败`;
        }
      })
    );

    await saveState();
    await ctx.reply('📦 批量添加完成\n\n' + lines.join('\n'));
  });

  bot.command('remove', async (ctx) => {
    const code = ctx.match?.trim();
    if (!code) return ctx.reply('用法：/remove 018147');

    const chatId = String(ctx.chat.id);
    const funds = getUserFunds(chatId);

    if (code in funds) {
      const { name } = funds[code];
      delete funds[code];
      await saveState();
      await ctx.reply(`🗑 已移除监控\n\n📌 ${name}\n🆔 ${code}`);
    } else {
      await ctx.reply('⚠️ 未找到该基金');
    }
  });

  bot.command('list', async (ctx) => {
    const chatId = String(ctx.chat.id);
    const funds = getUserFunds(chatId);
    const entries = Object.entries(funds);

    if (!entries.length) return ctx.reply('📭 监控列表为空');

    const lines = ['📊 基金监控（含更新时间）'];
    for (const [code, v] of entries) {
      const icon = v.limit === Infinity ? '🟢' : v.limit === 0 ? '🔴' : '🟡';
      lines.push('', `${icon} ${v.name}`, `   🆔 ${code}`, `   💰 ${fmtLimit(v.limit)}`, `   ⏱ ${v.updated ?? '未知时间'}`);
    }
    await ctx.reply(lines.join('\n'));
  });
}
