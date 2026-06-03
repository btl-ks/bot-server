import { InlineKeyboard } from 'grammy';
import {
  addIncome, addExpense,
  getMonthlyReport, getRecentIncomes, getRecentExpenses,
  deleteIncome, deleteExpense,
} from '../../modules/ledger/db.js';
import { smartSync } from '../../modules/ledger/backup.js';

// In-memory session state per chat: chatId → { type, step, data }
const sessions = new Map();

const MONTHLY_CATS = {
  rent:      { label: '🏠 房租',    emoji: '🏠' },
  utilities: { label: '💡 水电燃气', emoji: '💡' },
  health:    { label: '🏥 健康',    emoji: '🏥' },
};
const DAILY_CATS = {
  transport: { label: '🚌 交通', emoji: '🚌' },
  food:      { label: '🍜 饮食', emoji: '🍜' },
  living:    { label: '🛍 生活', emoji: '🛍' },
};
const ALL_CATS = { ...MONTHLY_CATS, ...DAILY_CATS };

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function lastMonth() {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function fmtJPY(n) {
  return `¥${Math.round(n).toLocaleString('ja-JP')}`;
}
function fmtAmount(amount, currency) {
  return currency === 'CNY'
    ? `¥${amount.toFixed(2)}（人民币）`
    : fmtJPY(amount);
}

function monthKb(prefix) {
  const cm = currentMonth(), lm = lastMonth();
  return new InlineKeyboard()
    .text(`📅 本月 ${cm}`, `${prefix}:${cm}`)
    .text(`📅 上月 ${lm}`, `${prefix}:${lm}`)
    .row()
    .text('✏️ 自定义', `${prefix}:custom`);
}

export function registerLedgerCommands(bot) {
  // ── /income ──────────────────────────────────────────────────────────
  bot.command('income', async (ctx) => {
    const chatId = String(ctx.chat.id);
    sessions.set(chatId, { type: 'income', step: 'currency', data: {} });
    await ctx.reply('💰 记录收入\n\n请选择货币单位：', {
      reply_markup: new InlineKeyboard()
        .text('¥ 人民币 (CNY)', 'inc_cur:CNY')
        .text('¥ 日元 (JPY)', 'inc_cur:JPY'),
    });
  });

  bot.callbackQuery(/^inc_cur:(.+)$/, async (ctx) => {
    const chatId = String(ctx.chat.id);
    const s = sessions.get(chatId);
    if (!s || s.type !== 'income') return ctx.answerCallbackQuery();
    s.data.currency = ctx.match[1];
    s.step = 'month';
    await ctx.editMessageText(
      `💰 记录收入（${s.data.currency}）\n\n请选择月份：`,
      { reply_markup: monthKb('inc_mon') }
    );
    await ctx.answerCallbackQuery();
  });

  bot.callbackQuery(/^inc_mon:(.+)$/, async (ctx) => {
    const chatId = String(ctx.chat.id);
    const s = sessions.get(chatId);
    if (!s || s.type !== 'income') return ctx.answerCallbackQuery();
    const val = ctx.match[1];
    if (val === 'custom') {
      s.step = 'month_input';
      await ctx.editMessageText('请输入月份（格式 YYYY-MM，例：2025-05）：');
    } else {
      s.data.yearMonth = val;
      s.step = 'amount';
      await ctx.editMessageText(
        `💰 记录收入（${s.data.currency}）\n月份：${val}\n\n请输入金额：`
      );
    }
    await ctx.answerCallbackQuery();
  });

  // ── /expense ─────────────────────────────────────────────────────────
  bot.command('expense', async (ctx) => {
    const chatId = String(ctx.chat.id);
    sessions.set(chatId, { type: 'expense', step: 'category', data: {} });
    await ctx.reply('💸 记录支出\n\n请选择类别：', {
      reply_markup: new InlineKeyboard()
        .text('🏠 房租',    'exp_cat:rent')
        .text('💡 水电燃气', 'exp_cat:utilities')
        .text('🏥 健康',    'exp_cat:health')
        .row()
        .text('🚌 交通', 'exp_cat:transport')
        .text('🍜 饮食', 'exp_cat:food')
        .text('🛍 生活', 'exp_cat:living'),
    });
  });

  bot.callbackQuery(/^exp_cat:(.+)$/, async (ctx) => {
    const chatId = String(ctx.chat.id);
    const s = sessions.get(chatId);
    if (!s || s.type !== 'expense') return ctx.answerCallbackQuery();
    const cat = ctx.match[1];
    s.data.category = cat;
    s.data.frequency = cat in MONTHLY_CATS ? 'monthly' : 'daily';
    const label = ALL_CATS[cat].label;

    if (s.data.frequency === 'monthly') {
      s.step = 'month';
      await ctx.editMessageText(
        `💸 支出 - ${label}\n\n请选择月份：`,
        { reply_markup: monthKb('exp_mon') }
      );
    } else {
      s.step = 'date';
      const td = todayStr();
      await ctx.editMessageText(
        `💸 支出 - ${label}\n\n请选择日期：`,
        {
          reply_markup: new InlineKeyboard()
            .text(`📅 今天 ${td}`, `exp_dat:${td}`)
            .text('✏️ 自定义', 'exp_dat:custom'),
        }
      );
    }
    await ctx.answerCallbackQuery();
  });

  bot.callbackQuery(/^exp_mon:(.+)$/, async (ctx) => {
    const chatId = String(ctx.chat.id);
    const s = sessions.get(chatId);
    if (!s || s.type !== 'expense') return ctx.answerCallbackQuery();
    const val = ctx.match[1];
    if (val === 'custom') {
      s.step = 'month_input';
      await ctx.editMessageText('请输入月份（格式 YYYY-MM，例：2025-05）：');
    } else {
      s.data.yearMonth = val;
      s.data.date = val + '-01';
      s.step = 'amount';
      const label = ALL_CATS[s.data.category].label;
      await ctx.editMessageText(`💸 支出 - ${label}\n月份：${val}\n\n请输入金额（日元）：`);
    }
    await ctx.answerCallbackQuery();
  });

  bot.callbackQuery(/^exp_dat:(.+)$/, async (ctx) => {
    const chatId = String(ctx.chat.id);
    const s = sessions.get(chatId);
    if (!s || s.type !== 'expense') return ctx.answerCallbackQuery();
    const val = ctx.match[1];
    if (val === 'custom') {
      s.step = 'date_input';
      await ctx.editMessageText('请输入日期（格式 YYYY-MM-DD，例：2025-05-20）：');
    } else {
      s.data.date = val;
      s.data.yearMonth = val.slice(0, 7);
      s.step = 'amount';
      const label = ALL_CATS[s.data.category].label;
      await ctx.editMessageText(`💸 支出 - ${label}\n日期：${val}\n\n请输入金额（日元）：`);
    }
    await ctx.answerCallbackQuery();
  });

  // ── Confirm / Cancel ──────────────────────────────────────────────────
  bot.callbackQuery('ledger_confirm', async (ctx) => {
    const chatId = String(ctx.chat.id);
    const s = sessions.get(chatId);
    if (!s || s.step !== 'confirm') return ctx.answerCallbackQuery();
    sessions.delete(chatId);
    try {
      if (s.type === 'income') {
        addIncome(chatId, s.data.yearMonth, s.data.currency, s.data.amount);
        await ctx.editMessageText(
          `✅ 收入已记录\n\n金额：${fmtAmount(s.data.amount, s.data.currency)}\n月份：${s.data.yearMonth}`
        );
      } else {
        addExpense(chatId, s.data.date, s.data.category, s.data.frequency, s.data.amount);
        const label = ALL_CATS[s.data.category].label;
        await ctx.editMessageText(
          `✅ 支出已记录\n\n类别：${label}\n金额：${fmtJPY(s.data.amount)}\n日期：${s.data.date}`
        );
      }
    } catch (e) {
      await ctx.editMessageText('❌ 保存失败：' + e.message);
    }
    await ctx.answerCallbackQuery('已保存');
  });

  bot.callbackQuery('ledger_cancel', async (ctx) => {
    sessions.delete(String(ctx.chat.id));
    await ctx.editMessageText('❌ 已取消');
    await ctx.answerCallbackQuery('已取消');
  });

  // ── Text message handler for active sessions ──────────────────────────
  bot.on('message:text', async (ctx, next) => {
    const chatId = String(ctx.chat.id);
    const s = sessions.get(chatId);
    if (!s) return next();
    const text = ctx.message.text.trim();
    if (text.startsWith('/')) { sessions.delete(chatId); return next(); }

    if (s.step === 'month_input') {
      if (!/^\d{4}-\d{2}$/.test(text))
        return ctx.reply('❌ 格式错误，请输入 YYYY-MM，例：2025-05');
      s.data.yearMonth = text;
      if (s.type === 'expense') s.data.date = text + '-01';
      s.step = 'amount';
      const hint = s.type === 'income'
        ? `💰 收入（${s.data.currency}）/ ${text}\n\n请输入金额：`
        : `💸 支出 - ${ALL_CATS[s.data.category].label} / ${text}\n\n请输入金额（日元）：`;
      return ctx.reply(hint);
    }

    if (s.step === 'date_input') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text))
        return ctx.reply('❌ 格式错误，请输入 YYYY-MM-DD，例：2025-05-20');
      s.data.date = text;
      s.data.yearMonth = text.slice(0, 7);
      s.step = 'amount';
      const label = ALL_CATS[s.data.category].label;
      return ctx.reply(`💸 支出 - ${label} / ${text}\n\n请输入金额（日元）：`);
    }

    if (s.step === 'amount') {
      const amount = parseFloat(text.replace(/[,，￥¥]/g, ''));
      if (!Number.isFinite(amount) || amount <= 0)
        return ctx.reply('❌ 请输入有效正数金额');
      s.data.amount = amount;
      s.step = 'confirm';
      const kb = new InlineKeyboard().text('✅ 确认', 'ledger_confirm').text('❌ 取消', 'ledger_cancel');
      const preview = s.type === 'income'
        ? `💰 确认记录收入？\n\n货币：${s.data.currency}\n月份：${s.data.yearMonth}\n金额：${fmtAmount(amount, s.data.currency)}`
        : `💸 确认记录支出？\n\n类别：${ALL_CATS[s.data.category].label}\n日期：${s.data.date}\n金额：${fmtJPY(amount)}`;
      return ctx.reply(preview, { reply_markup: kb });
    }
  });

  // ── /report [YYYY-MM] ─────────────────────────────────────────────────
  bot.command('report', async (ctx) => {
    const chatId = String(ctx.chat.id);
    const arg = ctx.match?.trim();
    const ym = arg && /^\d{4}-\d{2}$/.test(arg) ? arg : currentMonth();
    await sendReport(ctx, chatId, ym);
  });

  // ── /ledger [YYYY-MM] — recent entries ────────────────────────────────
  bot.command('ledger', async (ctx) => {
    const chatId = String(ctx.chat.id);
    const arg = ctx.match?.trim();
    const ym = arg && /^\d{4}-\d{2}$/.test(arg) ? arg : currentMonth();

    const incomes  = getRecentIncomes(chatId, ym);
    const expenses = getRecentExpenses(chatId, ym);

    if (!incomes.length && !expenses.length)
      return ctx.reply(`📭 ${ym} 暂无记录`);

    const lines = [`📋 ${ym} 明细\n`];
    if (incomes.length) {
      lines.push('💰 收入：');
      for (const r of incomes)
        lines.push(`  #${r.id} ${fmtAmount(r.amount, r.currency)}${r.note ? '  ' + r.note : ''}`);
      lines.push('');
    }
    if (expenses.length) {
      lines.push('💸 支出：');
      for (const r of expenses) {
        const cat = ALL_CATS[r.category];
        lines.push(`  #${r.id} ${cat?.emoji ?? ''} ${cat?.label.replace(/^.{2}\s/, '') ?? r.category}  ${fmtJPY(r.amount)}  ${r.date}${r.note ? '  ' + r.note : ''}`);
      }
      lines.push('');
    }
    lines.push('🗑 删除：/del_income <id>  /del_expense <id>');
    await ctx.reply(lines.join('\n'));
  });

  // ── /sync — 手动触发双向同步 ──────────────────────────────────────────────
  bot.command('sync', async (ctx) => {
    await ctx.reply('🔄 正在与 Google Drive 同步...');
    try {
      const r = await smartSync();
      if (r.action === 'upload')
        await ctx.reply(`✅ 本地数据较新\n已上传备份：${r.tag}`);
      else if (r.action === 'import')
        await ctx.reply(`✅ Google Drive 数据较新\n已导入：收入 +${r.income} 条，支出 +${r.expense} 条`);
      else
        await ctx.reply(`✅ ${r.reason}`);
    } catch (e) {
      await ctx.reply(`❌ 同步失败：${e.message}`);
    }
  });

  // ── Delete commands ───────────────────────────────────────────────────
  bot.command('del_income', async (ctx) => {
    const chatId = String(ctx.chat.id);
    const id = parseInt(ctx.match?.trim() ?? '');
    if (!id) return ctx.reply('用法：/del_income <id>');
    const r = deleteIncome(chatId, id);
    await ctx.reply(r.changes ? `✅ 已删除收入 #${id}` : `❌ 未找到记录 #${id}`);
  });

  bot.command('del_expense', async (ctx) => {
    const chatId = String(ctx.chat.id);
    const id = parseInt(ctx.match?.trim() ?? '');
    if (!id) return ctx.reply('用法：/del_expense <id>');
    const r = deleteExpense(chatId, id);
    await ctx.reply(r.changes ? `✅ 已删除支出 #${id}` : `❌ 未找到记录 #${id}`);
  });
}

async function sendReport(ctx, chatId, ym) {
  const { incomes, monthlyExpenses, dailyExpenses } = getMonthlyReport(chatId, ym);
  if (!incomes.length && !monthlyExpenses.length && !dailyExpenses.length)
    return ctx.reply(`📭 ${ym} 暂无记录`);

  const lines = [`📊 ${ym} 月度收支报告\n`];

  if (incomes.length) {
    lines.push('💰 收入');
    for (const r of incomes)
      lines.push(`   ${fmtAmount(r.total, r.currency)}`);
    lines.push('');
  }

  if (monthlyExpenses.length) {
    lines.push('🗓 月度固定支出');
    let sub = 0;
    for (const r of monthlyExpenses) {
      const cat = MONTHLY_CATS[r.category];
      lines.push(`   ${cat?.emoji ?? ''} ${cat?.label.replace(/^.{2}\s/, '') ?? r.category}：${fmtJPY(r.total)}`);
      sub += r.total;
    }
    lines.push(`   小计：${fmtJPY(sub)}`);
    lines.push('');
  }

  if (dailyExpenses.length) {
    lines.push('📅 日常支出');
    let sub = 0;
    for (const r of dailyExpenses) {
      const cat = DAILY_CATS[r.category];
      lines.push(`   ${cat?.emoji ?? ''} ${cat?.label.replace(/^.{2}\s/, '') ?? r.category}：${fmtJPY(r.total)}`);
      sub += r.total;
    }
    lines.push(`   小计：${fmtJPY(sub)}`);
    lines.push('');
  }

  const totalExp = [...monthlyExpenses, ...dailyExpenses].reduce((s, r) => s + r.total, 0);
  lines.push('─'.repeat(22));
  lines.push(`📤 总支出：${fmtJPY(totalExp)}`);
  for (const r of incomes)
    lines.push(`📥 总收入：${fmtAmount(r.total, r.currency)}`);

  const jpyIncome = incomes.find(r => r.currency === 'JPY');
  if (jpyIncome) {
    const bal = jpyIncome.total - totalExp;
    lines.push(`💹 结余(JPY)：${bal >= 0 ? '+' : ''}${fmtJPY(bal)}`);
  }

  await ctx.reply(lines.join('\n'));
}
