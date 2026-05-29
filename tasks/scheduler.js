import cron from 'node-cron';
import { watch } from 'fs';
import { loadTasks, CONFIG_PATH } from './loader.js';

let activeJobs = [];
let reloadTimer = null;

function startJobs(tasks) {
  for (const task of tasks) {
    if (!cron.validate(task.schedule())) {
      console.error(`[调度器] 任务 ${task.name()} cron 表达式无效: ${task.schedule()}`);
      continue;
    }
    const job = cron.schedule(task.schedule(), () => {
      console.log(`[调度器] 任务启动: ${task.name()}`);
      Promise.resolve(task.run()).catch(err =>
        console.error(`[调度器] 任务 ${task.name()} 执行失败:`, err)
      );
    }, { timezone: 'Asia/Tokyo' });

    activeJobs.push(job);
    console.log(`[调度器] 任务已注册: ${task.name()} (${task.schedule()})`);
  }
}

function stopJobs() {
  for (const job of activeJobs) job.stop();
  activeJobs = [];
}

export async function reload() {
  console.log('[调度器] 重新加载任务配置...');
  stopJobs();
  try {
    const tasks = await loadTasks();
    startJobs(tasks);
    console.log(`[调度器] 已加载 ${tasks.length} 个任务`);
  } catch (err) {
    console.error('[调度器] 加载配置失败:', err.message);
  }
}

export async function scheduler() {
  await reload();

  watch(CONFIG_PATH, { persistent: false }, (eventType) => {
    if (eventType === 'change') {
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        console.log('[调度器] 配置文件变更，自动重新加载...');
        reload().catch(err => console.error('[调度器] 重载失败:', err));
      }, 200);
    }
  });
}

export function terminate() {
  clearTimeout(reloadTimer);
  stopJobs();
}
