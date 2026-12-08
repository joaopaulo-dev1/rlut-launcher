'use strict';
// RLUT Launcher: app Electron com integração ao Rocket League (Etapa 1).
const { app, BrowserWindow, protocol, net, shell, ipcMain, dialog, screen } = require('electron');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const { Logger } = require('./src/main/logger');
const { ConfigStore } = require('./src/main/configStore');
const { validateInstallation } = require('./src/main/rlDetector');
const { RocketLeagueProcessManager } = require('./src/main/rlProcessManager');
const { RlutDatabase } = require('./src/main/database');
const { ClubService } = require('./src/main/clubService');
const { CardPackService } = require('./src/main/cardPackService');
const { SquadService } = require('./src/main/squadService');
const { RLBotManager } = require('./src/main/rlbotManager');
const { RlutApiClient } = require('./src/main/apiClient');

const IS_DEV_MODE = process.env.RLUT_DEV_MODE === '1';
const WEB = (IS_DEV_MODE && process.env.RLUT_DEV_WEB_DIR && fs.existsSync(process.env.RLUT_DEV_WEB_DIR))
  ? path.resolve(process.env.RLUT_DEV_WEB_DIR)
  : path.join(__dirname, 'web');

// Ambiente de Desenvolvimento isolado: usa pasta userData/SQLite própria para nunca misturar com produção
if (IS_DEV_MODE && process.env.RLUT_USE_PROD_DATA !== '1') {
  const customDevDir = process.env.RLUT_USER_DATA_DIR
    ? path.resolve(process.env.RLUT_USER_DATA_DIR)
    : path.join(app.getPath('appData'), 'RLUT Launcher DEV');
  app.setPath('userData', customDevDir);
}

// Esquema próprio app://rlut/ : o menu roda em origem segura, preservando localStorage, fetch local e streaming de vídeo MP4
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let win = null;
let tacticOverlayWin = null;
let tacticOverlayReady = false;
let pendingOverlayPayload = null;
let logger = null;
let configStore = null;
let processManager = null;
let rlutDb = null;
let clubService = null;
let cardPackService = null;
let squadService = null;
let rlbotManager = null;
let apiClient = null;
let allowCloseWhileRunning = false;

function sendToRenderer(channel, payload) {
  if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
}

function forceFocusNativeHwndWindows(hwndBigInt) {
  if (process.platform !== 'win32' || !hwndBigInt) return;
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class RlutWinFocus {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr processId);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static void Focus(long h) {
    IntPtr target = new IntPtr(h);
    IntPtr fg = GetForegroundWindow();
    uint curTid = GetCurrentThreadId();
    uint fgTid = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, IntPtr.Zero) : 0;
    uint tgtTid = GetWindowThreadProcessId(target, IntPtr.Zero);
    try {
      keybd_event(0x12, 0, 0, UIntPtr.Zero);
      keybd_event(0x12, 0, 2, UIntPtr.Zero);
      if (fgTid != 0 && fgTid != curTid) AttachThreadInput(curTid, fgTid, true);
      if (tgtTid != 0 && tgtTid != curTid) AttachThreadInput(curTid, tgtTid, true);
      ShowWindow(target, 9);
      BringWindowToTop(target);
      SetForegroundWindow(target);
    } finally {
      if (fgTid != 0 && fgTid != curTid) AttachThreadInput(curTid, fgTid, false);
      if (tgtTid != 0 && tgtTid != curTid) AttachThreadInput(curTid, tgtTid, false);
    }
  }
}
"@
[RlutWinFocus]::Focus(${hwndBigInt.toString()})
`;
  try {
    const child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true,
      stdio: 'ignore',
    });
    child.unref();
  } catch { /* ignore */ }
}

function bringLauncherToForegroundFullscreen() {
  if (!win || win.isDestroyed()) return;
  try {
    if (win.isMinimized()) win.restore();
    win.show();
    if (!win.isFullScreen()) win.setFullScreen(true);
    win.setAlwaysOnTop(true, 'screen-saver');
    win.moveTop();
    win.focus();
    if (process.platform === 'win32') {
      const buf = win.getNativeWindowHandle();
      if (buf && buf.length >= 4) {
        const hwnd = buf.length >= 8 ? buf.readBigInt64LE(0) : BigInt(buf.readUInt32LE(0));
        forceFocusNativeHwndWindows(hwnd);
      }
    }
    setTimeout(() => {
      try {
        if (win && !win.isDestroyed()) {
          win.setAlwaysOnTop(false);
          win.focus();
        }
      } catch { /* ignore */ }
    }, 450);
  } catch (err) {
    logger?.warn('WINDOW_FOCUS_ERROR', 'Falha ao trazer launcher para tela cheia em primeiro plano', { error: err.message });
  }
}

let loadingCurtainActive = false;

function positionTacticOverlay(ov) {
  if (!ov || ov.isDestroyed()) return;
  try {
    const disp = screen.getPrimaryDisplay();
    const b = disp?.bounds || { x: 0, y: 0, width: 1920, height: 1080 };
    const w = 320;
    const h = 152;
    const x = Math.round(b.x + 30);
    const y = Math.round(b.y + b.height - h - 42);
    ov.setBounds({ x, y, width: w, height: h }, false);
  } catch { /* ignore */ }
}

function ensureTacticOverlayWindow() {
  if (tacticOverlayWin && !tacticOverlayWin.isDestroyed()) return tacticOverlayWin;
  tacticOverlayReady = false;
  tacticOverlayWin = new BrowserWindow({
    width: 320,
    height: 152,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload-overlay.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  tacticOverlayWin.setIgnoreMouseEvents(true, { forward: true });
  tacticOverlayWin.setAlwaysOnTop(true, 'screen-saver');
  tacticOverlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  positionTacticOverlay(tacticOverlayWin);
  tacticOverlayWin.webContents.once('did-finish-load', () => {
    tacticOverlayReady = true;
    if (pendingOverlayPayload) {
      const p = pendingOverlayPayload;
      pendingOverlayPayload = null;
      showTacticOverlay(p);
    }
  });
  tacticOverlayWin.on('closed', () => {
    tacticOverlayWin = null;
    tacticOverlayReady = false;
  });
  tacticOverlayWin.loadURL('app://rlut/tactic-overlay.html');
  return tacticOverlayWin;
}

function showTacticOverlay(payload = {}) {
  const ov = ensureTacticOverlayWindow();
  if (!ov || ov.isDestroyed()) return;
  if (!tacticOverlayReady) {
    pendingOverlayPayload = payload;
    return;
  }
  try {
    positionTacticOverlay(ov);
    ov.setAlwaysOnTop(true, 'screen-saver');
    if (!ov.isVisible()) ov.showInactive();
    ov.webContents.send('tactic-overlay:show', payload);
  } catch (err) {
    logger?.warn('OVERLAY_SHOW_ERR', 'Falha ao exibir overlay de tática in-game', { error: err.message });
  }
}

function hideTacticOverlay(immediate = false) {
  pendingOverlayPayload = null;
  if (!tacticOverlayWin || tacticOverlayWin.isDestroyed()) return;
  try {
    if (immediate && tacticOverlayReady) {
      tacticOverlayWin.webContents.send('tactic-overlay:hide');
    }
    if (tacticOverlayWin.isVisible()) tacticOverlayWin.hide();
  } catch { /* ignore */ }
}

function activateLoadingCurtainFullscreen() {
  if (!win || win.isDestroyed()) return;
  loadingCurtainActive = true;
  try {
    if (win.isMinimized()) win.restore();
    win.show();
    if (!win.isFullScreen()) win.setFullScreen(true);
    // Mantem a cortina preta de carregamento acima da barra de tarefas e da janela da Epic/splash ate o jogo ficar pronto
    win.setAlwaysOnTop(true, 'screen-saver');
    win.moveTop();
    win.focus();
  } catch (err) {
    logger?.warn('CURTAIN_ACTIVATE_ERROR', 'Falha ao ativar cortina de carregamento em tela cheia', { error: err.message });
  }
}

function releaseLoadingCurtain() {
  loadingCurtainActive = false;
  if (!win || win.isDestroyed()) return;
  try {
    win.setAlwaysOnTop(false);
  } catch { /* ignore */ }
}

function switchSeamlessToRocketLeague() {
  releaseLoadingCurtain();
  // Troca direta estilo Alt+Tab para o Rocket League SEM minimizar o launcher (evita mostrar barra de tarefas)
  setTimeout(() => focusRocketLeagueWindow(), 60);
}

function focusRocketLeagueWindow() {
  if (process.platform !== 'win32') return;
  const script = `
$p = Get-Process -Name 'RocketLeague' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if ($p) {
  Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class RlGameFocus {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr processId);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static void Focus(long h) {
    IntPtr t = new IntPtr(h);
    IntPtr fg = GetForegroundWindow();
    uint curTid = GetCurrentThreadId();
    uint fgTid = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, IntPtr.Zero) : 0;
    uint tgtTid = GetWindowThreadProcessId(t, IntPtr.Zero);
    try {
      keybd_event(0x12, 0, 0, UIntPtr.Zero);
      keybd_event(0x12, 0, 2, UIntPtr.Zero);
      if (fgTid != 0 && fgTid != curTid) AttachThreadInput(curTid, fgTid, true);
      if (tgtTid != 0 && tgtTid != curTid) AttachThreadInput(curTid, tgtTid, true);
      if (IsIconic(t)) ShowWindow(t, 9);
      BringWindowToTop(t);
      SetForegroundWindow(t);
    } finally {
      if (fgTid != 0 && fgTid != curTid) AttachThreadInput(curTid, fgTid, false);
      if (tgtTid != 0 && tgtTid != curTid) AttachThreadInput(curTid, tgtTid, false);
    }
  }
}
"@
  [RlGameFocus]::Focus($p.MainWindowHandle.ToInt64())
}
`;
  try {
    const child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true,
      stdio: 'ignore',
    });
    child.unref();
  } catch { /* ignore */ }
}

function serveMediaWithRanges(filePath, req) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === '.mp4' ? 'video/mp4' : ext === '.webm' ? 'video/webm' : 'application/octet-stream';
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return new Response('', { status: 404 });
  }
  const total = stat.size;
  const range = req.headers.get('range');
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    const start = m && m[1] ? Math.min(total - 1, parseInt(m[1], 10)) : 0;
    const end = m && m[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
    const chunkSize = Math.max(1, end - start + 1);
    const stream = Readable.toWeb(fs.createReadStream(filePath, { start, end }));
    return new Response(stream, {
      status: 206,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(chunkSize),
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  }
  const stream = Readable.toWeb(fs.createReadStream(filePath));
  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': mime,
      'Content-Length': String(total),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

function registerIpcHandlers() {
  ipcMain.handle('rl:get-diagnostics', async () => {
    const config = configStore.getRocketLeagueConfig();
    const validation = validateInstallation(config);
    const status = processManager.getState();
    return {
      config,
      validation,
      status,
      logs: logger.getInfo(),
      versions: {
        app: app.getVersion(),
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
      },
    };
  });

  ipcMain.handle('rl:get-status', async () => processManager.getState());

  ipcMain.handle('rl:launch', async (_event, payload) => {
    const safePayload = payload && typeof payload === 'object'
      ? {
        modeId: typeof payload.modeId === 'string' ? payload.modeId : 'default',
        modeName: typeof payload.modeName === 'string' ? payload.modeName : 'Rocket League',
        tabName: typeof payload.tabName === 'string' ? payload.tabName : '',
        closeExistingOnlineRl: Boolean(payload.closeExistingOnlineRl),
      }
      : { modeId: 'default', modeName: 'Rocket League', tabName: '', closeExistingOnlineRl: false };

    const rlCfg = configStore.getRocketLeagueConfig();
    if (rlCfg.offlineNoEacMode && rlbotManager) {
      const rep = rlbotManager.getBotsReport();
      if (rep?.infra?.serverAvailable && rep?.infra?.pythonAvailable) {
        try {
          const res = await rlbotManager.launchOfflineFreeplay({
            modeId: safePayload.modeId,
            modeName: `${safePayload.modeName} (Offline sem EAC)`,
            closeExistingOnlineRl: safePayload.closeExistingOnlineRl,
          });
          return { ok: Boolean(res.ok), offlineRlbot: true, state: processManager.getState(), rlbotState: res.state };
        } catch (err) {
          logger.warn('RL_OFFLINE_LAUNCH_ERROR', 'Falha ao abrir Rocket League em modo offline sem EAC', { error: err.message, code: err.code });
          return {
            ok: false,
            error: {
              code: err.code || 'LAUNCH_FAILED',
              message: err.message,
              suggestion: err.code === 'ONLINE_GAME_CONFLICT'
                ? 'Feche a instância online atual do Rocket League ou clique no botão para encerrar e abrir em modo offline sem anti-cheat.'
                : 'Verifique a aba Opções › Bots RLBot ou desative o modo Offline em Opções › Rocket League.',
            },
            state: processManager.getState(),
          };
        }
      }
    }
    return processManager.launch(safePayload);
  });

  ipcMain.handle('rl:set-config', async (_event, partial) => {
    const updated = configStore.updateRocketLeagueConfig(partial);
    const validation = validateInstallation(updated);
    return { config: updated, validation };
  });

  ipcMain.handle('rl:browse-exe', async () => {
    const res = await dialog.showOpenDialog(win, {
      title: 'Selecionar executável do Rocket League (RocketLeague.exe)',
      properties: ['openFile'],
      filters: [{ name: 'Executável Windows', extensions: ['exe'] }],
    });
    if (res.canceled || !res.filePaths.length) {
      return { canceled: true };
    }
    const chosen = res.filePaths[0];
    const updated = configStore.updateRocketLeagueConfig({ customExecutablePath: chosen });
    const validation = validateInstallation(updated);
    logger.info('CONFIG_BROWSE_EXE', 'Usuário selecionou executável manualmente', {
      chosen,
      valid: validation.ok,
    });
    return { canceled: false, config: updated, validation };
  });

  ipcMain.handle('rl:reset-path', async () => {
    const updated = configStore.updateRocketLeagueConfig({ customExecutablePath: '' });
    const validation = validateInstallation(updated);
    logger.info('CONFIG_RESET_PATH', 'Caminho do Rocket League restaurado para detecção automática', {
      detected: validation.installation ? validation.installation.exePath : null,
    });
    return { config: updated, validation };
  });

  ipcMain.handle('rl:get-logs', async (_event, limit) => ({
    ...logger.getInfo(),
    entries: logger.getRecent(limit),
  }));

  ipcMain.handle('rl:open-logs-folder', async () => {
    const info = logger.getInfo();
    const errStr = await shell.openPath(info.logsDir);
    if (errStr) {
      logger.warn('OPEN_LOGS_FOLDER', 'Falha ao abrir pasta de logs', { errStr, logsDir: info.logsDir });
      return { ok: false, error: errStr };
    }
    return { ok: true, logsDir: info.logsDir };
  });

  // --- Etapa 2: Ultimate Team (Banco SQLite + Clubes + Perfis) ---
  ipcMain.handle('ut:bootstrap', async (_event, payload) => {
    try {
      if (payload && Array.isArray(payload.cards)) {
        clubService.seedCards(payload.cards);
      }
      const profile = clubService.getActiveProfile();
      const users = clubService.listUsers();
      return {
        ok: true,
        needsOnboarding: !profile,
        profile,
        users,
        dbPath: rlutDb.dbPath,
      };
    } catch (err) {
      logger.error('UT_BOOTSTRAP_ERROR', 'Falha ao inicializar banco do Ultimate Team', { error: err.message });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:get-profile', async () => ({
    ok: true,
    profile: clubService.getActiveProfile(),
    users: clubService.listUsers(),
  }));

  ipcMain.handle('ut:list-users', async () => ({
    ok: true,
    users: clubService.listUsers(),
  }));

  ipcMain.handle('ut:create-club', async (_event, payload) => {
    try {
      const res = clubService.createUserAndClub(payload || {});
      return { ok: true, ...res };
    } catch (err) {
      logger.warn('CLUB_CREATE_ERROR', 'Falha ao criar clube', { error: err.message });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:switch-user', async (_event, userId) => {
    try {
      const res = clubService.switchUser(userId);
      return { ok: true, ...res };
    } catch (err) {
      logger.warn('USER_SWITCH_ERROR', 'Falha ao trocar de usuário', { userId, error: err.message });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:update-club', async (_event, payload) => {
    try {
      const res = await apiClient.withFallback(
        () => apiClient.updateClub(payload || {}),
        () => clubService.updateClubIdentity(payload || {}),
      );
      return { ok: true, ...res };
    } catch (err) {
      logger.warn('CLUB_UPDATE_ERROR', 'Falha ao atualizar identidade do clube', { error: err.message });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:sync-state', async (_event, payload) => {
    try {
      const profile = clubService.syncClubState(payload?.snapshot || {}, payload?.reason || 'sync');
      return { ok: true, profile };
    } catch (err) {
      logger.error('CLUB_SYNC_ERROR', 'Falha ao persistir estado do clube no SQLite', { error: err.message, reason: payload?.reason });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:match-history', async (_event, limit) => ({
    ok: true,
    items: clubService.getMatchHistory(limit),
  }));

  ipcMain.handle('ut:transactions', async (_event, limit) => ({
    ok: true,
    items: clubService.getWalletTransactions(limit),
  }));

  // --- Etapa 3: Cartas de Bots RLBot, Raridades, Pacotes e Admin ---
  ipcMain.handle('ut:cards-state', async () => {
    try {
      return { ok: true, data: cardPackService.getFullState() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:pack-buy', async (_event, payload) => {
    try {
      const p = payload || {};
      const res = await apiClient.withFallback(
        () => apiClient.buyPack(p.packId, { currency: p.currency || 'coins', operationId: p.operationId }),
        () => cardPackService.buyPack(p),
      );
      return { ok: true, ...res };
    } catch (err) {
      logger.warn('PACK_BUY_ERROR', 'Falha na compra de pacote', { error: err.message });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:pack-open', async (_event, payload) => {
    try {
      const p = payload || {};
      const res = await apiClient.withFallback(
        () => apiClient.openPack(p.inventoryPackId || p.packId, { operationId: p.operationId }),
        () => cardPackService.openPack(p),
      );
      return { ok: true, ...res };
    } catch (err) {
      logger.warn('PACK_OPEN_ERROR', 'Falha na abertura de pacote', { error: err.message });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:inv-favorite', async (_event, botCardId) => {
    try {
      return { ok: true, ...cardPackService.toggleFavorite(botCardId) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:inv-assign-squad', async (_event, { botCardId, slotIndex }) => {
    try {
      return { ok: true, ...cardPackService.assignBotToSquad(botCardId, slotIndex) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:inv-remove-squad', async (_event, botCardId) => {
    try {
      return { ok: true, ...cardPackService.removeBotFromSquad(botCardId) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:market-buy', async (_event, payload) => {
    try {
      const p = payload || {};
      const res = await apiClient.withFallback(
        () => apiClient.buyMarketCard(p.botCardId || p.playerId, { operationId: p.operationId }),
        () => cardPackService.buyMarketCard(p),
      );
      return { ok: true, ...res };
    } catch (err) {
      logger.warn('MARKET_BUY_ERROR', 'Falha na compra no Mercado', { error: err.message });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:sbc-complete', async (_event, payload) => {
    try {
      return { ok: true, ...cardPackService.completeSbcReward(payload || {}) };
    } catch (err) {
      logger.warn('SBC_ERROR', 'Falha ao concluir DME', { error: err.message });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:evo-apply', async (_event, payload) => {
    try {
      const p = payload || {};
      const res = await apiClient.withFallback(
        () => apiClient.applyEvolution(p),
        () => cardPackService.applyEvolutionBoost(p),
      );
      return { ok: true, ...res };
    } catch (err) {
      logger.warn('EVO_ERROR', 'Falha ao aplicar evolução', { error: err.message });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:reward-grant', async (_event, payload) => {
    try {
      return { ok: true, ...cardPackService.grantReward(payload || {}) };
    } catch (err) {
      logger.warn('REWARD_GRANT_ERROR', 'Falha ao creditar recompensa', { error: err.message });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:admin-update-bot', async (_event, { botCardId, patch }) => {
    try {
      return { ok: true, ...cardPackService.updateBotCard(botCardId, patch) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:admin-add-bot', async (_event, payload) => {
    try {
      return { ok: true, ...cardPackService.addBotCard(payload) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:admin-update-weights', async (_event, weights) => {
    try {
      return { ok: true, ...cardPackService.updateOverallWeights(weights) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:admin-update-pack-odds', async (_event, { packId, rarityWeights }) => {
    try {
      return { ok: true, ...cardPackService.updatePackProbabilities(packId, rarityWeights) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:admin-add-rarity', async (_event, payload) => {
    try {
      return { ok: true, ...cardPackService.addRarity(payload) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // --- Etapa 4: Elencos de Bots + Orquestração RLBot v5 ---
  ipcMain.handle('ut:squads-state', async () => {
    try {
      return { ok: true, data: squadService.getSquadsState() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:squad-create', async (_event, payload) => {
    try {
      return { ok: true, ...squadService.createSquad(payload || {}) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:squad-rename', async (_event, { squadId, name }) => {
    try {
      return { ok: true, ...squadService.renameSquad(squadId, name) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:squad-formation', async (_event, { squadId, formation }) => {
    try {
      return { ok: true, ...squadService.setFormation(squadId, formation) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:squad-primary', async (_event, squadId) => {
    try {
      return { ok: true, ...squadService.setPrimarySquad(squadId) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:squad-delete', async (_event, squadId) => {
    try {
      return { ok: true, ...squadService.deleteSquad(squadId) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:squad-set-slot', async (_event, payload) => {
    try {
      return { ok: true, ...squadService.setSquadSlot(payload || {}) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('ut:squad-clear-slot', async (_event, payload) => {
    try {
      return { ok: true, ...squadService.clearSquadSlot(payload || {}) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('rlbot:scan', async () => {
    try {
      return { ok: true, report: rlbotManager.scanBots() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('rlbot:report', async () => {
    try {
      return { ok: true, report: rlbotManager.getBotsReport() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('rlbot:verify-bot', async (_event, { botCardId, variant }) => {
    try {
      const res = await rlbotManager.verifyBot(botCardId, variant || 'default');
      return { ok: Boolean(res.ok), result: res, report: rlbotManager.getBotsReport() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('rlbot:match-state', async () => ({
    ok: true,
    state: rlbotManager.getState(),
  }));

  ipcMain.handle('app:set-curtain', async (_event, active) => {
    if (active) activateLoadingCurtainFullscreen();
    else releaseLoadingCurtain();
    return { ok: true, active: Boolean(active) };
  });

  ipcMain.handle('rlbot:start-match', async (_event, spec) => {
    try {
      activateLoadingCurtainFullscreen();
      const res = await rlbotManager.startAiMatch(spec || {});
      if (!res?.ok) releaseLoadingCurtain();
      return res;
    } catch (err) {
      releaseLoadingCurtain();
      logger.warn('RLBOT_START_MATCH_ERROR', 'Falha ao iniciar partida RLBot', { error: err.message, code: err.code });
      return { ok: false, code: err.code || 'RLBOT_START_ERROR', error: err.message, state: rlbotManager.getState() };
    }
  });

  ipcMain.handle('rlbot:next-game', async () => {
    try {
      return { ...rlbotManager.triggerNextSeriesGame(), state: rlbotManager.getState() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('rlbot:stop-match', async (_event, opts) => {
    try {
      return { ...rlbotManager.stopMatch(opts || {}), state: rlbotManager.getState() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('rlbot:close-rl', async () => {
    try {
      return await rlbotManager.closeRocketLeagueProcesses();
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.on('tactic-overlay:hidden', () => {
    hideTacticOverlay(false);
  });

  ipcMain.handle('rlbot:preview-tactic-overlay', async (_event, payload) => {
    showTacticOverlay(payload || { tacticId: 'equilibrado', tacticIndex: 3, direction: 'atk', durationMs: 2600 });
    return { ok: true };
  });

  // Integração com Backend Go (status / health / configuração / Login / Cadastro / Logout)
  ipcMain.handle('backend:get-status', async (_event, opts) => {
    if (!apiClient) return { ok: false, configured: false, mode: 'local', summary: { state: 'local_only', label: 'Modo Local' } };
    const health = (opts?.ping !== false && apiClient.getConfig().configured)
      ? await apiClient.health()
      : apiClient.lastHealth;
    return { ok: true, config: apiClient.getConfig(), health, summary: apiClient.getConnectionSummary() };
  });
  ipcMain.handle('backend:set-config', async (_event, patch) => {
    if (!apiClient) return { ok: false, error: 'Cliente de API não inicializado.' };
    const cfg = apiClient.configure(patch || {});
    const health = cfg.configured ? await apiClient.health() : null;
    return { ok: true, config: apiClient.getConfig(), health, summary: apiClient.getConnectionSummary() };
  });
  ipcMain.handle('backend:login', async (_event, payload) => {
    if (!apiClient) return { ok: false, error: 'Cliente de API não inicializado.' };
    try {
      const res = await apiClient.login(payload || {});
      return { ok: true, ...res, config: apiClient.getConfig(), summary: apiClient.getConnectionSummary() };
    } catch (err) {
      logger.warn('BACKEND_LOGIN_ERROR', 'Falha no login online', { error: err.message });
      return { ok: false, error: err.message, code: err.code || null, summary: apiClient.getConnectionSummary() };
    }
  });
  ipcMain.handle('backend:register', async (_event, payload) => {
    if (!apiClient) return { ok: false, error: 'Cliente de API não inicializado.' };
    try {
      const res = await apiClient.register(payload || {});
      return { ok: true, ...res, config: apiClient.getConfig(), summary: apiClient.getConnectionSummary() };
    } catch (err) {
      logger.warn('BACKEND_REGISTER_ERROR', 'Falha no cadastro online', { error: err.message });
      return { ok: false, error: err.message, code: err.code || null, summary: apiClient.getConnectionSummary() };
    }
  });
  ipcMain.handle('backend:logout', async () => {
    if (!apiClient) return { ok: false, error: 'Cliente de API não inicializado.' };
    try {
      const res = await apiClient.logout();
      return { ok: true, ...res, config: apiClient.getConfig(), summary: apiClient.getConnectionSummary() };
    } catch (err) {
      return { ok: false, error: err.message, summary: apiClient.getConnectionSummary() };
    }
  });

  // Sandbox do Ambiente de Desenvolvimento (ativo SOMENTE com RLUT_DEV_MODE=1)
  ipcMain.handle('dev:get-info', async () => ({
    devMode: IS_DEV_MODE,
    env: IS_DEV_MODE ? (process.env.RLUT_ENV || 'development') : 'production',
    isolatedData: IS_DEV_MODE && process.env.RLUT_USE_PROD_DATA !== '1',
    userDataDir: IS_DEV_MODE ? app.getPath('userData') : null,
    webDir: IS_DEV_MODE ? WEB : null,
    backendMode: apiClient ? apiClient.getConfig().mode : 'local',
    backendUrl: apiClient ? apiClient.getConfig().baseUrl : '',
  }));
  ipcMain.handle('dev:grant-sandbox-funds', async () => {
    if (!IS_DEV_MODE) return { ok: false, error: 'Disponível somente no ambiente de desenvolvimento.' };
    try {
      const res = cardPackService.grantReward({ coins: 100000, points: 5000, source: 'dev_sandbox' });
      const profile = clubService.getActiveProfile();
      if (profile) sendToRenderer('ut:profile-updated', profile);
      return { ok: true, ...res, profile };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('dev:reload-ui', async () => {
    if (!IS_DEV_MODE || !win || win.isDestroyed()) return { ok: false };
    win.webContents.reloadIgnoringCache();
    return { ok: true };
  });
  ipcMain.handle('dev:toggle-devtools', async () => {
    if (!IS_DEV_MODE || !win || win.isDestroyed()) return { ok: false };
    win.webContents.toggleDevTools();
    return { ok: true };
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 900,
    show: false,
    backgroundColor: '#05070f',
    title: 'Rocket League Ultimate Team',
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const isDevMode = process.env.RLUT_DEV_MODE === '1';
  win.removeMenu();
  win.once('ready-to-show', () => {
    if (!isDevMode || process.env.RLUT_DEV_FULLSCREEN === '1') {
      win.setFullScreen(true);
    }
    win.show();
  });

  // Live-reload em tempo real no modo DEV (RLUT_DEV_MODE=1): hot-swap CSS e reload automatico de JS/HTML
  if (isDevMode) {
    let webWatchTimer = null;
    try {
      const devWatcher = fs.watch(WEB, { recursive: true }, (_ev, fname) => {
        if (!fname || !win || win.isDestroyed()) return;
        const lower = String(fname).toLowerCase();
        if (!/\.(css|js|html)$/i.test(lower)) return;
        if (webWatchTimer) clearTimeout(webWatchTimer);
        webWatchTimer = setTimeout(() => {
          if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return;
          if (lower.endsWith('.css')) {
            // Hot-swap CSS sem recarregar a pagina nem perder a tela aberta (ex: lootbox/pacotes!)
            win.webContents.executeJavaScript(`(() => {
              document.querySelectorAll('link[rel="stylesheet"]').forEach(lk => {
                const u = new URL(lk.href);
                u.searchParams.set('hot', String(Date.now()));
                lk.href = u.toString();
              });
            })();`).catch(() => {});
            console.log(`[DEV] CSS hot-swap: ${fname}`);
          } else {
            win.webContents.reloadIgnoringCache();
            console.log(`[DEV] Live-reload: ${fname}`);
          }
        }, 140);
      });
      win.on('closed', () => { try { devWatcher.close(); } catch { /* ignore */ } });
    } catch { /* ignore */ }
  }

  win.on('focus', () => sendToRenderer('app:window-focus', true));
  win.on('blur', () => sendToRenderer('app:window-focus', false));
  win.on('minimize', () => sendToRenderer('app:window-focus', false));
  win.on('restore', () => sendToRenderer('app:window-focus', win.isFocused()));
  win.on('hide', () => sendToRenderer('app:window-focus', false));

  // Tratamento de fechamento do launcher enquanto o Rocket League está rodando
  win.on('close', event => {
    if (!allowCloseWhileRunning && processManager && processManager.isGameActive()) {
      event.preventDefault();
      const st = processManager.getState();
      const pidLabel = st.pid ? ` (PID ${st.pid})` : '';
      dialog.showMessageBox(win, {
        type: 'warning',
        title: 'Rocket League em execução',
        message: `O Rocket League está em execução${pidLabel}.`,
        detail: 'Se você fechar o RLUT Launcher agora, o jogo continuará aberto normalmente, mas o acompanhamento do processo será interrompido e registrado nos logs.',
        buttons: ['Fechar launcher (manter jogo aberto)', 'Continuar com o launcher aberto'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      }).then(({ response }) => {
        if (response === 0) {
          allowCloseWhileRunning = true;
          processManager.recordLauncherClosedWhileGameRunning();
          if (win && !win.isDestroyed()) win.close();
        }
      }).catch(() => {
        allowCloseWhileRunning = true;
        processManager.recordLauncherClosedWhileGameRunning();
        if (win && !win.isDestroyed()) win.close();
      });
    }
  });

  win.on('closed', () => {
    if (tacticOverlayWin && !tacticOverlayWin.isDestroyed()) {
      try { tacticOverlayWin.destroy(); } catch { /* ignore */ }
    }
    tacticOverlayWin = null;
  });

  // Links externos vão para o navegador do sistema; o app só navega dentro do menu
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://rlut/')) e.preventDefault();
  });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    } else if (process.env.RLUT_DEV_MODE === '1' && input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 'i') {
      win.webContents.toggleDevTools();
      e.preventDefault();
    }
  });
  win.loadURL('app://rlut/index.html');
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(async () => {
  const userDataDir = app.getPath('userData');
  logger = new Logger(path.join(userDataDir, 'logs'));
  logger.info('LAUNCHER_START', 'RLUT Launcher iniciado', {
    version: app.getVersion(),
    electron: process.versions.electron,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
  });

  configStore = new ConfigStore(userDataDir, logger);
  apiClient = new RlutApiClient({ configStore, logger });
  apiClient.on('status-changed', summary => sendToRenderer('backend:status', summary));
  rlutDb = new RlutDatabase(path.join(userDataDir, 'data', 'rlut.db'), logger);
  clubService = new ClubService(rlutDb, logger);
  cardPackService = new CardPackService(rlutDb, clubService, logger);
  squadService = new SquadService(rlutDb, clubService, cardPackService, logger);
  rlbotManager = new RLBotManager({
    userDataDir,
    configStore,
    clubService,
    cardPackService,
    rlutDb,
    logger,
  });
  processManager = new RocketLeagueProcessManager({
    configStore,
    logger,
    openExternal: uri => shell.openExternal(uri),
  });

  rlbotManager.on('status', payload => {
    sendToRenderer('rlbot:status', payload);
    if (payload.eventType === 'launching_curtain') {
      activateLoadingCurtainFullscreen();
    } else if (payload.eventType === 'ready_for_game') {
      switchSeamlessToRocketLeague();
    } else if (payload.eventType === 'active' || payload.reusedGameStarting) {
      if (payload.reusedGameStarting) activateLoadingCurtainFullscreen();
      if (payload.eventType === 'active') switchSeamlessToRocketLeague();
    } else if (payload.eventType === 'error') {
      releaseLoadingCurtain();
      hideTacticOverlay(true);
    } else if (payload.eventType === 'ended') {
      hideTacticOverlay(true);
      if (payload.completedNormally) {
        if (apiClient?.isAuthenticatedRemoteReady() && payload.state) {
          apiClient.submitMatchResult({
            mode: payload.state.modeName || 'aimatch',
            series: payload.state.seriesShort || 'MD1',
            blueScore: Number(payload.state.blueScore || 0),
            orangeScore: Number(payload.state.orangeScore || 0),
            won: Number(payload.state.seriesBlueWins || payload.state.blueScore || 0) >= Number(payload.state.seriesOrangeWins || payload.state.orangeScore || 0),
            blueTactic: payload.state.blueTactic || 'equilibrado',
          }).catch(err => logger?.warn('BACKEND_MATCH_SYNC_ERR', 'Falha ao enviar resultado da partida ao backend Go', { error: err.message }));
        }
        sendToRenderer('app:series-complete-return', {
          state: payload.state,
          target: 'jogar/foryou',
          durationMs: 10000,
        });
        setTimeout(() => bringLauncherToForegroundFullscreen(), 90);
      } else {
        releaseLoadingCurtain();
      }
    }
  });
  rlbotManager.on('tactic-changed', payload => {
    // O overlay in-game agora é desenhado nativamente dentro do DirectX do Rocket League via RLBot v5 Renderer
    // (funciona 100% em Tela Cheia Exclusiva sem precisar de Sem Bordas). Aqui mantemos o menu sincronizado.
    sendToRenderer('rlbot:tactic-changed', payload);
  });
  rlbotManager.on('profile-updated', profile => {
    sendToRenderer('ut:profile-updated', profile);
  });

  processManager.on('status', payload => {
    sendToRenderer('rl:status', payload);
    const rlCfg = configStore.getRocketLeagueConfig();
    // Não minimizar o launcher durante partida/cortina para nunca expor a barra de tarefas do Windows
    if (payload.eventType === 'running' && !loadingCurtainActive && rlCfg.minimizeOnLaunch && win && !win.isDestroyed()) {
      win.minimize();
    } else if (payload.eventType === 'ended' || payload.eventType === 'unexpected_exit') {
      if (win && !win.isDestroyed() && win.isMinimized()) win.restore();
      if (payload.state?.lastSession && clubService) {
        try {
          const updatedProfile = clubService.recordGameSession(payload.state.lastSession);
          if (updatedProfile) sendToRenderer('ut:profile-updated', updatedProfile);
        } catch (err) {
          logger.error('MATCH_SESSION_ERROR', 'Falha ao registrar sessão no histórico', { error: err.message });
        }
      }
    }
  });

  // Validação inicial silenciosa apenas para registro em log
  const initialValidation = validateInstallation(configStore.getRocketLeagueConfig());
  if (initialValidation.ok) {
    logger.info('RL_INITIAL_CHECK', 'Instalação do Rocket League detectada e validada', {
      source: initialValidation.installation.source,
      exePath: initialValidation.installation.exePath,
      version: initialValidation.installation.version,
      effectiveMethod: initialValidation.checks.effectiveMethod,
      hasEac: initialValidation.installation.hasEac,
    });
  } else {
    logger.warn('RL_INITIAL_CHECK', 'Problemas detectados na validação inicial do Rocket League', {
      errors: initialValidation.errors.map(e => ({ code: e.code, message: e.message })),
    });
  }

  protocol.handle('app', req => {
    const rel = decodeURIComponent(new URL(req.url).pathname);
    const file = path.normalize(path.join(WEB, rel));
    if (!file.startsWith(WEB + path.sep)) return new Response('', { status: 403 });
    const ext = path.extname(file).toLowerCase();
    if (ext === '.mp4' || ext === '.webm') {
      return serveMediaWithRanges(file, req);
    }
    return net.fetch(pathToFileURL(file).toString());
  });

  registerIpcHandlers();
  createWindow();
  ensureTacticOverlayWindow();

  await processManager.syncExistingProcess();
  if (apiClient && apiClient.isRemoteEnabled()) {
    apiClient.health().catch(() => {});
  }
});

app.on('before-quit', () => {
  if (rlbotManager) {
    rlbotManager.dispose();
  }
  if (processManager) {
    if (!allowCloseWhileRunning) {
      processManager.recordLauncherClosedWhileGameRunning();
    }
    processManager.dispose();
  }
  if (rlutDb) {
    rlutDb.close();
  }
  logger?.info('LAUNCHER_QUIT', 'RLUT Launcher encerrado');
});

app.on('window-all-closed', () => app.quit());
