import { createRequire } from 'node:module';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const _require = createRequire(import.meta.url);

const localPath = join(__dirname, 'config/config.local.json');
const config = _require(existsSync(localPath) ? localPath : join(__dirname, 'config/config.json'));

export default config;
