'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULT_CONFIG = {
  version: 1,
  rocketLeague: {
    customExecutablePath: '',
    launchMethod: 'auto', // 'auto' | 'official_launcher' | 'epic_uri' | 'steam_uri' | 'direct_exe'
    offlineNoEacMode: true, // Padrão RLUT: abre offline (-rlbot) sem EasyAntiCheat para bots e servidor futuro
    launchBakkesMod: false, // Opcional: abre BakkesMod automaticamente em sessões offline
    minimizeOnLaunch: false,
    launchTimeoutMs: 75000,
    directTimeoutMs: 35000,
  },
};

function deepMergeConfig(saved) {
  const rl = (saved && typeof saved.rocketLeague === 'object' && saved.rocketLeague) || {};
  const validMethods = ['auto', 'official_launcher', 'epic_uri', 'steam_uri', 'direct_exe'];
  return {
    version: 1,
    rocketLeague: {
      customExecutablePath: typeof rl.customExecutablePath === 'string' ? rl.customExecutablePath.trim() : '',
      launchMethod: validMethods.includes(rl.launchMethod) ? rl.launchMethod : DEFAULT_CONFIG.rocketLeague.launchMethod,
      offlineNoEacMode: typeof rl.offlineNoEacMode === 'boolean' ? rl.offlineNoEacMode : DEFAULT_CONFIG.rocketLeague.offlineNoEacMode,
      launchBakkesMod: Boolean(rl.launchBakkesMod),
      minimizeOnLaunch: Boolean(rl.minimizeOnLaunch),
      launchTimeoutMs: Number.isFinite(rl.launchTimeoutMs) ? Math.max(15000, Math.min(180000, rl.launchTimeoutMs)) : DEFAULT_CONFIG.rocketLeague.launchTimeoutMs,
      directTimeoutMs: Number.isFinite(rl.directTimeoutMs) ? Math.max(10000, Math.min(90000, rl.directTimeoutMs)) : DEFAULT_CONFIG.rocketLeague.directTimeoutMs,
    },
  };
}

class ConfigStore {
  constructor(userDataDir, logger) {
    this.configPath = path.join(userDataDir, 'rlut-config.json');
    this.logger = logger;
    this.data = this._load();
  }

  _load() {
    try {
      if (!fs.existsSync(this.configPath)) return deepMergeConfig(null);
      const raw = fs.readFileSync(this.configPath, 'utf8');
      return deepMergeConfig(JSON.parse(raw));
    } catch (err) {
      this.logger?.warn('CONFIG_LOAD', 'Configuração inválida ou ilegível; restaurando padrões', {
        configPath: this.configPath,
        error: err.message,
      });
      return deepMergeConfig(null);
    }
  }

  _save() {
    const dir = path.dirname(this.configPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.configPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.configPath);
  }

  get() {
    return JSON.parse(JSON.stringify(this.data));
  }

  getRocketLeagueConfig() {
    return { ...this.data.rocketLeague };
  }

  updateRocketLeagueConfig(partial) {
    if (!partial || typeof partial !== 'object') return this.getRocketLeagueConfig();
    this.data = deepMergeConfig({
      ...this.data,
      rocketLeague: { ...this.data.rocketLeague, ...partial },
    });
    this._save();
    this.logger?.info('CONFIG_UPDATE', 'Configurações do Rocket League atualizadas', {
      launchMethod: this.data.rocketLeague.launchMethod,
      hasCustomPath: Boolean(this.data.rocketLeague.customExecutablePath),
      minimizeOnLaunch: this.data.rocketLeague.minimizeOnLaunch,
    });
    return this.getRocketLeagueConfig();
  }
}

module.exports = { ConfigStore, DEFAULT_CONFIG };
