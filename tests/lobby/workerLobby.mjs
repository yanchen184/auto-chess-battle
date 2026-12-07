/**
 * 以 wrangler dev 在 localhost 跑 game-lobby 的 Worker，狀態（Durable Object SQLite）放在 --state，每次啟動先清空。
 *
 *   node tests/lobby/workerLobby.mjs --dir <game-lobby 目錄> --state <狀態目錄> [--port 8897]
 */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: { dir: { type: 'string' }, state: { type: 'string' }, port: { type: 'string', default: '8897' } },
});
if (!args.dir || !args.state) {
  console.error('用法：node tests/lobby/workerLobby.mjs --dir <game-lobby> --state <狀態目錄> [--port 8897]');
  process.exit(2);
}

const state = resolve(args.state);
rmSync(state, { recursive: true, force: true });
const child = spawn('npx', ['wrangler', 'dev', '--port', args.port, '--local-upstream', `localhost:${args.port}`, '--persist-to', state], {
  cwd: resolve(args.dir),
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
child.on('exit', (code) => process.exit(code ?? 1));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
