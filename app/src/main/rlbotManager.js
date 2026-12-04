'use strict';
const { EventEmitter } = require('events');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const { validateInstallation } = require('./rlDetector');
const { queryProcessesByImage, GAME_IMAGE_NAME, EAC_IMAGE_NAME } = require('./rlProcessManager');
const { scanAllBots, BOT_ADAPTERS, inspectSingleBot } = require('./rlbotRegistry');
const { resolvePlayerLivery } = require('./proPresetsService');

const ARENAS = [
  { id: 'Stadium_P', name: 'DFH Stadium' },
  { id: 'EuroStadium_P', name: 'Mannfield' },
  { id: 'cs_p', name: 'Champions Field' },
  { id: 'Park_P', name: 'Beckwith Park' },
  { id: 'UtopiaStadium_P', name: 'Utopia Coliseum' },
  { id: 'NeoTokyo_Standard_P', name: 'Neo Tokyo' },
  { id: 'TrainStation_P', name: 'Urban Central' },
  { id: 'Street_P', name: 'Sovereign Heights' },
];

const MATCH_LENGTHS = [
  { id: 'FiveMinutes', name: '5 Minutos' },
  { id: 'TenMinutes', name: '10 Minutos' },
  { id: 'TwentyMinutes', name: '20 Minutos' },
  { id: 'Unlimited', name: 'Ilimitado' },
];

const BOOST_MODES = [
  { id: 'NormalBoost', name: 'Normal' },
  { id: 'UnlimitedBoost', name: 'Ilimitado' },
  { id: 'RapidRecharge', name: 'Recarga Rápida' },
  { id: 'SlowRecharge', name: 'Recarga Lenta' },
  { id: 'NoBoost', name: 'Sem Boost' },
];

const GAME_MODES = [
  { id: 'Soccar', name: 'Soccar (Padrão)' },
  { id: 'Hoops', name: 'Hoops' },
  { id: 'Snowday', name: 'Snowday' },
  { id: 'Dropshot', name: 'Dropshot' },
  { id: 'Rumble', name: 'Rumble' },
];

const SERIES_LENGTHS = [
  { id: 'Unlimited', short: '1 JOGO', name: 'Partida Única', sub: 'Jogo único rápido' },
  { id: 'ThreeGames', short: 'MD3', name: 'Melhor de 3', sub: 'Primeiro a 2 vitórias' },
  { id: 'FiveGames', short: 'MD5', name: 'Melhor de 5', sub: 'Primeiro a 3 vitórias' },
  { id: 'SevenGames', short: 'MD7', name: 'Melhor de 7', sub: 'Primeiro a 4 vitórias' },
];

const BOT_TACTICS = {
  goleiro_max: {
    id: 'goleiro_max',
    name: 'Goleiro Máx. (Defesa Máxima)',
    short: 'GOL MÁX',
    engines: ['bot-rain', 'bot-ducky', 'bot-lebot-fury'],
    note: 'Defesa máxima ativada: goleiro fixo (Rain) + interceptação total (Ducky/Fury).',
  },
  ultradefensivo: {
    id: 'ultradefensivo',
    name: 'Ultradefensivo',
    short: 'ULTRA DEF',
    engines: ['bot-ducky', 'bot-rain', 'bot-lebot-fury'],
    note: 'Postura Ultradefensiva: cobertura profunda e bloqueios prioritários (Ducky/Rain).',
  },
  defensivo: {
    id: 'defensivo',
    name: 'Defensivo',
    short: 'DEFENSIVO',
    engines: ['bot-lebot-fury', 'bot-rain', 'bot-megabyte'],
    note: 'Postura Defensiva: antecipação e rotação segura de 3º homem (Fury/Rain).',
  },
  equilibrado: {
    id: 'equilibrado',
    name: 'Equilibrado',
    short: 'EQUILIBR.',
    engines: null,
    note: 'Postura Equilibrada: PlayStyle original de cada jogador.',
  },
  ataque: {
    id: 'ataque',
    name: 'Ataque',
    short: 'ATAQUE',
    engines: ['bot-galactusv2', 'bot-chronos', 'bot-megabyte'],
    note: 'Postura de Ataque: pressão ofensiva e mecânica aérea avançada (GalactusV2/Chronos).',
  },
  agressivo: {
    id: 'agressivo',
    name: 'Agressivo',
    short: 'AGRESSIVO',
    engines: ['bot-ripple-1-1', 'bot-dice', 'bot-ripple-1-0'],
    note: 'Postura Agressiva: desafios físicos intensos no 50/50 e demos (Ripple 1.1/Dice).',
  },
  ataque_total: {
    id: 'ataque_total',
    name: 'Ataque Total (Máximo)',
    short: 'ATK TOTAL',
    engines: ['bot-ripple-1-1', 'bot-galactusv2', 'bot-ripple-1-1'],
    note: 'Ataque Total (Máximo): blitz ofensiva constante no campo adversário (Ripple 1.1/GalactusV2).',
  },
};

function checkTcpPort(port, timeoutMs = 300) {
  return new Promise(resolve => {
    const sock = new net.Socket();
    let done = false;
    const finish = ok => {
      if (done) return;
      done = true;
      try { sock.destroy(); } catch { /* ignore */ }
      resolve(ok);
    };
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => finish(true));
    sock.once('timeout', () => finish(false));
    sock.once('error', () => finish(false));
    sock.connect(port, '127.0.0.1');
  });
}

class RLBotManager extends EventEmitter {
  constructor({ userDataDir, configStore, clubService, cardPackService, rlutDb, logger }) {
    super();
    this.userDataDir = userDataDir;
    this.runtimeDir = path.join(userDataDir, 'rlbot-runtime');
    this.configStore = configStore;
    this.clubService = clubService;
    this.cardPackService = cardPackService;
    this.rlutDb = rlutDb;
    this.logger = logger;

    this.lastScan = null;
    this.verificationCache = {}; // botCardId -> { ok, verifiedAt, error, elapsedMs }
    this.matchChild = null;
    this.matchState = {
      status: 'idle', // 'idle' | 'validating' | 'launching_rl' | 'starting_server' | 'waiting_agents' | 'active' | 'ending' | 'error'
      phaseMessage: '',
      matchId: null,
      modeName: null,
      arenaName: null,
      seriesShort: '1 JOGO',
      seriesGameNum: 1,
      seriesBlueWins: 0,
      seriesOrangeWins: 0,
      seriesWinsNeeded: 1,
      seriesBestOf: 1,
      blueScore: 0,
      orangeScore: 0,
      startedAt: null,
      bots: [],
      logs: [],
      lastError: null,
    };

    this._ensureRuntimeScript();
    this.scanBots();
  }

  _ensureRuntimeScript() {
    fs.mkdirSync(this.runtimeDir, { recursive: true });
    const src = path.join(__dirname, '..', 'rlbot', 'run_match.py');
    const dst = path.join(this.runtimeDir, 'run_match.py');
    const content = fs.readFileSync(src, 'utf8');
    fs.writeFileSync(dst, content, 'utf8');
    this.runnerScriptPath = dst;
  }

  getState() {
    return {
      ...this.matchState,
      arenas: ARENAS,
      matchLengths: MATCH_LENGTHS,
      boostModes: BOOST_MODES,
      gameModes: GAME_MODES,
      seriesLengths: SERIES_LENGTHS,
    };
  }

  _updateMatchState(patch, eventType = 'status', extra = null) {
    this.matchState = { ...this.matchState, ...patch };
    this.emit('status', { eventType, state: this.getState(), ...(extra || {}) });
  }

  _appendMatchLog(line) {
    const logs = [...this.matchState.logs, { ts: Date.now(), text: String(line) }].slice(-40);
    this._updateMatchState({ logs }, 'log');
  }

  scanBots() {
    const scan = scanAllBots();
    this.lastScan = scan;

    // Atualiza compatibility_json real de cada motor RLBot e de todos os jogadores que usam aquele playstyle
    if (this.rlutDb) {
      try {
        const upd = this.rlutDb.db.prepare('UPDATE bot_cards SET compatibility_json = ?, updated_at = ? WHERE id = ? OR playstyle_bot_id = ?');
        const now = Date.now();
        this.rlutDb.transaction(() => {
          for (const b of scan.bots) {
            const ver = this.verificationCache[b.botCardId];
            const compatObj = {
              ecosystem: 'RLBot v5',
              status: b.status,
              statusLabel: ver?.ok ? 'Verificado em execução real (RLBot v5)' : b.statusLabel,
              tech: b.tech,
              agentId: b.agentId,
              language: b.language,
              developer: b.developer,
              hivemind: b.hivemind,
              tags: b.tags,
              tomlPath: b.tomlPath,
              exePath: b.exePath,
              issues: b.issues,
              notes: b.notes,
              verifiedOk: ver ? ver.ok : null,
              verifiedAt: ver ? ver.verifiedAt : null,
            };
            upd.run(JSON.stringify(compatObj), now, b.botCardId, b.botCardId);
          }
        });
      } catch (err) {
        this.logger?.warn('RLBOT_COMPAT_SYNC', 'Falha ao atualizar compatibilidade dos bots no SQLite', { error: err.message });
      }
    }

    this.logger?.info('RLBOT_SCAN', `Auditoria RLBot v5 concluída: ${scan.readyCount}/${scan.totalCount} bots compatíveis`, {
      serverAvailable: scan.infra.serverAvailable,
      pythonAvailable: scan.infra.pythonAvailable,
      botPackDir: scan.infra.primaryBotPackDir,
    });

    return this.getBotsReport();
  }

  getBotsReport() {
    if (!this.lastScan) this.scanBots();
    return {
      ...this.lastScan,
      bots: this.lastScan.bots.map(b => ({
        ...b,
        verification: this.verificationCache[b.botCardId] || null,
      })),
    };
  }

  async verifyBot(botCardId, variant = 'default') {
    const report = this.getBotsReport();
    if (!report.infra.serverAvailable || !report.infra.pythonAvailable) {
      throw new Error('Infraestrutura RLBot v5 (RLBotServer.exe + Python SDK rlbot) não encontrada nesta máquina.');
    }
    const adapter = BOT_ADAPTERS.find(a => a.botCardId === botCardId);
    if (!adapter) throw new Error('Bot não encontrado no registro modular.');
    const inspected = inspectSingleBot(adapter, report.infra.botPackDirs, variant);
    if (!inspected.compatible || !inspected.tomlPath) {
      const fail = {
        ok: false,
        botCardId,
        verifiedAt: Date.now(),
        error: inspected.issues.join(' | ') || 'Bot não instalado ou incompatível.',
      };
      this.verificationCache[botCardId] = fail;
      this.scanBots();
      return fail;
    }

    this._ensureRuntimeScript();
    this.logger?.info('RLBOT_VERIFY_BOT', `Testando inicialização real do bot ${inspected.displayName}`, {
      botCardId,
      tomlPath: inspected.tomlPath,
      variant,
    });

    const result = await new Promise(resolve => {
      const child = spawn(
        report.infra.pythonPath,
        [this.runnerScriptPath, 'verify-bot', inspected.tomlPath, report.infra.serverPath],
        { windowsHide: true }
      );
      let finalEvt = null;
      let rawErr = '';
      const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
        resolve({ ok: false, error: 'Timeout (20s) aguardando inicialização do bot.' });
      }, 20000);

      child.stdout.on('data', chunk => {
        for (const line of String(chunk).split(/\r?\n/)) {
          const t = line.trim();
          if (!t.startsWith('{')) continue;
          try {
            const obj = JSON.parse(t);
            if (obj.event === 'verify_result') finalEvt = obj;
          } catch { /* ignore */ }
        }
      });
      child.stderr.on('data', chunk => { rawErr += String(chunk); });
      child.once('close', code => {
        clearTimeout(timer);
        if (finalEvt) {
          resolve({ ...finalEvt, botCardId, verifiedAt: Date.now() });
        } else {
          resolve({
            ok: false,
            botCardId,
            verifiedAt: Date.now(),
            error: rawErr.trim() || `Verificador encerrou sem resultado (code=${code}).`,
          });
        }
      });
    });

    this.verificationCache[botCardId] = result;
    this.scanBots();
    this.logger?.info('RLBOT_VERIFY_RESULT', `Resultado do teste de ${inspected.displayName}: ${result.ok ? 'OK' : 'FALHA'}`, result);
    return result;
  }

  async closeRocketLeagueProcesses() {
    if (process.platform !== 'win32') return { ok: true };
    const killImg = img => new Promise(resolve => {
      const p = spawn('taskkill', ['/IM', img, '/F'], { windowsHide: true, stdio: 'ignore' });
      p.once('close', () => resolve());
      p.once('error', () => resolve());
    });
    await killImg('RLBotServer.exe');
    await killImg(GAME_IMAGE_NAME);
    await killImg(EAC_IMAGE_NAME);
    await new Promise(r => setTimeout(r, 900));
    this.logger?.info('RLBOT_CLOSE_RL', 'Instâncias anteriores de RLBotServer/Rocket League/EAC encerradas');
    return { ok: true };
  }

  async _isOpenRocketLeagueRlbotReady() {
    if (await checkTcpPort(23234, 250)) return true;
    if (await checkTcpPort(23233, 250)) return true;
    if (process.platform !== 'win32') return false;
    return new Promise(resolve => {
      const ps = spawn('powershell', [
        '-NoProfile', '-Command',
        "(Get-CimInstance Win32_Process -Filter \"Name='RocketLeague.exe'\" | Select-Object -ExpandProperty CommandLine) -join ' '",
      ], { windowsHide: true });
      let out = '';
      ps.stdout.on('data', c => { out += String(c); });
      ps.once('close', () => resolve(out.toLowerCase().includes('-rlbot')));
      ps.once('error', () => resolve(false));
    });
  }

  async _maybeLaunchBakkesMod(report, wantBakkesMod) {
    if (!wantBakkesMod || !report?.infra?.bakkesModAvailable || !report.infra.bakkesModPath) return false;
    try {
      const running = await queryProcessesByImage('BakkesMod.exe');
      if (running.length > 0) {
        this._appendMatchLog(`BakkesMod já está em execução (PID ${running[0].pid}).`);
        return true;
      }
      const bm = spawn(report.infra.bakkesModPath, [], {
        cwd: path.dirname(report.infra.bakkesModPath),
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      bm.unref();
      this._appendMatchLog('BakkesMod iniciado para a sessão offline (sem EAC).');
      this.logger?.info('RLBOT_BAKKESMOD_START', 'BakkesMod iniciado para sessão offline', { path: report.infra.bakkesModPath });
      return true;
    } catch (err) {
      this._appendMatchLog(`[Aviso] Não foi possível iniciar o BakkesMod: ${err.message}`);
      return false;
    }
  }

  async launchOfflineFreeplay(spec = {}) {
    return this.startAiMatch({
      modeId: spec.modeId || 'offline',
      modeName: spec.modeName || 'Rocket League Offline (Sem EAC)',
      includeHuman: true,
      freeplay: true,
      map: spec.map || 'Stadium_P',
      blueBots: [],
      orangeBots: [],
      useBakkesMod: spec.useBakkesMod,
      closeExistingOnlineRl: spec.closeExistingOnlineRl,
    });
  }

  async startAiMatch(spec = {}) {
    if (this.matchChild || ['validating', 'launching_rl', 'starting_server', 'waiting_agents', 'waiting_confirm', 'active'].includes(this.matchState.status)) {
      throw new Error('Já existe uma partida RLBot em andamento ou inicializando.');
    }

    const report = this.scanBots();
    if (!report.infra.serverAvailable) {
      throw new Error('RLBotServer.exe não foi encontrado neste computador. Instale o RLBot v5 para jogar offline com bots.');
    }
    if (!report.infra.pythonAvailable) {
      throw new Error('Runtime Python com SDK rlbot v5 não localizado.');
    }

    const isFreeplay = Boolean(spec.freeplay);
    const blueBots = Array.isArray(spec.blueBots) ? spec.blueBots : [];
    const orangeBots = Array.isArray(spec.orangeBots) ? spec.orangeBots : [];
    const includeHuman = spec.includeHuman !== false;
    const totalBlue = (includeHuman ? 1 : 0) + blueBots.length;
    const totalOrange = orangeBots.length;

    if (!isFreeplay) {
      if (totalBlue === 0 || totalOrange === 0) {
        throw new Error('Cada equipe precisa ter pelo menos 1 participante para iniciar a partida.');
      }
      if (totalBlue > 4 || totalOrange > 4 || (totalBlue + totalOrange) > 8) {
        throw new Error('Respeite o limite do Rocket League / RLBot: máximo 4 por equipe (até 4v4 / 8 jogadores).');
      }
    }

    // Verifica se o Rocket League já está aberto:
    // - Se aberto em modo OFFLINE (-rlbot, sem EAC), REAPROVEITA o jogo aberto sem precisar quitar!
    // - Só pede para fechar se estiver em modo ONLINE com EasyAntiCheat ou aberto fora do modo -rlbot.
    const eacProcs = await queryProcessesByImage(EAC_IMAGE_NAME);
    const rlProcs = await queryProcessesByImage(GAME_IMAGE_NAME);
    let reuseOpenGame = false;
    if (eacProcs.length > 0) {
      if (spec.closeExistingOnlineRl) {
        await this.closeRocketLeagueProcesses();
      } else {
        const pid = (rlProcs[0] || eacProcs[0]).pid;
        const err = new Error(
          `O Rocket League está aberto em modo ONLINE com EasyAntiCheat (PID ${pid}). Feche a instância online para iniciar os bots no modo offline sem anti-cheat.`
        );
        err.code = 'ONLINE_GAME_CONFLICT';
        throw err;
      }
    } else if (rlProcs.length > 0) {
      const canReuse = await this._isOpenRocketLeagueRlbotReady();
      if (canReuse) {
        reuseOpenGame = true;
      } else if (spec.closeExistingOnlineRl) {
        await this.closeRocketLeagueProcesses();
      } else {
        const pid = rlProcs[0].pid;
        const err = new Error(
          `O Rocket League já está aberto (PID ${pid}) sem o modo -rlbot. Deseja reiniciar o jogo em modo offline (-rlbot) para conectar os bots?`
        );
        err.code = 'ONLINE_GAME_CONFLICT';
        throw err;
      }
    }

    // Validação individual dos jogadores/playstyles escolhidos (Dificuldade Máxima 100% — stock bot.toml)
    const ultimateMode = Boolean(spec.ultimateMode);
    const blueTacticDef = BOT_TACTICS[spec.blueTactic] || BOT_TACTICS.equilibrado;
    const botMap = Object.fromEntries(report.bots.map(b => [b.botCardId, b]));
    const catalogList = this.cardPackService ? this.cardPackService.getBotCatalog({ includeDisabled: true }) : [];
    const cardMap = Object.fromEntries(catalogList.map(c => [c.id, c]));
    const resolvedCars = [];
    const fallbackNotes = [];
    if (ultimateMode) {
      fallbackNotes.push('Modo Ultimate ATIVO: todos os jogadores usam Ripple 1.1 na dificuldade máxima (100%).');
    } else if (blueTacticDef && blueTacticDef.id !== 'equilibrado') {
      fallbackNotes.push(`[Tática Casa · ${blueTacticDef.name}] ${blueTacticDef.note}`);
    }
    if (includeHuman) {
      resolvedCars.push({ type: 'human', team: 0 });
    }

    const resolveEntry = (entry, team, slotIdxInTeam = 0) => {
      const rawId = typeof entry === 'string' ? entry : (entry.botCardId || entry.playerCardId || entry.id);
      const variant = typeof entry === 'object' && entry.variant === 'alt' ? 'alt' : 'default';
      const card = cardMap[rawId] || null;
      let requestedEngineId = (typeof entry === 'object' && entry.playstyleBotId)
        || (card && card.playstyleBotId)
        || rawId;

      const playerName = (typeof entry === 'object' && entry.playerName)
        || (card && card.cardType !== 'playstyle_engine' ? card.name : null)
        || null;

      // Modo Ultimate: todos viram Ripple 1.1 na dificuldade máxima
      // Tática escolhida pelo usuário (Goleiro Máx., Ultradefensivo, Defensivo, Ataque, Agressivo, Ataque Total) aplica-se aos bots do Time Casa!
      if (ultimateMode && botMap['bot-ripple-1-1']?.compatible) {
        requestedEngineId = 'bot-ripple-1-1';
      } else if (team === 0 && blueTacticDef?.engines?.length) {
        const chosenEng = blueTacticDef.engines[slotIdxInTeam % blueTacticDef.engines.length];
        if (botMap[chosenEng]?.compatible) requestedEngineId = chosenEng;
      } else if (card?.altPlaystyleBotId && botMap[card.altPlaystyleBotId]?.compatible) {
        if (Math.random() < 0.5) {
          requestedEngineId = card.altPlaystyleBotId;
          fallbackNotes.push(`${playerName || card.name} (Dual PlayStyle) sorteado com ${botMap[requestedEngineId].displayName} (Máx. 100%).`);
        }
      }

      let engineId = requestedEngineId;
      let info = botMap[engineId];
      if (!info) throw new Error(`Playstyle/Bot desconhecido: ${rawId}`);

      // Fallback transparente se o motor de playstyle (ex.: SeerV6 sem torch.amp local) estiver incompatível
      if ((!info.compatible || !info.tomlPath) && engineId === 'bot-seerv6-32400' && botMap['bot-rain']?.compatible) {
        fallbackNotes.push(`${playerName || info.displayName} (Tiki Taka / SeerV6 indisponível localmente) usando Rain (Tiki Taka+ · Máx. 100%).`);
        engineId = 'bot-rain';
        info = botMap[engineId];
      }

      let tomlPath = info.tomlPath;
      let displayBotName = playerName || info.displayName;
      if (variant === 'alt' && info.altTomlPath) {
        const altInspected = inspectSingleBot(BOT_ADAPTERS.find(a => a.botCardId === engineId), report.infra.botPackDirs, 'alt');
        if (!altInspected.compatible) {
          throw new Error(`A variante alternativa de "${info.displayName}" apresenta incompatibilidade: ${altInspected.issues.join('; ')}`);
        }
        tomlPath = info.altTomlPath;
        displayBotName = playerName || 'LeBot+';
      }
      if (!info.compatible || !tomlPath) {
        throw new Error(`O playstyle "${info.displayName}" (${displayBotName}) não está instalado ou apresenta incompatibilidade: ${info.issues.join('; ')}`);
      }
      const livery = resolvePlayerLivery({
        playerName: displayBotName,
        teamName: card?.teamName || card?.team_name || null,
        teamId: card?.teamId || card?.team_id || null,
        team,
      });
      resolvedCars.push({
        type: 'rlbot',
        team,
        botCardId: rawId,
        playstyleBotId: engineId,
        name: displayBotName,
        playerName: playerName || undefined,
        playstyleLabel: ultimateMode ? 'Ultimate · Ripple 1.1' : (card?.playstyleLabel || info.displayName),
        presetLabel: livery.presetLabel,
        presetSource: livery.presetSource,
        difficulty: 'max',
        botToml: tomlPath,
        livery,
      });
    };

    blueBots.forEach((b, idx) => resolveEntry(b, 0, idx));
    orangeBots.forEach((b, idx) => resolveEntry(b, 1, idx));

    // Validação do Rocket League
    const rlCfg = this.configStore.getRocketLeagueConfig();
    const rlValidation = validateInstallation(rlCfg);
    if (!rlValidation.ok || !rlValidation.installation) {
      throw new Error(rlValidation.errors?.[0]?.message || 'Instalação do Rocket League inválida.');
    }

    const arena = ARENAS.find(a => a.id === spec.map) || ARENAS[0];
    const seriesDef = SERIES_LENGTHS.find(s => s.id === spec.seriesLength) || SERIES_LENGTHS[0];
    const modeName = String(spec.modeName || 'Partida contra IA (RLBot)');
    const startedAt = Date.now();

    const winsNeeded = seriesDef.id === 'ThreeGames' ? 2 : seriesDef.id === 'FiveGames' ? 3 : seriesDef.id === 'SevenGames' ? 4 : 1;
    const bestOf = (winsNeeded * 2) - 1;

    this._updateMatchState({
      status: 'validating',
      phaseMessage: reuseOpenGame
        ? 'Conectando diretamente ao Rocket League já aberto (sem reiniciar)…'
        : 'Preparando modo OFFLINE (sem EasyAntiCheat) e infraestrutura RLBot v5…',
      matchId: `m-${startedAt}`,
      modeName,
      arenaName: arena.name,
      seriesShort: seriesDef.short,
      seriesGameNum: 1,
      seriesBlueWins: 0,
      seriesOrangeWins: 0,
      seriesWinsNeeded: winsNeeded,
      seriesBestOf: bestOf,
      blueScore: 0,
      orangeScore: 0,
      startedAt,
      bots: resolvedCars.filter(c => c.type === 'rlbot').map(c => ({ name: c.name, team: c.team, botCardId: c.botCardId })),
      logs: [
        { ts: startedAt, text: isFreeplay
          ? `Modo Offline sem EAC selecionado (${modeName} · ${arena.name}).`
          : `${reuseOpenGame ? '[Reaproveitando jogo aberto] ' : ''}Validados ${resolvedCars.length} participantes (${totalBlue}v${totalOrange} · ${seriesDef.short}) em ${arena.name} · Offline sem EAC · Dif. Máxima.` },
        ...fallbackNotes.map(n => ({ ts: startedAt, text: `[Playstyle] ${n}` })),
      ],
      lastError: null,
    });

    // BakkesMod opcional (somente se instalado e ativado pelo usuário)
    const wantBakkes = spec.useBakkesMod !== undefined ? Boolean(spec.useBakkesMod) : Boolean(rlCfg.launchBakkesMod);
    await this._maybeLaunchBakkesMod(report, wantBakkes);

    // Determina launcher oficial do RLBot v5 (Epic ou Steam conforme instalação detectada)
    const isSteam = rlValidation.installation.source === 'steam';
    const rlbotLauncher = isSteam ? 'Steam' : 'Epic';

    // Mapa de motores RLBot v5 por postura tática (para troca automática entre jogos MD3/MD5/MD7 caso o usuário mude com B/N na partida)
    const tacticEngineMap = {};
    for (const [tid, def] of Object.entries(BOT_TACTICS)) {
      if (Array.isArray(def.engines)) {
        tacticEngineMap[tid] = def.engines
          .map(eid => report.bots.find(b => b.botCardId === eid && b.compatible && b.tomlPath)?.tomlPath)
          .filter(Boolean);
      }
    }

    // Grava especificação JSON da partida
    this._ensureRuntimeScript();
    const specFile = path.join(this.runtimeDir, 'current_match_spec.json');
    const matchSpec = {
      serverPath: report.infra.serverPath,
      launcher: rlbotLauncher,
      reuseOpenGame,
      freeplay: isFreeplay,
      map: arena.id,
      matchLength: spec.matchLength || 'FiveMinutes',
      seriesLength: seriesDef.id,
      boost: spec.boost || 'NormalBoost',
      gameMode: spec.gameMode || 'Soccar',
      skipReplays: Boolean(spec.skipReplays),
      instantStart: Boolean(spec.instantStart),
      blueTactic: blueTacticDef.id,
      tacticEngineMap,
      readyTimeoutSeconds: 120,
      cars: resolvedCars,
    };
    fs.writeFileSync(specFile, JSON.stringify(matchSpec, null, 2), 'utf8');

    this._updateMatchState({
      status: 'starting_server',
      phaseMessage: reuseOpenGame
        ? `Enviando nova partida (${seriesDef.short}) ao Rocket League já aberto…`
        : `Iniciando RLBotServer v5 e Rocket League OFFLINE sem EAC (-rlbot)…`,
    });

    const childEnv = { ...process.env };
    delete childEnv.ELECTRON_RUN_AS_NODE;
    delete childEnv.__COMPAT_LAYER;
    const child = spawn(report.infra.pythonPath, [this.runnerScriptPath, 'match', specFile], {
      cwd: this.runtimeDir,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: childEnv,
      windowsHide: true,
    });
    this.matchChild = child;

    let stdoutBuf = '';
    child.stdout.on('data', chunk => {
      stdoutBuf += String(chunk);
      const parts = stdoutBuf.split(/\r?\n/);
      stdoutBuf = parts.pop() || '';
      for (const raw of parts) {
        const line = raw.trim();
        if (!line.startsWith('{')) continue;
        try {
          const evt = JSON.parse(line);
          this._handleRunnerEvent(evt, includeHuman);
        } catch { /* ignore */ }
      }
    });

    child.stderr.on('data', chunk => {
      const text = String(chunk).trim();
      if (text) this._appendMatchLog(`[stderr] ${text.slice(0, 220)}`);
    });

    child.once('close', code => {
      this.matchChild = null;
      if (['validating', 'launching_rl', 'starting_server', 'waiting_agents', 'waiting_confirm', 'active'].includes(this.matchState.status)) {
        const msg = code === 0 ? 'Partida encerrada.' : `Orquestrador RLBot encerrou (code=${code}).`;
        this._updateMatchState({
          status: code === 0 ? 'idle' : 'error',
          phaseMessage: '',
          lastError: code === 0 ? null : msg,
        }, code === 0 ? 'ended' : 'error');
      }
    });

    return { ok: true, state: this.getState() };
  }

  _handleRunnerEvent(evt, includeHuman) {
    const type = evt.event;
    if (type === 'launching_rl') {
      this._updateMatchState({ status: 'launching_rl', phaseMessage: 'Iniciando Rocket League em modo RLBot offline (-rlbot)…' });
      this._appendMatchLog(evt.line || 'RocketLeague.exe iniciado em modo RLBot (-rlbot)');
    } else if (type === 'rl_bridge_connected') {
      this._updateMatchState({ status: 'waiting_agents', phaseMessage: 'Rocket League conectado! Iniciando bots selecionados…' }, 'status', { bridgeConnected: true });
      this._appendMatchLog(evt.line || 'Rocket League conectado ao RLBotServer (porta 23233).');
    } else if (type === 'map_loading') {
      this._appendMatchLog(evt.line);
    } else if (type === 'server_starting') {
      this._updateMatchState({ status: 'starting_server', phaseMessage: `Iniciando RLBotServer v5 (porta ${evt.port})…` });
      this._appendMatchLog(`Iniciando RLBotServer na porta ${evt.port}…`);
    } else if (type === 'server_ready') {
      this._appendMatchLog(evt.reused
        ? `RLBotServer persistente reutilizado (porta ${evt.port}) — jogo aberto mantido.`
        : `RLBotServer pronto (PID ${evt.pid}, porta ${evt.port}).`);
    } else if (type === 'match_starting') {
      const gNum = Number(evt.gameNum || 1);
      const bo = Number(evt.bestOf || this.matchState.seriesBestOf || 1);
      const serTag = bo > 1 ? ` · Jogo ${gNum} (Série ${evt.seriesBlueWins ?? 0}×${evt.seriesOrangeWins ?? 0})` : '';
      this._updateMatchState({
        status: 'waiting_agents',
        seriesGameNum: gNum,
        seriesBlueWins: Number(evt.seriesBlueWins ?? this.matchState.seriesBlueWins ?? 0),
        seriesOrangeWins: Number(evt.seriesOrangeWins ?? this.matchState.seriesOrangeWins ?? 0),
        phaseMessage: evt.reusedGame
          ? `Iniciando no Rocket League já aberto${serTag}…`
          : `Carregando ${evt.playerCount} participantes${serTag}…`,
      }, 'status', { reusedGameStarting: Boolean(evt.reusedGame) });
      this._appendMatchLog(`Iniciando jogo ${gNum}${bo > 1 ? `/${bo}` : ''} em ${evt.map} (${evt.playerCount} jogadores)${evt.reusedGame ? ' no jogo já aberto' : ''}…`);
    } else if (type === 'bot_launched') {
      this._appendMatchLog(evt.line);
    } else if (type === 'agents_waiting' || type === 'agents_ready_progress') {
      this._updateMatchState({ status: 'waiting_agents', phaseMessage: 'Sincronizando bots (aguardando agentes prontos)…' });
      this._appendMatchLog(evt.line);
    } else if (type === 'server_log_warn') {
      this._appendMatchLog(`[RLBotServer] ${evt.line}`);
    } else if (type === 'match_active') {
      const gNum = Number(evt.gameNum || this.matchState.seriesGameNum || 1);
      const bo = Number(evt.bestOf || this.matchState.seriesBestOf || 1);
      const sBlue = Number(evt.seriesBlueWins ?? this.matchState.seriesBlueWins ?? 0);
      const sOrg = Number(evt.seriesOrangeWins ?? this.matchState.seriesOrangeWins ?? 0);
      const serTxt = bo > 1 ? ` · MD${bo} Jogo ${gNum} (Série ${sBlue}×${sOrg})` : '';
      this.logger?.info('RLBOT_MATCH_ACTIVE', 'Partida RLBot ativa na arena', { arena: this.matchState.arenaName, bots: this.matchState.bots, gameNum: gNum });
      this._updateMatchState({
        status: 'active',
        seriesGameNum: gNum,
        seriesBlueWins: sBlue,
        seriesOrangeWins: sOrg,
        phaseMessage: `Partida em andamento · ${this.matchState.arenaName}${serTxt}`,
        blueScore: Number(evt.blueScore || 0),
        orangeScore: Number(evt.orangeScore || 0),
      }, 'active');
      this._appendMatchLog(`Todos os bots prontos! Jogo ${gNum} iniciado na arena${bo > 1 ? ` (Série ${sBlue}×${sOrg})` : ''}.`);
    } else if (type === 'score_update') {
      this._updateMatchState({
        blueScore: Number(evt.blueScore || 0),
        orangeScore: Number(evt.orangeScore || 0),
      }, 'score');
      this._appendMatchLog(`Placar atualizado: Azul ${evt.blueScore} x ${evt.orangeScore} Laranja`);
    } else if (type === 'tactic_changed') {
      const tid = String(evt.tacticId || 'equilibrado');
      const def = BOT_TACTICS[tid] || BOT_TACTICS.equilibrado;
      const idx = Number.isInteger(evt.tacticIndex) ? evt.tacticIndex : Object.keys(BOT_TACTICS).indexOf(def.id);
      this.matchState.blueTactic = def.id;
      const keyLabel = evt.direction === 'def' ? 'B (Defesa)' : 'N (Ataque)';
      this._appendMatchLog(`[Tática ao vivo · Seu Time] ${def.name} selecionada via tecla ${keyLabel}.`);
      this.emit('tactic-changed', {
        tacticId: def.id,
        tacticIndex: idx >= 0 ? idx : 3,
        name: def.name,
        short: def.short,
        direction: evt.direction || 'atk',
        atEdge: Boolean(evt.atEdge),
        durationMs: 2600,
      });
    } else if (type === 'series_game_ended') {
      const gNum = Number(evt.gameNum || 1);
      const sBlue = Number(evt.seriesBlueWins || 0);
      const sOrg = Number(evt.seriesOrangeWins || 0);
      const bo = Number(evt.bestOf || 1);
      this._updateMatchState({
        seriesBlueWins: sBlue,
        seriesOrangeWins: sOrg,
        blueScore: Number(evt.blueScore || 0),
        orangeScore: Number(evt.orangeScore || 0),
        phaseMessage: bo > 1
          ? `Fim do Jogo ${gNum}: Azul ${evt.blueScore}×${evt.orangeScore} Laranja · Série MD${bo}: ${sBlue}×${sOrg}`
          : `Fim de jogo: Azul ${evt.blueScore}×${evt.orangeScore} Laranja`,
      }, 'score');
      this._appendMatchLog(`Fim do Jogo ${gNum}: Azul ${evt.blueScore} x ${evt.orangeScore} Laranja${bo > 1 ? ` | Série MD${bo}: ${sBlue} x ${sOrg}` : ''}.`);
    } else if (type === 'series_waiting_confirm') {
      const nextG = Number(evt.nextGame || 2);
      const sBlue = Number(evt.seriesBlueWins || 0);
      const sOrg = Number(evt.seriesOrangeWins || 0);
      const bo = Number(evt.bestOf || 3);
      this._updateMatchState({
        status: 'waiting_confirm',
        seriesGameNum: nextG,
        seriesBlueWins: sBlue,
        seriesOrangeWins: sOrg,
        phaseMessage: `Série MD${bo} (${sBlue}×${sOrg}) · Confirme "Pronto" no Rocket League para iniciar o Jogo ${nextG} com os bots`,
      }, 'status');
      this._appendMatchLog(`Aguardando confirmação (Pronto) no pós-jogo do Rocket League para puxar o Jogo ${nextG} da série MD${bo} (${sBlue}×${sOrg}) com os bots…`);
    } else if (type === 'series_next_game') {
      const nextG = Number(evt.nextGame || 2);
      const sBlue = Number(evt.seriesBlueWins || 0);
      const sOrg = Number(evt.seriesOrangeWins || 0);
      const bo = Number(evt.bestOf || 3);
      this._updateMatchState({
        status: 'waiting_agents',
        seriesGameNum: nextG,
        seriesBlueWins: sBlue,
        seriesOrangeWins: sOrg,
        phaseMessage: `Série MD${bo} (${sBlue}×${sOrg}) · Carregando Jogo ${nextG} com os bots…`,
      }, 'status');
      this._appendMatchLog(`Confirmação recebida (${evt.confirmReason || 'pronto'})! Puxando Jogo ${nextG} da série MD${bo} (${sBlue}×${sOrg}) sem fechar o jogo…`);
    } else if (type === 'match_ended') {
      const bo = Number(evt.bestOf || this.matchState.seriesBestOf || 1);
      const sBlue = Number(evt.seriesBlueWins ?? this.matchState.seriesBlueWins ?? 0);
      const sOrg = Number(evt.seriesOrangeWins ?? this.matchState.seriesOrangeWins ?? 0);
      const completedNormally = evt.reason === 'completed';
      const blue = bo > 1 && completedNormally ? sBlue : Number(evt.blueScore || 0);
      const orange = bo > 1 && completedNormally ? sOrg : Number(evt.orangeScore || 0);
      const endedAt = Date.now();
      const durationMs = this.matchState.startedAt ? endedAt - this.matchState.startedAt : 0;
      this._recordCompletedAiMatch({
        modeName: this.matchState.modeName || 'Contra a IA (RLBot)',
        arenaName: this.matchState.arenaName,
        blueScore: blue,
        orangeScore: orange,
        startedAt: this.matchState.startedAt || endedAt,
        endedAt,
        durationMs,
        completedNormally,
        includeHuman,
      });
      this._appendMatchLog(bo > 1
        ? `Série MD${bo} encerrada (${evt.reason}): Série ${sBlue} x ${sOrg}. Rocket League permanece aberto em segundo plano.`
        : `Partida encerrada (${evt.reason}): Azul ${blue} x ${orange} Laranja. Rocket League permanece aberto em segundo plano.`);
      this._updateMatchState({
        status: 'idle',
        phaseMessage: completedNormally
          ? 'Série concluída · Retornando ao launcher…'
          : 'Partida encerrada · Rocket League segue aberto para próxima partida.',
        seriesBlueWins: sBlue,
        seriesOrangeWins: sOrg,
        blueScore: Number(evt.lastGameBlue ?? evt.blueScore ?? 0),
        orangeScore: Number(evt.lastGameOrange ?? evt.orangeScore ?? 0),
        lastError: null,
      }, 'ended', { completedNormally, endReason: evt.reason });
    } else if (type === 'error') {
      this.logger?.error('RLBOT_MATCH_ERROR', evt.message || 'Erro no orquestrador RLBot', evt);
      this._appendMatchLog(`[ERRO ${evt.code || ''}] ${evt.message}`);
      this._updateMatchState({
        status: 'error',
        phaseMessage: '',
        lastError: evt.message || 'Falha ao iniciar partida RLBot.',
      }, 'error');
    }
  }

  _recordCompletedAiMatch({ modeName, arenaName, blueScore, orangeScore, startedAt, endedAt, durationMs, completedNormally }) {
    try {
      const active = this.clubService.getActiveProfile();
      if (!active) return;
      const clubId = active.club.id;
      const now = Date.now();
      const result = completedNormally
        ? (blueScore > orangeScore ? 'win' : blueScore < orangeScore ? 'loss' : 'draw')
        : 'session';

      this.rlutDb.transaction(() => {
        this.rlutDb.db.prepare(`
          INSERT INTO match_history (
            club_id, mode_id, mode_name, launch_method, pid, started_at, ended_at,
            duration_ms, status, result, goals_for, goals_against, notes
          ) VALUES (?, 'rlbot_ai', ?, 'rlbot_v5', NULL, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          clubId,
          `${modeName} · ${arenaName || ''}`.trim(),
          startedAt,
          endedAt,
          durationMs,
          completedNormally ? 'completed' : 'stopped',
          result,
          blueScore,
          orangeScore,
          `Bots: ${this.matchState.bots.map(b => `${b.name}(${b.team === 0 ? 'Azul' : 'Laranja'})`).join(', ')}`
        );

        if (completedNormally && this.matchState.bots.length > 0) {
          this.rlutDb.db.prepare(`
            UPDATE club_stats
            SET matches_played = matches_played + 1,
                wins = wins + ?,
                draws = draws + ?,
                losses = losses + ?,
                goals_for = goals_for + ?,
                goals_against = goals_against + ?,
                updated_at = ?
            WHERE club_id = ?
          `).run(
            result === 'win' ? 1 : 0,
            result === 'draw' ? 1 : 0,
            result === 'loss' ? 1 : 0,
            blueScore,
            orangeScore,
            now,
            clubId
          );
          const rewardCoins = result === 'win' ? 600 : result === 'draw' ? 350 : 200;
          const wallet = this.rlutDb.db.prepare('SELECT coins FROM wallets WHERE club_id = ?').get(clubId);
          const newCoins = Number(wallet.coins) + rewardCoins;
          this.rlutDb.db.prepare('UPDATE wallets SET coins = ?, updated_at = ? WHERE club_id = ?').run(newCoins, now, clubId);
          this.rlutDb.db.prepare(`
            INSERT INTO wallet_transactions (club_id, currency, delta, balance_after, reason, ref_id, created_at)
            VALUES (?, 'coins', ?, ?, ?, NULL, ?)
          `).run(clubId, rewardCoins, newCoins, `recompensa_partida_ia:${result}`, now);
          this.clubService._grantClubXpInTx(clubId, result === 'win' ? 120 : 60, now);
        }
      });

      const updated = this.clubService.getActiveProfile();
      if (updated) this.emit('profile-updated', updated);
    } catch (err) {
      this.logger?.error('RLBOT_RECORD_MATCH_ERROR', 'Falha ao salvar resultado da partida RLBot', { error: err.message });
    }
  }

  triggerNextSeriesGame() {
    if (!this.matchChild || !this.matchChild.stdin || this.matchChild.stdin.destroyed) {
      return { ok: false, error: 'Nenhuma série ativa aguardando próximo jogo.' };
    }
    try {
      this.matchChild.stdin.write('NEXT_GAME\n');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  stopMatch(opts = {}) {
    const closeGame = Boolean(opts && opts.closeGame);
    if (!this.matchChild) {
      this._updateMatchState({ status: 'idle', phaseMessage: '' }, 'ended');
      if (closeGame) this.closeRocketLeagueProcesses().catch(() => {});
      return { ok: true };
    }
    const target = this.matchChild;
    const targetPid = target.pid;
    this.logger?.info('RLBOT_MATCH_STOP', 'Encerrando partida e processos RLBot a pedido do usuário', { pid: targetPid, closeGame });
    this._updateMatchState({ status: 'ending', phaseMessage: closeGame ? 'Encerrando bots, RLBotServer e Rocket League…' : 'Encerrando bots e RLBotServer…' });
    try {
      if (target.stdin && !target.stdin.destroyed) {
        target.stdin.write('STOP\n');
        target.stdin.end();
      }
    } catch { /* ignore */ }
    setTimeout(() => {
      if (this.matchChild === target && targetPid) {
        try {
          if (process.platform === 'win32') {
            spawn('taskkill', ['/PID', String(targetPid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
          } else {
            target.kill('SIGKILL');
          }
        } catch { /* ignore */ }
        this.matchChild = null;
        this._updateMatchState({ status: 'idle', phaseMessage: '' }, 'ended');
      }
      if (closeGame) {
        this.closeRocketLeagueProcesses().catch(() => {});
      } else {
        // Se o Rocket League nao estiver rodando ao cancelar, encerra o RLBotServer ocioso para nao travar o proximo inicio
        queryProcessesByImage(GAME_IMAGE_NAME).then(procs => {
          if (!procs.length && process.platform === 'win32') {
            spawn('taskkill', ['/IM', 'RLBotServer.exe', '/F'], { windowsHide: true, stdio: 'ignore' });
          }
        }).catch(() => {});
      }
    }, closeGame ? 1800 : 4500);
    return { ok: true };
  }

  dispose() {
    this.stopMatch();
  }
}

module.exports = {
  RLBotManager,
  ARENAS,
  MATCH_LENGTHS,
  BOOST_MODES,
  GAME_MODES,
  BOT_TACTICS,
  checkTcpPort,
};
