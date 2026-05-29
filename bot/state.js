import { readFileSync, existsSync } from 'fs';
import { writeFile } from 'fs/promises';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STATE_FILE = join(__dirname, '../fund_state.json');

export let state = { users: {} };

export function loadState() {
  if (!existsSync(STATE_FILE)) {
    state = { users: {} };
    return;
  }
  let raw = readFileSync(STATE_FILE, 'utf-8');
  // Compat: Python serialized Infinity as bare Infinity literal
  raw = raw.replace(/:\s*Infinity\b/g, ': "inf"');
  const data = JSON.parse(raw, (key, val) => (key === 'limit' && val === 'inf' ? Infinity : val));
  if ('funds' in data && !('users' in data)) {
    state = { users: { legacy: { funds: data.funds } } };
  } else {
    state = data;
  }
}

let writeLock = Promise.resolve();
export async function saveState() {
  writeLock = writeLock.then(() =>
    writeFile(
      STATE_FILE,
      JSON.stringify(state, (key, val) => (key === 'limit' && val === Infinity ? 'inf' : val)),
      'utf-8',
    )
  );
  await writeLock;
}

export function getUserFunds(chatId) {
  state.users[chatId] ??= { funds: {} };
  state.users[chatId].funds ??= {};
  return state.users[chatId].funds;
}
