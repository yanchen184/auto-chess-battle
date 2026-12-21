/**
 * 本機部署：以目前 git commit 建置前端（寫進 index.html 的 build-commit meta），再在 server/ 執行 wrangler deploy。
 * 工作區有未提交改動時 commit 後加 -dirty。
 *
 *   npm run deploy
 */
import { execSync } from 'node:child_process';

const run = (cmd, options = {}) => execSync(cmd, { stdio: 'inherit', ...options });
const sha = execSync('git rev-parse HEAD').toString().trim();
const dirty = execSync('git status --porcelain').toString().trim() !== '';
const commit = dirty ? `${sha}-dirty` : sha;

console.log(`build-commit: ${commit}`);
run('npm run build', { env: { ...process.env, REACT_APP_COMMIT: commit } });
run('npx wrangler@4.171.1 deploy', { cwd: 'server' });
