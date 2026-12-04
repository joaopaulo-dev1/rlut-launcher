'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { inspectPeHeader } = require('./rlDetector');

function fileExists(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}
function dirExists(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

// Parser leve de bot.toml (RLBot v5) suficiente para [details] e [settings]
function parseBotToml(tomlPath) {
  const raw = fs.readFileSync(tomlPath, 'utf8');
  const sections = {};
  let current = 'root';
  sections[current] = {};
  const lines = raw.split(/\r?\n/);
  let inMulti = null;

  for (const rawLine of lines) {
    if (inMulti) {
      const endIdx = rawLine.indexOf('"""');
      if (endIdx !== -1) {
        sections[current][inMulti.key] = (inMulti.buf + '\n' + rawLine.slice(0, endIdx)).trim();
        inMulti = null;
      } else {
        inMulti.buf += '\n' + rawLine;
      }
      continue;
    }
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const sec = line.match(/^\[([a-zA-Z0-9_.-]+)\]$/);
    if (sec) {
      current = sec[1];
      sections[current] ||= {};
      continue;
    }
    const kv = line.match(/^([a-zA-Z0-9_-]+)\s*=\s*(.+)$/);
    if (!kv) continue;
    const key = kv[1];
    let val = kv[2].trim();
    if (val.startsWith('"""')) {
      const rest = val.slice(3);
      const endIdx = rest.indexOf('"""');
      if (endIdx !== -1) sections[current][key] = rest.slice(0, endIdx).trim();
      else inMulti = { key, buf: rest };
      continue;
    }
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1).replace(/\\\\/g, '\\');
    } else if (val === 'true' || val === 'false') {
      val = val === 'true';
    } else if (val.startsWith('[') && val.endsWith(']')) {
      val = val.slice(1, -1).split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    }
    sections[current][key] = val;
  }
  return sections;
}

// Adaptadores individuais para os 10 bots oficiais da Etapa 3/4
// Cada bot é tratado de forma isolada e modular; uma falha em um não afeta os outros.
const BOT_ADAPTERS = [
  {
    botCardId: 'bot-galactusv2',
    displayName: 'Galactusv2',
    relToml: ['GalactusV2', 'bot.toml'],
    tech: 'C++ GigaLearn (LibTorch)',
    requiredAssets: [
      ['x86_64-pc-windows-msvc', '000-runtime', 'GGLBotCore.exe'],
      ['x86_64-pc-windows-msvc', 'POLICY.lt'],
      ['x86_64-pc-windows-msvc', 'SHARED_HEAD.lt'],
    ],
    notes: 'Bot C++ multi-modo (1v1/2v2/3v3) com modelos LibTorch.',
  },
  {
    botCardId: 'bot-seerv6-32400',
    displayName: 'SeerV6 32400',
    relToml: ['SeerV6 32400', 'bot.toml'],
    tech: 'RLGym Standalone / PyInstaller (hivemind)',
    requiredAssets: [],
    requiresTorchArchiveAmp: true,
    notes: 'Requer módulo PyTorch completo (../../torch-archive/torch/amp) junto ao RLBotPack.',
  },
  {
    botCardId: 'bot-ripple-1-1',
    displayName: 'Ripple 1.1',
    relToml: ['Ripple', 'ripple-v1.1.bot.toml'],
    tech: 'RLGym Standalone (hivemind)',
    requiredAssets: [],
    notes: 'Revisão 1.1; compartilha o binário Ripple\\x86_64-pc-windows-msvc\\bot.exe com Ripple 1.0 (diferenciado por agent_id).',
  },
  {
    botCardId: 'bot-ripple-1-0',
    displayName: 'Ripple 1.0',
    relToml: ['Ripple', 'ripple-v1.0.bot.toml'],
    tech: 'RLGym Standalone (hivemind)',
    requiredAssets: [],
    notes: 'Revisão 1.0; compartilha o binário Ripple\\x86_64-pc-windows-msvc\\bot.exe com Ripple 1.1 (diferenciado por agent_id).',
  },
  {
    botCardId: 'bot-lebot-fury',
    displayName: 'Lebot+ Fury',
    relToml: ['Fury', 'bot.toml'],
    altRelToml: ['LeBot', 'bot.toml'],
    altRequiresTorchArchiveAmp: true,
    tech: 'C++ GigaLearn (Fury) / RLGym (LeBot+)',
    requiredAssets: [
      ['x86_64-pc-windows-msvc', '000-runtime', 'GGLBotCore.exe'],
    ],
    notes: 'Usa o runtime C++ GigaLearn (Fury/bot.toml) por padrão; variante alternativa LeBot+ disponível quando torch-archive/torch/amp estiver completo.',
  },
  {
    botCardId: 'bot-megabyte',
    displayName: 'Megabyte',
    relToml: ['Megabyte', 'bot.toml'],
    tech: 'C++ GigaLearn CPU (hivemind)',
    requiredAssets: [
      ['x86_64-pc-windows-msvc', '000-runtime', 'GGLBotCoreCPU.exe'],
      ['x86_64-pc-windows-msvc', 'POLICY.lt'],
      ['x86_64-pc-windows-msvc', 'SHARED_HEAD.lt'],
    ],
    notes: 'Bot C++ com root_dir=".", runtime GGLBotCoreCPU.exe e device.txt.',
  },
  {
    botCardId: 'bot-chronos',
    displayName: 'Chronos',
    relToml: ['ChronosV2', 'bot.toml'],
    tech: 'C++ GigaLearn CPU (hivemind)',
    requiredAssets: [
      ['x86_64-pc-windows-msvc', '000-runtime', 'GGLBotCoreCPU.exe'],
      ['x86_64-pc-windows-msvc', 'POLICY.lt'],
      ['x86_64-pc-windows-msvc', 'SHARED_HEAD.lt'],
    ],
    notes: 'Identificado no RLBotPack como ChronosV2.1 (KingJake/ChronosV2.1.1) com runtime GGLBotCoreCPU.exe.',
  },
  {
    botCardId: 'bot-rain',
    displayName: 'Rain',
    relToml: ['Rain', 'bot.toml'],
    tech: 'C++ GigaLearn (checkpoints 1v1/2v2/3v3)',
    requiredAssets: [
      ['x86_64-pc-windows-msvc', '000-runtime', 'GGLBotCore.exe'],
      ['x86_64-pc-windows-msvc', 'checkpoint_1v1'],
      ['x86_64-pc-windows-msvc', 'checkpoint_2v2'],
      ['x86_64-pc-windows-msvc', 'checkpoint_3v3'],
    ],
    notes: 'Bot C++ com checkpoints dedicados por modalidade (1v1, 2v2 e 3v3).',
  },
  {
    botCardId: 'bot-dice',
    displayName: 'Dice',
    relToml: ['Dice', 'bot.toml'],
    tech: 'C++ GigaLearn (LibTorch)',
    requiredAssets: [
      ['x86_64-pc-windows-msvc', '000-runtime', 'GGLBotCore.exe'],
      ['x86_64-pc-windows-msvc', 'POLICY.lt'],
      ['x86_64-pc-windows-msvc', 'SHARED_HEAD.lt'],
    ],
    notes: 'Bot C++ treinado para 1v1 e 2v2 (Vixt/Dice).',
  },
  {
    botCardId: 'bot-ducky',
    displayName: 'Ducky',
    relToml: ['Ducky', 'bot.toml'],
    tech: 'C++ RocketForge (hivemind)',
    requiredAssets: [
      ['x86_64-pc-windows-msvc', '000-runtime'],
    ],
    notes: 'Bot C++ RocketForge multi-modo (RocketForge/ducky/v5.27) com executável RLBot.exe.',
  },
];

function detectRlbotInfrastructure(customPaths = {}) {
  const home = os.homedir();
  const localApp = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const roamingApp = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');

  const serverCandidates = [
    customPaths.serverPath,
    path.join(localApp, 'RLBot5', 'bin', 'RLBotServer.exe'),
    path.join(localApp, 'Programs', 'RL Career Hub', 'resources', 'rlbot', 'core', 'RLBotServer.exe'),
  ].filter(Boolean);

  const pythonCandidates = [
    customPaths.pythonPath,
    path.join(localApp, 'Programs', 'RL Career Hub', 'resources', 'python', 'python.exe'),
    path.join(roamingApp, 'uv', 'python', 'cpython-3.12.15-windows-x86_64-none', 'python.exe'),
  ].filter(Boolean);

  const packCandidates = [
    customPaths.botPackDir,
    path.join(home, 'Downloads', 'incremental', 'RLBotPack', 'bob_build_x86_64-windows'),
    path.join(roamingApp, 'rl-career-hub', 'rlbot', 'player-bots', 'bob_build_x86_64-windows'),
  ].filter(Boolean);

  const bakkesCandidates = [
    customPaths.bakkesModPath,
    'C:\\Program Files\\BakkesMod\\BakkesMod.exe',
    'C:\\Program Files (x86)\\BakkesMod\\BakkesMod.exe',
    path.join(localApp, 'BakkesMod', 'BakkesMod.exe'),
  ].filter(Boolean);

  const serverPath = serverCandidates.find(fileExists) || null;
  const pythonPath = pythonCandidates.find(fileExists) || null;
  const botPackDirs = packCandidates.filter(dirExists);
  const bakkesModPath = bakkesCandidates.find(fileExists) || null;

  return {
    serverPath,
    serverAvailable: Boolean(serverPath),
    pythonPath,
    pythonAvailable: Boolean(pythonPath),
    botPackDirs,
    botPackAvailable: botPackDirs.length > 0,
    primaryBotPackDir: botPackDirs[0] || null,
    bakkesModPath,
    bakkesModAvailable: Boolean(bakkesModPath),
    rlbotVersion: 'RLBot v5',
    ready: Boolean(serverPath && pythonPath && botPackDirs.length > 0),
  };
}

function inspectSingleBot(adapter, botPackDirs, variant = 'default') {
  const rel = variant === 'alt' && adapter.altRelToml ? adapter.altRelToml : adapter.relToml;
  let tomlPath = null;
  for (const root of botPackDirs) {
    const cand = path.join(root, ...rel);
    if (fileExists(cand)) {
      tomlPath = cand;
      break;
    }
  }

  // Checa se existe variante alternativa (ex: Fury para Lebot+ Fury)
  let altTomlPath = null;
  if (adapter.altRelToml) {
    for (const root of botPackDirs) {
      const cand = path.join(root, ...adapter.altRelToml);
      if (fileExists(cand)) { altTomlPath = cand; break; }
    }
  }

  if (!tomlPath) {
    return {
      botCardId: adapter.botCardId,
      displayName: adapter.displayName,
      status: 'missing',
      statusLabel: 'Não instalado',
      compatible: false,
      tech: adapter.tech,
      tomlPath: null,
      altTomlPath,
      exePath: null,
      agentId: null,
      botName: adapter.displayName,
      language: null,
      developer: null,
      tags: [],
      hivemind: false,
      issues: [`Arquivo ${rel.join('\\')} não localizado nas pastas do RLBotPack.`],
      notes: adapter.notes,
    };
  }

  const botDir = path.dirname(tomlPath);
  const issues = [];
  let parsed = null;
  try {
    parsed = parseBotToml(tomlPath);
  } catch (err) {
    return {
      botCardId: adapter.botCardId,
      displayName: adapter.displayName,
      status: 'incompatible',
      statusLabel: 'Configuração inválida',
      compatible: false,
      tech: adapter.tech,
      tomlPath,
      altTomlPath,
      exePath: null,
      issues: [`Erro ao ler bot.toml: ${err.message}`],
      notes: adapter.notes,
    };
  }

  const settings = parsed.settings || {};
  const details = parsed.details || {};
  const runCmd = String(settings.run_command || '').trim();
  const exePath = runCmd ? path.resolve(botDir, runCmd) : null;

  if (!runCmd) {
    issues.push('Campo settings.run_command ausente no bot.toml.');
  } else if (!fileExists(exePath)) {
    issues.push(`Executável não encontrado: ${exePath}`);
  } else {
    try {
      const pe = inspectPeHeader(exePath);
      if (!pe.valid || !pe.is64Bit) {
        issues.push(`Executável incompatível (${pe.reason || pe.architecture}).`);
      }
    } catch (err) {
      issues.push(`Falha ao validar PE do executável: ${err.message}`);
    }
  }

  const needsTorchAmp = variant === 'alt' ? Boolean(adapter.altRequiresTorchArchiveAmp) : Boolean(adapter.requiresTorchArchiveAmp);
  if (needsTorchAmp) {
    const torchAmpDir = path.resolve(botDir, '..', '..', 'torch-archive', 'torch', 'amp');
    const torchAmpPy = path.resolve(botDir, '..', '..', 'torch-archive', 'torch', 'amp.py');
    if (!dirExists(torchAmpDir) && !fileExists(torchAmpPy)) {
      issues.push('Dependência PyTorch incompleta no RLBotPack local: torch-archive\\torch\\amp ausente (causa ModuleNotFoundError no executável).');
    }
  }

  // Valida assets obrigatórios do adaptador (apenas para variante principal)
  if (variant !== 'alt') {
    for (const relAsset of adapter.requiredAssets || []) {
      const fullAsset = path.join(botDir, ...relAsset);
      if (!fileExists(fullAsset) && !dirExists(fullAsset)) {
        issues.push(`Dependência ausente: ${relAsset.join('\\')}`);
      }
    }
  }

  if (settings.loadout_file && !fileExists(path.join(botDir, settings.loadout_file))) {
    issues.push(`Arquivo de loadout ausente: ${settings.loadout_file}`);
  }

  const compatible = issues.length === 0;
  return {
    botCardId: adapter.botCardId,
    displayName: adapter.displayName,
    status: compatible ? 'ready' : 'incompatible',
    statusLabel: compatible ? 'Instalado e compatível (RLBot v5)' : 'Incompatível / arquivos ausentes',
    compatible,
    tech: adapter.tech,
    tomlPath,
    altTomlPath,
    exePath,
    agentId: settings.agent_id || null,
    botName: settings.name || adapter.displayName,
    language: details.language || null,
    developer: details.developer || null,
    tags: Array.isArray(details.tags) ? details.tags : [],
    hivemind: Boolean(settings.hivemind),
    description: details.description || '',
    issues,
    notes: adapter.notes,
  };
}

function scanAllBots(customPaths = {}) {
  const infra = detectRlbotInfrastructure(customPaths);
  const bots = BOT_ADAPTERS.map(adapter => inspectSingleBot(adapter, infra.botPackDirs, 'default'));
  return {
    infra,
    bots,
    readyCount: bots.filter(b => b.compatible).length,
    totalCount: bots.length,
    scannedAt: Date.now(),
  };
}

module.exports = {
  BOT_ADAPTERS,
  parseBotToml,
  detectRlbotInfrastructure,
  inspectSingleBot,
  scanAllBots,
};
