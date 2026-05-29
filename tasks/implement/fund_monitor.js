import { getBot } from '../../services.js';
import { state, saveState } from '../../bot/state.js';
import { fetchFundInfo, checkEvent, nowStr } from '../../modules/fund/index.js';

export class FundMonitorTask {
  constructor(schedule) {
    this._schedule = schedule;
  }

  name() { return '基金监控'; }
  schedule() { return this._schedule; }

  async run() {
    const bot = getBot();
    if (!bot) return;

    const codeToUsers = {};
    for (const [chatId, userData] of Object.entries(state.users ?? {})) {
      for (const code of Object.keys(userData.funds ?? {})) {
        (codeToUsers[code] ??= []).push(chatId);
      }
    }

    if (!Object.keys(codeToUsers).length) return;

    const timestamp = nowStr();

    await Promise.all(
      Object.entries(codeToUsers).map(async ([code, chatIds]) => {
        try {
          const { limit: newLimit } = await fetchFundInfo(code);
          if (newLimit == null) return;

          for (const chatId of chatIds) {
            const info = state.users?.[chatId]?.funds?.[code];
            if (!info) continue;

            const oldLimit = info.limit;
            if (newLimit !== oldLimit) {
              const msg = checkEvent(info.name, oldLimit, newLimit);
              if (msg) await bot.api.sendMessage(chatId, msg);
              state.users[chatId].funds[code].limit = newLimit;
            }
            state.users[chatId].funds[code].updated = timestamp;
          }
        } catch (e) {
          console.error(`[基金监控] ${code} 检查失败:`, e.message);
        }
      })
    );

    await saveState();
  }
}
