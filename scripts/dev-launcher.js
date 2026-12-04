'use strict';
/**
 * RLUT Launcher — Ambiente de Desenvolvimento em Tempo Real (Live Reload)
 *
 * Roda o Electron diretamente da pasta app/ (sem precisar empacotar app.asar
 * nem esperar a esteira de CI/CD).
 * - Alteracoes em app/web/*.css -> Hot-swap instantaneo sem perder a tela atual (ideal para lootbox/UI!)
 * - Alteracoes em app/web/*.js / *.html -> Recarregamento automatico em ~150ms
 * - Alteracoes em app/main.js ou app/src/main/* -> Reinicio automatico do processo Electron
 *
 * Uso:
 *   node scripts/dev-launcher.js
 *   node scripts/dev-launcher.js --fullscreen
 *   node scripts/dev-launcher.js --api=http://localhost:8080
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP_DIR = path.join(ROOT, 'app');
const MAIN_SRC_DIR = path.join(APP_DIR, 'src', 'main');

function findElectronExe() {
  const candidates = [
    path.join(ROOT, 'runtime', 'RLUT Launcher.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'rlut-launcher', 'RLUT Launcher.exe'),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

const args = process.argv.slice(2);
const wantFullscreen = args.includes('--fullscreen');
const apiArg = args.find(a => a.startsWith('--api='));
const apiUrl = apiArg ? apiArg.slice('--api='.length).trim() : (process.env.RLUT_API_URL || '');
const devPortArg = args.find(a => a.startsWith('--cdp='));
const cdpPort = devPortArg ? devPortArg.slice('--cdp='.length).trim() : '';

const exe = findElectronExe();
if (!exe) {
  console.error('[DEV] Executavel Electron nao encontrado em runtime/RLUT Launcher.exe.');
  process.exit(1);
}

let child = null;
let restarting = false;
let closing = false;
let mainRestartTimer = null;

function launchElectron() {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  env.ELECTRON_NO_ASAR = '1';
  env.RLUT_DEV_MODE = '1';
  if (wantFullscreen) env.RLUT_DEV_FULLSCREEN = '1';
  if (apiUrl) env.RLUT_API_URL = apiUrl;

  const spawnArgs = [APP_DIR];
  if (cdpPort) spawnArgs.push(`--remote-debugging-port=${cdpPort}`);

  console.log(`\n[DEV] Iniciando RLUT Launcher em tempo real (pasta app/ direta)...`);
  if (apiUrl) console.log(`[DEV] Backend Go configurado: ${apiUrl}`);
  console.log(`[DEV] Hot-swap CSS + Live-reload JS/HTML ativos | Ctrl+Shift+I abre DevTools | F11 alterna Tela Cheia`);
  console.log(`[DEV] Digite 'r' + Enter para reiniciar manualmente, ou Ctrl+C para sair.\n`);

  child = spawn(exe, spawnArgs, {
    cwd: ROOT,
    env,
    stdio: 'inherit',
  });

  child.on('exit', code => {
    child = null;
    if (restarting) {
      restarting = false;
      launchElectron();
      return;
    }
    if (!closing) {
      console.log(`[DEV] Launcher encerrado (code=${code ?? 0}).`);
      process.exit(code ?? 0);
    }
  });
}

function restartElectron(reason) {
  if (closing) return;
  console.log(`[DEV] Reiniciando Electron (${reason})...`);
  if (child && !child.killed) {
    restarting = true;
    try { child.kill(); } catch { /* ignore */ }
  } else {
    launchElectron();
  }
}

// Observa alteracoes no processo principal (main.js / src/main/*.js)
const watchers = [];
function watchMainDir(dir) {
  if (!fs.existsSync(dir)) return;
  try {
    const w = fs.watch(dir, { recursive: false }, (_ev, filename) => {
      if (!filename || !/\.(js|json)$/i.test(filename)) return;
      if (mainRestartTimer) clearTimeout(mainRestartTimer);
      mainRestartTimer = setTimeout(() => restartElectron(`alterado: ${filename}`), 350);
    });
    watchers.push(w);
  } catch { /* ignore */ }
}
watchMainDir(APP_DIR);
watchMainDir(MAIN_SRC_DIR);

if (process.stdin.isTTY) {
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk => {
    const cmd = String(chunk || '').trim().toLowerCase();
    if (cmd === 'r') restartElectron('comando manual');
    else if (cmd === 'q') cleanupAndExit();
  });
}

function cleanupAndExit() {
  closing = true;
  for (const w of watchers) { try { w.close(); } catch {} }
  if (child && !child.killed) {
    try { child.kill(); } catch {}
  }
  process.exit(0);
}

process.on('SIGINT', cleanupAndExit);
process.on('SIGTERM', cleanupAndExit);

launchElectron();
