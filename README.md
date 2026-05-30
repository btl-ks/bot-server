# bot-server

一个基于 [grammY](https://grammy.dev) 的 Telegram Bot 服务，集成基金监控、定时任务调度、REST 管理 API 以及交互式收支记账功能。

## 功能模块

| 模块 | 说明 |
|------|------|
| 基金监控 | 订阅基金代码，定时推送额度变化 |
| 定时任务 | cron 调度多任务（知识星球、喝水提醒、基金监控等） |
| REST API | HTTP 接口管理任务配置，支持远程触发 |
| 收支记账 | 交互式记录收入/支出，SQLite 持久化，月度报表 |

## 项目结构

```
bot-server/
├── index.js                  # 入口：启动 Bot + 调度器 + API
├── config.js                 # 配置加载（优先 config.local.json）
├── services.js               # Bot 实例共享 (getBot/setBot)
├── config/
│   ├── config.json           # 默认配置模板
│   ├── config.local.json     # 本地配置（git 忽略）
│   └── tasks.config.json     # 任务 cron 配置
├── bot/
│   ├── index.js              # Bot 初始化，注册所有命令
│   ├── state.js              # 基金监控状态持久化
│   └── commands/
│       ├── fund.js           # /add /addall /remove /list
│       ├── tasks.js          # /tasks /taskon /taskoff /taskrun
│       └── ledger.js         # /income /expense /report /ledger
├── tasks/
│   ├── scheduler.js          # cron 调度引擎
│   ├── loader.js             # 动态加载任务类
│   └── implement/
│       ├── zsxq.js           # 知识星球监控任务
│       ├── water.js          # 喝水提醒任务
│       └── fund_monitor.js   # 基金监控任务
├── modules/
│   ├── fund/index.js         # 基金数据抓取与格式化
│   ├── crawler/index.js      # 通用爬虫工具
│   ├── notifier/index.js     # Bark 推送
│   └── ledger/db.js          # 收支 SQLite 数据库层
├── api/index.js              # REST API 服务
└── data/
    └── ledger.db             # SQLite 数据库（git 忽略）
```

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置

复制并编辑本地配置文件：

```bash
cp config/config.json config/config.local.json
```

```jsonc
// config/config.local.json
{
  "BOT_TOKEN": "从 @BotFather 获取的 Token",
  "BARK_KEY": "Bark App 设备 Key",
  "SYSINFO_CMD": "",           // 可选：系统信息命令，用于喝水提醒附带硬件状态
  "ZSXQ_GROUP_ID": "星球ID",
  "ZSXQ_COOKIE": "登录 Cookie",
  "ZSXQ_TOPIC_NUM": "4",       // 每次推送的帖子数量
  "API_PORT": 3000
}
```

也可以通过环境变量 `BOT_TOKEN` 覆盖 Token。

### 3. 启动

```bash
npm start
```

启动后同时运行：
- Telegram Bot（long polling）
- 定时任务调度器
- REST 管理 API（默认 `http://localhost:3000`）

## Bot 命令

### 基金监控

```
/add <代码>         添加基金监控，例：/add 018147
/addall <代码...>   批量添加，例：/addall 018147 012345
/remove <代码>      移除监控
/list               查看当前监控列表
```

### 定时任务

```
/tasks              列出所有任务及状态
/taskon <id>        启用任务
/taskoff <id>       禁用任务
/taskrun [id]       立即运行任务（无参数时弹出选择键盘）
```

### 收支记账

```
/income             交互式记录收入（支持人民币 CNY / 日元 JPY）
/expense            交互式记录支出（月度：房租/水电燃气/健康；日常：交通/饮食/生活）
/report [YYYY-MM]   月度收支报告，默认当月
/ledger [YYYY-MM]   查看明细记录，默认当月
/del_income <id>    删除收入记录
/del_expense <id>   删除支出记录
```

#### 记账交互流程

**记录收入**
```
/income
  → 选择货币：[人民币 CNY] [日元 JPY]
  → 选择月份：[本月] [上月] [自定义输入 YYYY-MM]
  → 输入金额
  → [✅ 确认] [❌ 取消]
```

**记录支出**（金额单位均为日元）
```
/expense
  → 选择类别：[🏠 房租] [💡 水电燃气] [🏥 健康]
              [🚌 交通]  [🍜 饮食]    [🛍 生活]
  → 月度类别选月份 / 日常类别选日期
  → 输入金额
  → [✅ 确认] [❌ 取消]
```

## REST API

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/tasks` | 获取所有任务配置 |
| PUT | `/api/tasks/:id` | 更新任务（`schedule` / `enabled`） |
| POST | `/api/tasks/:id/run` | 立即触发任务 |
| POST | `/api/reload` | 重新加载所有任务 |

```bash
# 查看任务列表
curl http://localhost:3000/api/tasks

# 禁用任务
curl -X PUT http://localhost:3000/api/tasks/zsxq -d '{"enabled":false}'

# 立即触发
curl -X POST http://localhost:3000/api/tasks/fund_monitor/run
```

## 添加新定时任务

1. 在 `tasks/implement/` 创建 `<id>.js`，导出一个类：

```js
export class MyTask {
  constructor(schedule) { this._schedule = schedule; }
  name()     { return '任务名'; }
  schedule() { return this._schedule; }
  async run() { /* 业务逻辑 */ }
}
```

2. 在 `config/tasks.config.json` 中注册：

```json
{ "id": "my_task", "enabled": true, "schedule": "0 9 * * *" }
```

任务会在下次启动或 `/api/reload` 后生效，也可通过 `/taskrun my_task` 立即执行。

## 数据文件

| 文件 | 说明 |
|------|------|
| `config/config.local.json` | 本地敏感配置，不提交 |
| `fund_state.json` | 基金监控订阅状态，不提交 |
| `data/ledger.db` | 收支 SQLite 数据库，不提交 |
