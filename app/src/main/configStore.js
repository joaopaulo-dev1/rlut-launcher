'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULT_CONFIG = {
  version: 2,
  rocketLeague: {
    customExecutablePath: '',
    launchMethod: 'auto', // 'auto' | 'official_launcher' | 'epic_uri' | 'steam_uri' | 'direct_exe'
    offlineNoEacMode: true, // Padrão RLUT: abre offline (-rlbot) sem EasyAntiCheat para bots e servidor futuro
    launchBakkesMod: false, // Opcional: abre BakkesMod automaticamente em sessões offline
    minimizeOnLaunch: false,
    launchTimeoutMs: 75000,
    directTimeoutMs: 35000,
  },
  backend: {
    apiUrl: '',
    mode: 'local', // 'local' | 'hybrid' | 'remote'
    accessToken: '',
    refreshToken: '',
    user: null,
    lastConnectedAt: null,
  },
};

function deepMergeConfig(saved) {
  const rl = (saved && typeof saved.rocketLeague === 'object' && saved.rocketLeague) || {};
  const be = (saved && typeof saved.backend === 'object' && saved.backend) || {};
  const validMethods = ['auto', 'official_launcher', 'epic_uri', 'steam_uri', 'direct_exe'];
  const validBackendModes = ['local', 'hybrid', 'remote'];
  const cleanUser = (be.user && typeof be.user === 'object')
    ? {
      id: String(be.user.id || '').slice(0, 80),
      email: String(be.user.email || '').slice(0, 120),
      displayName: String(be.user.displayName || be.user.name || '').slice(0, 48),
      clubName: String(be.user.clubName || '').slice(0, 48),
    }
    : null;
  return {
    version: 2,
    rocketLeague: {
      customExecutablePath: typeof rl.customExecutablePath === 'string' ? rl.customExecutablePath.trim() : '',
      launchMethod: validMethods.includes(rl.launchMethod) ? rl.launchMethod : DEFAULT_CONFIG.rocketLeague.launchMethod,
      offlineNoEacMode: typeof rl.offlineNoEacMode === 'boolean' ? rl.offlineNoEacMode : DEFAULT_CONFIG.rocketLeague.offlineNoEacMode,
      launchBakkesMod: Boolean(rl.launchBakkesMod),
      minimizeOnLaunch: Boolean(rl.minimizeOnLaunch),
      launchTimeoutMs: Number.isFinite(rl.launchTimeoutMs) ? Math.max(15000, Math.min(180000, rl.launchTimeoutMs)) : DEFAULT_CONFIG.rocketLeague.launchTimeoutMs,
      directTimeoutMs: Number.isFinite(rl.directTimeoutMs) ? Math.max(10000, Math.min(90000, rl.directTimeoutMs)) : DEFAULT_CONFIG.rocketLeague.directTimeoutMs,
    },
    backend: {
      apiUrl: typeof be.apiUrl === 'string' ? be.apiUrl.trim().replace(/\/+$/, '') : '',
      mode: validBackendModes.includes(be.mode) ? be.mode : DEFAULT_CONFIG.backend.mode,
      accessToken: typeof be.accessToken === 'string' ? be.accessToken.trim() : '',
      refreshToken: typeof be.refreshToken === 'string' ? be.refreshToken.trim() : '',
      user: cleanUser && (cleanUser.id || cleanUser.email || cleanUser.displayName) ? cleanUser : null,
      lastConnectedAt: Number.isFinite(be.lastConnectedAt) ? be.lastConnectedAt : null,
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

  getBackendConfig() {
    return {
      ...this.data.backend,
      user: this.data.backend.user ? { ...this.data.backend.user } : null,
    };
  }

  updateBackendConfig(partial) {
    if (!partial || typeof partial !== 'object') return this.getBackendConfig();
    this.data = deepMergeConfig({
      ...this.data,
      backend: { ...this.data.backend, ...partial },
    });
    this._save();
    this.logger?.info('BACKEND_CONFIG_UPDATE', 'Configurações de conexão online atualizadas', {
      mode: this.data.backend.mode,
      hasApiUrl: Boolean(this.data.backend.apiUrl),
      hasSession: Boolean(this.data.backend.accessToken),
    });
    return this.getBackendConfig();
  }

  clearBackendSession() {
    return this.updateBackendConfig({
      accessToken: '',
      refreshToken: '',
      user: null,
    });
  }
}

module.exports = { ConfigStore, DEFAULT_CONFIG };
