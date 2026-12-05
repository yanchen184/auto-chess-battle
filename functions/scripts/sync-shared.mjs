// 把畫面與伺服器共用的規則檔從 src/ 複製到 functions/shared/，保留相對路徑
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const functionsDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(functionsDir, '..', 'src');
const sharedDir = join(functionsDir, 'shared');
const files = ['models/cards.js', 'models/characters.js', 'services/roundEngine.js'];

for (const file of files) {
  mkdirSync(dirname(join(sharedDir, file)), { recursive: true });
  copyFileSync(join(srcDir, file), join(sharedDir, file));
}
console.log(`已複製 ${files.length} 個共用檔到 ${sharedDir}`);
