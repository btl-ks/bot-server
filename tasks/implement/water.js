import { execSync } from 'child_process';
import { pushToBark } from '../../modules/notifier/index.js';
import config from '../../config.js';

const SYSINFO_CMD = config.SYSINFO_CMD ?? '';

function getSysinfo() {
  if (!SYSINFO_CMD) return '';
  try {
    const raw = execSync(SYSINFO_CMD, { timeout: 5000 }).toString();
    const parts = raw
      .replace(/\x1B\[[0-9;]*m/g, '')
      .split(/[\t\n]/)
      .map(s => s.trim())
      .filter(Boolean);

    const merged = [];
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].endsWith(':') && i + 1 < parts.length) {
        merged.push(`${parts[i]} ${parts[++i]}`);
      } else {
        merged.push(parts[i]);
      }
    }

    return merged
      .map(line => {
        const m = line.match(/^(.+?):\s+(.+)$/);
        return m ? `${m[1]}: ${m[2]}` : line;
      })
      .join('\n');
  } catch {
    return '';
  }
}

export class WaterReminderTask {
  constructor(schedule) {
    this._schedule = schedule;
  }

  name() { return '健康喝水'; }
  schedule() { return this._schedule; }

  run() {
    const sysinfo = getSysinfo();
    const body = sysinfo
      ? `该喝水啦！研究算子优化也要保护好肾脏哦。\n\n${sysinfo}`
      : '该喝水啦！研究算子优化也要保护好肾脏哦。';
    return pushToBark(this.name(), body);
  }
}
