'use strict';
const { EventEmitter } = require('events');
const { execFile, spawn } = require('child_process');
const { validateInstallation } = require('./rlDetector');

const GAME_IMAGE_NAME = 'RocketLeague.exe';
const EAC_IMAGE_NAME = 'RocketLeague_EAC.exe';
const EPIC_IMAGE_NAME = 'EpicGamesLauncher.exe';
const UNEXPECTED_EXIT_THRESHOLD_MS = 8000;
const EPIC_PROTOCOL_PROBE_MS = 8000;

function parseTasklistCsv(stdout, expectedImageName) {
  const results = [];
  const target = expectedImageName.toLowerCase();
  const lines = String(stdout || '').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || !line.startsWith('"')) continue;
    // CSV format: "Image Name","PID","Session Name","Session#","Mem Usage"
    const cols = [];
    const rx = /"([^"]*)"/g;
    let m;
    while ((m = rx.exec(line)) !== null) cols.push(m[1]);
    if (cols.length >= 2 && cols[0].toLowerCase() === target) {
      const pid = parseInt(cols[1], 10);
      if (Number.isFinite(pid) && pid > 0) {
        results.push({ imageName: cols[0], pid, memUsage: cols[4] || '' });
      }
    }
  }
  return results;
}

function queryProcessesByImage(imageName) {
  return new Promise(resolve => {
    execFile(
      'tasklist.exe',
      ['/FI', `IMAGENAME eq ${imageName}`, '/FO', 'CSV', '/NH'],
      { windowsHide: true, timeout: 5000 },
      (err, stdout) => {
        if (err) return resolve([]);
        resolve(parseTasklistCsv(stdout, imageName));
      }
    );
  });
}

function mapSpawnError(err, exePath) {
  const code = err && err.code;
  if (code === 'ENOENT') {
    return {
      code: 'EXECUTABLE_NOT_FOUND',
      message: 'Executável do Rocket League não encontrado ao tentar iniciar.',
      detail: `${exePath} (${err.message})`,
      suggestion: 'Verifique o caminho em Opções › Rocket League.',
    };
  }
  if (code === 'EACCES' || code === 'EPERM') {
    return {
      code: 'PERMISSION_DENIED',
      message: 'Permissão negada pelo sistema operacional ao iniciar o Rocket League.',
      detail: `${exePath} (${code}: ${err.message})`,
      suggestion: 'Verifique permissões da pasta do jogo, antivírus ou execute o launcher com permissões adequadas.',
    };
  }
  return {
    code: 'LAUNCH_FAILED',
    message: 'Falha ao iniciar o processo do Rocket League.',
    detail: `${exePath} (${code || 'UNKNOWN'}: ${err ? err.message : 'erro desconhecido'})`,
    suggestion: 'Consulte os logs em Opções › Rocket League para detalhes técnicos.',
  };
}

class RocketLeagueProcessManager extends EventEmitter {
  constructor({ configStore, logger, openExternal }) {
    super();
    this.configStore = configStore;
    this.logger = logger;
    this.openExternal = openExternal;

    this.state = {
      status: 'idle', // 'idle' | 'validating' | 'launching' | 'waiting_process' | 'running'
      phaseMessage: '',
      pid: null,
      modeId: null,
      modeName: null,
      method: null,
      startedAt: null,
      detectedAt: null,
      lastError: null,
      lastSession: null,
    };

    this._waitTimer = null;
    this._monitorTimer = null;
    this._directChild = null;
    this._directExitCode = null;
    this._directExitSignal = null;
    this._launchToken = 0;
  }

  getState() {
    return {
      ...this.state,
      elapsedMs: this.state.detectedAt ? Date.now() - this.state.detectedAt : 0,
    };
  }

  _setState(patch, eventType = 'status') {
    this.state = { ...this.state, ...patch };
    this.emit('status', { eventType, state: this.getState() });
  }

  _clearTimers() {
    if (this._waitTimer) { clearInterval(this._waitTimer); this._waitTimer = null; }
    if (this._monitorTimer) { clearInterval(this._monitorTimer); this._monitorTimer = null; }
  }

  async syncExistingProcess() {
    const procs = await queryProcessesByImage(GAME_IMAGE_NAME);
    if (procs.length > 0 && this.state.status === 'idle') {
      const pid = procs[0].pid;
      const now = Date.now();
      this.logger.info('PROCESS_SYNC', 'Processo RocketLeague.exe já em execução detectado na inicialização do launcher', { pid });
      this._setState({
        status: 'running',
        phaseMessage: `Rocket League já em execução (PID ${pid})`,
        pid,
        modeId: null,
        modeName: 'Sessão já aberta',
        method: 'attached',
        startedAt: now,
        detectedAt: now,
        lastError: null,
      }, 'attached');
      this._startMonitoring(pid);
    }
    return this.getState();
  }

  async launch(request = {}) {
    const modeId = String(request.modeId || 'default');
    const modeName = String(request.modeName || 'Rocket League');
    const tabName = request.tabName ? String(request.tabName) : '';

    if (this.state.status === 'validating' || this.state.status === 'launching' || this.state.status === 'waiting_process') {
      const error = {
        code: 'LAUNCH_IN_PROGRESS',
        message: 'Uma inicialização do Rocket League já está em andamento.',
        detail: `Estado atual: ${this.state.status} (${this.state.phaseMessage})`,
        suggestion: 'Aguarde o jogo abrir antes de tentar novamente.',
      };
      this.logger.warn('GAME_LAUNCH', error.message, { modeId, modeName, status: this.state.status });
      return { ok: false, error, state: this.getState() };
    }

    const token = ++this._launchToken;
    this._directChild = null;
    this._directExitCode = null;
    this._directExitSignal = null;

    this.logger.info('GAME_LAUNCH_REQUEST', `Solicitação de inicialização recebida (${modeName})`, {
      modeId,
      modeName,
      tabName,
    });

    this._setState({
      status: 'validating',
      phaseMessage: 'Verificando processos e arquivos do Rocket League…',
      modeId,
      modeName,
      lastError: null,
    });

    // 1. Verificar se o jogo já está aberto
    const runningProcs = await queryProcessesByImage(GAME_IMAGE_NAME);
    const eacProcs = runningProcs.length ? [] : await queryProcessesByImage(EAC_IMAGE_NAME);
    if (runningProcs.length > 0 || eacProcs.length > 0) {
      const existing = runningProcs[0] || eacProcs[0];
      const error = {
        code: 'GAME_ALREADY_RUNNING',
        message: `O Rocket League já está aberto (PID ${existing.pid}).`,
        detail: `Processo ativo detectado: ${existing.imageName} (PID ${existing.pid}). O jogo não permite múltiplas instâncias simultâneas.`,
        suggestion: 'Alterne para a janela do Rocket League ou feche o jogo atual antes de iniciar novamente.',
      };
      this.logger.warn('GAME_ALREADY_RUNNING', error.message, {
        pid: existing.pid,
        imageName: existing.imageName,
        requestedMode: modeName,
      });

      const now = this.state.detectedAt || Date.now();
      this._setState({
        status: runningProcs.length > 0 ? 'running' : 'waiting_process',
        phaseMessage: runningProcs.length > 0
          ? `Rocket League em execução (PID ${existing.pid})`
          : `Inicialização do EasyAntiCheat em andamento (PID ${existing.pid})`,
        pid: existing.pid,
        startedAt: this.state.startedAt || now,
        detectedAt: runningProcs.length > 0 ? now : null,
        lastError: error,
      }, 'error');

      if (runningProcs.length > 0 && !this._monitorTimer) {
        this._startMonitoring(existing.pid);
      } else if (eacProcs.length > 0 && !this._waitTimer) {
        this._waitForProcess(token, this.configStore.getRocketLeagueConfig().launchTimeoutMs);
      }
      return { ok: false, error, state: this.getState() };
    }

    // 2. Validar instalação, executável, permissões e dependências
    const rlConfig = this.configStore.getRocketLeagueConfig();
    const validation = validateInstallation(rlConfig);
    if (!validation.ok) {
      const primary = validation.errors[0];
      this.logger.error('GAME_VALIDATION_FAILED', primary.message, {
        code: primary.code,
        errors: validation.errors,
        warnings: validation.warnings,
        checks: validation.checks,
      });
      this._setState({
        status: 'idle',
        phaseMessage: '',
        pid: null,
        lastError: primary,
      }, 'error');
      return { ok: false, error: primary, errors: validation.errors, validation, state: this.getState() };
    }

    const { installation, checks, warnings } = validation;
    const requestedMethod = rlConfig.launchMethod || 'auto';
    let method = checks.effectiveMethod;

    // No modo automático, se o Epic Games Launcher já estiver aberto e houver URI Epic,
    // tenta iniciar autenticado pela Epic com fallback automático rápido para Launcher.exe.
    const epicAlreadyRunning = installation.source === 'epic' && installation.epicUri
      ? (await queryProcessesByImage(EPIC_IMAGE_NAME)).length > 0
      : false;
    const allowEpicFallback = requestedMethod === 'auto' && Boolean(checks.officialLauncherAvailable);
    if (requestedMethod === 'auto' && epicAlreadyRunning && checks.epicLauncherAvailable) {
      method = 'epic_uri';
    }

    if (warnings.length > 0) {
      this.logger.warn('GAME_VALIDATION_WARNINGS', 'Avisos durante validação do Rocket League', { warnings, method });
    }

    this._setState({
      status: 'launching',
      method,
      startedAt: Date.now(),
      phaseMessage: method === 'official_launcher'
        ? 'Iniciando Rocket League via Launcher oficial (EasyAntiCheat)…'
        : method === 'epic_uri'
          ? 'Acionando Epic Games Launcher para abrir o Rocket League…'
          : method === 'steam_uri'
            ? 'Acionando Steam para abrir o Rocket League…'
            : 'Iniciando RocketLeague.exe…',
    });

    // 3. Disparar inicialização conforme estratégia
    try {
      if (method === 'epic_uri') {
        this.logger.info('GAME_LAUNCH_EPIC_URI', 'Abrindo Rocket League via protocolo oficial da Epic Games', {
          epicUri: installation.epicUri,
          installDir: installation.installDir,
          modeName,
          epicAlreadyRunning,
          allowEpicFallback,
        });
        await this.openExternal(installation.epicUri);
        this._waitForProcess(token, rlConfig.launchTimeoutMs, {
          method: 'epic_uri',
          installation,
          modeName,
          allowEpicFallback,
          directTimeoutMs: rlConfig.directTimeoutMs,
          launchTimeoutMs: rlConfig.launchTimeoutMs,
        });
        return { ok: true, method, warnings, state: this.getState() };
      }

      if (method === 'steam_uri') {
        this.logger.info('GAME_LAUNCH_STEAM_URI', 'Abrindo Rocket League via protocolo oficial da Steam', {
          steamUri: installation.steamUri,
          installDir: installation.installDir,
          modeName,
        });
        await this.openExternal(installation.steamUri);
        this._waitForProcess(token, rlConfig.launchTimeoutMs, { method: 'steam_uri', installation, modeName });
        return { ok: true, method, warnings, state: this.getState() };
      }

      await this._spawnExecutable(method, installation, modeName);
      const waitTimeout = method === 'official_launcher' ? rlConfig.launchTimeoutMs : rlConfig.directTimeoutMs;
      this._waitForProcess(token, waitTimeout, { method, installation, modeName });
      return { ok: true, method, warnings, state: this.getState() };
    } catch (err) {
      const targetExe = method === 'official_launcher' ? installation.launcherExePath : installation.exePath;
      const mapped = (method === 'direct_exe' || method === 'official_launcher')
        ? mapSpawnError(err, targetExe)
        : {
          code: 'LAUNCH_FAILED',
          message: `Falha ao acionar o inicializador (${method === 'epic_uri' ? 'Epic Games' : 'Steam'}).`,
          detail: err ? (err.message || String(err)) : 'Erro desconhecido ao abrir URI',
          suggestion: 'Verifique se o cliente Epic/Steam está instalado ou use o método Automático em Opções › Rocket League.',
        };
      this.logger.error('GAME_LAUNCH_ERROR', mapped.message, {
        code: mapped.code,
        detail: mapped.detail,
        method,
      });
      this._setState({
        status: 'idle',
        phaseMessage: '',
        pid: null,
        lastError: mapped,
      }, 'error');
      return { ok: false, error: mapped, state: this.getState() };
    }
  }

  async _spawnExecutable(method, installation, modeName) {
    const targetExe = method === 'official_launcher' ? installation.launcherExePath : installation.exePath;
    this.logger.info(
      method === 'official_launcher' ? 'GAME_LAUNCH_OFFICIAL_LAUNCHER' : 'GAME_LAUNCH_DIRECT_EXE',
      method === 'official_launcher'
        ? 'Iniciando Rocket League via Binaries\\Win64\\Launcher.exe'
        : 'Iniciando executável RocketLeague.exe diretamente',
      {
        exePath: targetExe,
        cwd: installation.binDir,
        modeName,
      }
    );

    const child = spawn(targetExe, [], {
      cwd: installation.binDir,
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    this._directChild = method === 'direct_exe' ? child : null;

    await new Promise((resolve, reject) => {
      let settled = false;
      child.once('spawn', () => {
        if (settled) return;
        settled = true;
        try { child.unref(); } catch { /* ignore */ }
        resolve();
      });
      child.once('error', err => {
        if (settled) return;
        settled = true;
        reject(err);
      });
    });

    child.once('exit', (code, signal) => {
      if (method === 'direct_exe') {
        this._directExitCode = code;
        this._directExitSignal = signal;
      }
      this.logger.info('CHILD_PROCESS_EXIT', 'Processo filho disparado encerrou', {
        method,
        pid: child.pid,
        exitCode: code,
        signal,
      });
    });
  }

  _waitForProcess(token, timeoutMs, ctx = {}) {
    this._clearTimers();
    const waitStart = Date.now();
    let eacSeen = false;
    let epicFallbackTriggered = false;
    let epicDirectRetried = false;

    this._setState({
      status: 'waiting_process',
      phaseMessage: 'Aguardando o processo RocketLeague.exe iniciar…',
    });

    const check = async () => {
      if (token !== this._launchToken) {
        this._clearTimers();
        return;
      }

      const procs = await queryProcessesByImage(GAME_IMAGE_NAME);
      if (procs.length > 0) {
        this._clearTimers();
        const pid = procs[0].pid;
        const now = Date.now();
        this.logger.info('GAME_PROCESS_DETECTED', `Rocket League em execução (PID ${pid})`, {
          pid,
          modeId: this.state.modeId,
          modeName: this.state.modeName,
          method: this.state.method,
          startupMs: now - (this.state.startedAt || waitStart),
        });
        this._setState({
          status: 'running',
          phaseMessage: `Rocket League em execução (PID ${pid})`,
          pid,
          detectedAt: now,
          lastError: null,
        }, 'running');
        this._startMonitoring(pid);
        return;
      }

      // Se processo direto já saiu antes de aparecer/estabilizar
      if (this._directChild && this._directExitCode !== null) {
        this._clearTimers();
        const error = {
          code: 'UNEXPECTED_EXIT',
          message: `Rocket League encerrou inesperadamente durante a inicialização (código ${this._directExitCode}).`,
          detail: `PID ${this._directChild.pid} encerrou com exitCode=${this._directExitCode}, signal=${this._directExitSignal || 'none'}.`,
          suggestion: 'Verifique os logs do Rocket League e tente iniciar pelo método Automático em Opções › Rocket League.',
        };
        this.logger.error('UNEXPECTED_EXIT', error.message, {
          pid: this._directChild.pid,
          exitCode: this._directExitCode,
          signal: this._directExitSignal,
        });
        this._setState({
          status: 'idle',
          phaseMessage: '',
          pid: null,
          lastError: error,
        }, 'error');
        return;
      }

      // Verificar EasyAntiCheat intermediário para feedback transparente
      if (!eacSeen) {
        const eac = await queryProcessesByImage(EAC_IMAGE_NAME);
        if (eac.length > 0) {
          eacSeen = true;
          this.logger.info('GAME_EAC_DETECTED', 'Bootstrap do EasyAntiCheat detectado', { pid: eac[0].pid });
          this._setState({
            phaseMessage: 'EasyAntiCheat inicializando o Rocket League…',
          });
        }
      }

      // Proteção contra falha silenciosa do protocolo com.epicgames.launcher://
      const elapsed = Date.now() - waitStart;
      if (ctx.method === 'epic_uri' && !eacSeen && !epicFallbackTriggered && elapsed >= EPIC_PROTOCOL_PROBE_MS) {
        const epicProcs = await queryProcessesByImage(EPIC_IMAGE_NAME);
        if (epicProcs.length === 0) {
          // Protocolo Epic não subiu nem o EpicGamesLauncher nem o EAC/jogo!
          if (!epicDirectRetried && ctx.installation?.epicLauncherPath && !ctx.allowEpicFallback) {
            epicDirectRetried = true;
            this.logger.warn('EPIC_URI_RETRY_BINARY', 'Protocolo com.epicgames.launcher:// não respondeu; tentando acionar EpicGamesLauncher.exe diretamente', {
              epicLauncherPath: ctx.installation.epicLauncherPath,
              elapsedMs: elapsed,
            });
            this._setState({ phaseMessage: 'Protocolo Epic não respondeu; tentando acionar Epic Games Launcher…' });
            try {
              const ep = spawn(ctx.installation.epicLauncherPath, [ctx.installation.epicUri], {
                detached: true,
                stdio: 'ignore',
                windowsHide: false,
              });
              ep.unref();
            } catch { /* treated on next probe */ }
            return;
          }

          if (ctx.allowEpicFallback && ctx.installation?.launcherExePath) {
            epicFallbackTriggered = true;
            this.logger.warn('EPIC_URI_SILENT_FAILURE_FALLBACK', 'Protocolo Epic não respondeu; acionando fallback automático via Binaries\\Win64\\Launcher.exe', {
              elapsedMs: elapsed,
              launcherExePath: ctx.installation.launcherExePath,
            });
            this._setState({
              method: 'official_launcher',
              phaseMessage: 'Epic não respondeu; iniciando via Launcher oficial (EAC)…',
            });
            try {
              await this._spawnExecutable('official_launcher', ctx.installation, ctx.modeName);
            } catch (err) {
              this._clearTimers();
              const mapped = mapSpawnError(err, ctx.installation.launcherExePath);
              this.logger.error('EPIC_FALLBACK_FAILED', mapped.message, mapped);
              this._setState({ status: 'idle', phaseMessage: '', pid: null, lastError: mapped }, 'error');
            }
            return;
          }

          if (elapsed >= EPIC_PROTOCOL_PROBE_MS + 6000) {
            this._clearTimers();
            const error = {
              code: 'EPIC_PROTOCOL_FAILED',
              message: 'O Epic Games Launcher não respondeu ao protocolo com.epicgames.launcher://.',
              detail: `Nem EpicGamesLauncher.exe nem RocketLeague.exe iniciaram após ${Math.round(elapsed / 1000)}s. Isso ocorre quando o cliente Epic está fechado ou com falha no atualizador.`,
              suggestion: 'Use "Iniciar via Launcher oficial (EAC)" abaixo ou abra o Epic Games Launcher manualmente antes de tentar via URI.',
              canFallbackOfficial: Boolean(ctx.installation?.launcherExePath),
            };
            this.logger.error('EPIC_PROTOCOL_FAILED', error.message, { elapsedMs: elapsed, canFallbackOfficial: error.canFallbackOfficial });
            this._setState({
              status: 'idle',
              phaseMessage: '',
              pid: null,
              lastError: error,
            }, 'error');
            return;
          }
        }
      }

      if (elapsed >= timeoutMs) {
        this._clearTimers();
        const error = {
          code: 'LAUNCH_TIMEOUT',
          message: 'Tempo limite excedido aguardando o Rocket League iniciar.',
          detail: `O processo ${GAME_IMAGE_NAME} não apareceu em ${Math.round(timeoutMs / 1000)}s (método: ${this.state.method}).`,
          suggestion: 'Verifique se o Epic Games Launcher solicitou login, atualização ou confirmação de segurança.',
          canFallbackOfficial: this.state.method === 'epic_uri' && Boolean(ctx.installation?.launcherExePath),
        };
        this.logger.error('LAUNCH_TIMEOUT', error.message, {
          timeoutMs,
          method: this.state.method,
          eacSeen,
        });
        this._setState({
          status: 'idle',
          phaseMessage: '',
          pid: null,
          lastError: error,
        }, 'error');
      }
    };

    check();
    this._waitTimer = setInterval(check, 1000);
  }

  _startMonitoring(pid) {
    this._clearTimers();
    const token = this._launchToken;

    this._monitorTimer = setInterval(async () => {
      if (token !== this._launchToken) {
        this._clearTimers();
        return;
      }

      const procs = await queryProcessesByImage(GAME_IMAGE_NAME);
      if (procs.length > 0) {
        // Atualiza PID caso o jogo tenha reiniciado sob outro PID via bootstrapper
        if (procs[0].pid !== this.state.pid) {
          this.logger.info('GAME_PID_CHANGED', 'PID do Rocket League atualizado', {
            oldPid: this.state.pid,
            newPid: procs[0].pid,
          });
          this._setState({
            pid: procs[0].pid,
            phaseMessage: `Rocket League em execução (PID ${procs[0].pid})`,
          });
        }
        return;
      }

      // Processo encerrado!
      this._clearTimers();
      const endedAt = Date.now();
      const durationMs = this.state.detectedAt ? endedAt - this.state.detectedAt : 0;
      const exitCode = this._directExitCode;
      const unexpectedByCode = exitCode !== null && exitCode !== 0;
      const unexpectedByDuration = this.state.method !== 'attached' && durationMs < UNEXPECTED_EXIT_THRESHOLD_MS;
      const unexpected = unexpectedByCode || unexpectedByDuration;

      const sessionSummary = {
        pid: this.state.pid,
        modeId: this.state.modeId,
        modeName: this.state.modeName,
        method: this.state.method,
        startedAt: this.state.detectedAt || this.state.startedAt,
        endedAt,
        durationMs,
        exitCode,
        unexpected,
      };

      let lastError = null;
      if (unexpected) {
        lastError = {
          code: 'UNEXPECTED_EXIT',
          message: unexpectedByCode
            ? `Rocket League encerrou inesperadamente (código de saída ${exitCode}).`
            : `Rocket League fechou rapidamente (${(durationMs / 1000).toFixed(1)}s), o que pode indicar falha de inicialização.`,
          detail: `PID ${sessionSummary.pid} encerrado após ${durationMs}ms (exitCode=${exitCode === null ? 'indisponível/externo' : exitCode}).`,
          suggestion: 'Verifique o log do RLUT e os logs em Documents\\My Games\\Rocket League\\TAGame\\Logs.',
        };
        this.logger.warn('UNEXPECTED_EXIT', lastError.message, sessionSummary);
      } else {
        this.logger.info('GAME_PROCESS_EXITED', `Rocket League encerrado normalmente após ${(durationMs / 1000).toFixed(1)}s`, sessionSummary);
      }

      this._setState({
        status: 'idle',
        phaseMessage: '',
        pid: null,
        detectedAt: null,
        startedAt: null,
        lastError,
        lastSession: sessionSummary,
      }, unexpected ? 'unexpected_exit' : 'ended');
    }, 2000);
  }

  isGameActive() {
    return this.state.status === 'running' || this.state.status === 'waiting_process' || this.state.status === 'launching';
  }

  recordLauncherClosedWhileGameRunning() {
    if (!this.isGameActive()) return false;
    this.logger.warn('LAUNCHER_CLOSED_WHILE_GAME_RUNNING', 'Launcher fechado enquanto o Rocket League estava em execução; o processo do jogo foi mantido aberto.', {
      status: this.state.status,
      pid: this.state.pid,
      modeName: this.state.modeName,
      elapsedMs: this.state.detectedAt ? Date.now() - this.state.detectedAt : 0,
    });
    this._clearTimers();
    return true;
  }

  dispose() {
    this._clearTimers();
  }
}

module.exports = {
  RocketLeagueProcessManager,
  queryProcessesByImage,
  parseTasklistCsv,
  GAME_IMAGE_NAME,
  EAC_IMAGE_NAME,
};
