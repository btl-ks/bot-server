import { fetchData, parseZsxq } from '../../modules/crawler/index.js';
import { pushToBark } from '../../modules/notifier/index.js';

export class ZsxqMonitorTask {
  constructor(schedule) {
    this._schedule = schedule;
  }

  name() { return '知识星球'; }
  schedule() { return this._schedule; }

  async run() {
    const rawData = await fetchData();
    const msg = parseZsxq(rawData);
    if (msg) {
      await pushToBark(this.name(), msg);
    }
  }
}
