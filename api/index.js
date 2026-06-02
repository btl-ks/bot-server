import { createServer } from 'http';
import { readFileSync, writeFileSync } from 'fs';
import { CONFIG_PATH, loadTask } from '../tasks/loader.js';
import { reload } from '../tasks/scheduler.js';

function readConfig() {
  return JSON.parse(readFileSync(CONFIG_PATH, 'utf-8'));
}

function writeConfig(cfg) {
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf-8');
}

function sendJSON(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data, null, 2));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => (body += chunk));
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

export function startApiServer(port = 3000) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;

    try {
      // GET /api/tasks
      if (req.method === 'GET' && path === '/api/tasks') {
        sendJSON(res, 200, readConfig());
        return;
      }

      // PUT /api/tasks/:id — update schedule/enabled
      const taskMatch = path.match(/^\/api\/tasks\/([^/]+)$/);
      if (req.method === 'PUT' && taskMatch) {
        const id = taskMatch[1];
        const updates = await readBody(req);
        const cfg = readConfig();
        const task = cfg.tasks.find(t => t.id === id);
        if (!task) { sendJSON(res, 404, { error: `任务 "${id}" 不存在` }); return; }
        if (updates.schedule !== undefined) task.schedule = updates.schedule;
        if (updates.enabled !== undefined) task.enabled = updates.enabled;
        writeConfig(cfg);
        sendJSON(res, 200, { ok: true, task });
        return;
      }

      // POST /api/tasks/:id/run — run task immediately
      const runMatch = path.match(/^\/api\/tasks\/([^/]+)\/run$/);
      if (req.method === 'POST' && runMatch) {
        const id = runMatch[1];
        const cfg = readConfig();
        const taskCfg = cfg.tasks.find(t => t.id === id);
        if (!taskCfg) { sendJSON(res, 404, { error: `任务 "${id}" 不存在` }); return; }
        const taskInstance = await loadTask(id, taskCfg.schedule);
        taskInstance.run().catch(err => console.error(`[API] 任务 ${id} 执行失败:`, err));
        sendJSON(res, 200, { ok: true, message: `任务 "${id}" 已触发` });
        return;
      }

      // POST /api/reload
      if (req.method === 'POST' && path === '/api/reload') {
        await reload();
        sendJSON(res, 200, { ok: true, message: '任务已重新加载' });
        return;
      }

      sendJSON(res, 404, { error: 'Not Found' });
    } catch (err) {
      sendJSON(res, 500, { error: err.message });
    }
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[API] 端口 ${port} 已被占用，启动失败。请检查是否有重复进程运行。`);
      process.exit(1);
    } else {
      console.error('[API] 服务器错误:', err);
    }
  });

  server.listen(port, () => {
    console.log(`[API] 服务已启动: http://localhost:${port}`);
    console.log('[API] GET  /api/tasks            — 查询所有任务');
    console.log('[API] PUT  /api/tasks/:id         — 更新任务配置');
    console.log('[API] POST /api/tasks/:id/run     — 立即运行任务');
    console.log('[API] POST /api/reload            — 手动重新加载');
  });
}
