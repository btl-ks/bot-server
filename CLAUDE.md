# CLAUDE.md — bot-server

## 运行时

- **Node.js ESM**：`"type": "module"`，所有文件使用 `import/export`，无 CommonJS。
- 启动命令：`npm start`（即 `node index.js`）。
- 入口 `index.js` 依次启动：任务调度器 → Bot（long polling）→ REST API。

## 配置加载

`config.js` 优先加载 `config/config.local.json`，不存在则回退到 `config/config.json`。
敏感 key 均在此处（`BOT_TOKEN`、`BARK_KEY`、Cookie 等），`config.local.json` 已 git 忽略。
环境变量 `BOT_TOKEN` 可覆盖配置文件中的同名字段。

## Bot（grammY）

- Bot 实例在 `bot/index.js` 创建并导出，通过 `services.js` 的 `setBot/getBot` 跨模块共享。
- 强制 IPv4（`https.Agent({ family: 4 })`），避免本地 IPv6 无法连接 Telegram。
- 所有命令注册函数均接收 `bot` 实例作为参数，在 `bot/index.js` 统一调用：
  ```
  registerFundCommands(bot)
  registerTaskCommands(bot)
  registerLedgerCommands(bot)
  ```
- 新增命令模块：在 `bot/commands/` 下新建文件，导出 `registerXxxCommands(bot)`，在 `bot/index.js` 引入并调用，同时更新 `HELP_TEXT`。

## 定时任务系统

```
tasks/
  scheduler.js       — cron 调度引擎（node-cron），导出 scheduler() / terminate() / reload()
  loader.js          — 动态 import implement/<id>.js，按 id 实例化任务类
  implement/<id>.js  — 任务实现，导出一个类，需有 name() / schedule() / run() 方法
```

任务类约定：
```js
export class XxxTask {
  constructor(schedule) { this._schedule = schedule; }
  name()     { return '显示名'; }
  schedule() { return this._schedule; }
  async run() { /* 业务逻辑 */ }
}
```

任务 id 即文件名（不含 `.js`），与 `config/tasks.config.json` 中的 `id` 字段对应。

## 收支记账模块

### 数据库层 `modules/ledger/db.js`

- 使用 `better-sqlite3`（同步 API），数据库文件存放于 `data/ledger.db`（git 忽略）。
- 两张表：`income`（收入，支持 CNY / JPY）和 `expense`（支出，按 `frequency` 区分月度/日常）。
- 导出纯函数：`addIncome` / `addExpense` / `getMonthlyReport` / `getRecentIncomes` / `getRecentExpenses` / `deleteIncome` / `deleteExpense`，均接收 `chatId` 作为第一参数以隔离多用户数据。

### 命令层 `bot/commands/ledger.js`

- 交互状态用模块级 `Map<chatId, session>` 维护，session 结构：`{ type, step, data }`。
- Inline Keyboard callback 数据格式：`<prefix>:<value>`，用正则匹配（`bot.callbackQuery(/^prefix:(.+)$/)`）。
- `bot.on('message:text')` 处理多步文本输入（月份、日期、金额），遇到 `/` 开头的消息自动清除 session。
- 支出货币固定为日元（JPY），收入支持 CNY 和 JPY 双币种。

## REST API `api/index.js`

原生 `node:http`，无框架依赖。路由表：
- `GET /api/tasks` — 读取 `tasks.config.json`
- `PUT /api/tasks/:id` — 更新 `schedule` / `enabled` 字段
- `POST /api/tasks/:id/run` — 异步触发任务（不等待完成）
- `POST /api/reload` — 调用 `scheduler.reload()` 重新加载

## 推送通知

`modules/notifier/index.js` 封装 Bark 推送。需要 `config.BARK_KEY`，任务模块通过 `pushToBark(title, body)` 调用。

## 依赖

| 包 | 用途 |
|----|------|
| `grammy` | Telegram Bot 框架 |
| `node-cron` | cron 调度 |
| `better-sqlite3` | SQLite 同步访问 |
| `cheerio` | HTML 解析（爬虫） |
| `node-fetch` | HTTP 请求 |
| `p-limit` | 并发限制 |

## 注意事项

- 不使用 CommonJS（无 `require`），引入路径需包含 `.js` 扩展名。
- `better-sqlite3` 是同步库，不要在数据库调用上加 `await`。
- 任务调度器在 `SIGINT/SIGTERM` 时通过 `terminate()` 优雅停止，避免直接 `process.exit`。
- 添加新 Inline Keyboard 时，callback data 字符串长度上限为 64 字节（Telegram 限制）。
- `bot.on('message:text', handler)` 注册在命令之前时，handler 必须接收 `next` 参数：无 session 时调用 `return next()`，否则会截断后续命令的中间件链路。
