import { readFileSync } from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
import { join, dirname } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const CONFIG_PATH = join(__dirname, '../config/tasks.config.json');

export function loadConfig() {
  return JSON.parse(readFileSync(CONFIG_PATH, 'utf-8'));
}

export async function loadTask(id, schedule) {
  const taskPath = pathToFileURL(join(__dirname, `./implement/${id}.js`)).href;
  const module = await import(taskPath);
  const TaskClass = Object.values(module).find(v => typeof v === 'function');
  if (!TaskClass) throw new Error(`未找到任务类: ${id}`);
  return new TaskClass(schedule);
}

export async function loadTasks() {
  const { tasks } = loadConfig();
  const results = [];
  for (const t of tasks) {
    if (t.enabled === false) continue;
    try {
      results.push(await loadTask(t.id, t.schedule));
    } catch (err) {
      console.warn(`[配置] 任务 "${t.id}" 加载失败: ${err.message}`);
    }
  }
  return results;
}
