import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const procs = [
  spawn(npmCmd, ['run', 'start', '--workspace=apps/api'], {
    stdio: ['ignore', 'inherit', 'inherit'],
    shell: isWin,
  }),
  spawn(npmCmd, ['run', 'dev', '--workspace=apps/web'], {
    stdio: ['ignore', 'inherit', 'inherit'],
    shell: isWin,
  }),
];

function shutdown() {
  for (const p of procs) {
    if (!p.killed) {
      p.kill();
    }
  }
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
