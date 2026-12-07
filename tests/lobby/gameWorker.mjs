/**
 * 先以 REACT_APP_LOBBY_ORIGIN=<--lobby> 重新建置 build/，再以 wrangler dev 在 localhost 跑自走棋 Worker（server/），
 * 提供 build/ 與 /api/*。狀態放在 --state，每次啟動先清空。
 *
 *   node tests/lobby/gameWorker.mjs --state <狀態目錄> --port 5299 --lobby http://localhost:8897
 */
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: { state: { type: 'string' }, port: { type: 'string' }, lobby: { type: 'string' } },
});
if (!args.state || !args.port || !args.lobby) {
  console.error('用法：node tests/lobby/gameWorker.mjs --state <狀態目錄> --port <埠> --lobby <大廳網址>');
  process.exit(2);
}
const shell = process.platform === 'win32';
const build = spawnSync('npx', ['react-scripts', 'build'], {
  stdio: 'inherit',
  shell,
  env: { ...process.env, REACT_APP_LOBBY_ORIGIN: args.lobby },
});
if (build.status !== 0) process.exit(build.status ?? 1);

const state = resolve(args.state);
rmSync(state, { recursive: true, force: true });
const child = spawn('npx', [
  'wrangler@4.171.1', 'dev', '--port', args.port, '--local-upstream', `localhost:${args.port}`, '--persist-to', state,
  '--var', `LOBBY_ORIGIN:${args.lobby}`, '--var', `ALLOWED_ORIGINS:http://localhost:${args.port}`,
], { cwd: resolve('server'), stdio: 'inherit', shell });
child.on('exit', (code) => process.exit(code ?? 1));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
